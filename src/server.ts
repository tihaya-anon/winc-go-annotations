import {
  CodeActionKind, CompletionItemKind, createConnection, DiagnosticSeverity, MarkupKind,
  PositionEncodingKind, ProposedFeatures, Range, TextDocuments, TextDocumentSyncKind,
  type CodeAction, type Position,
} from 'vscode-languageserver/node.js';
import { TextDocument } from 'vscode-languageserver-textdocument';
import type { Tree } from 'web-tree-sitter';
import { analyze, type Analysis } from './core/analyze.ts';
import { createGoParser } from './core/goParser.ts';
import { completeMarker } from './core/markerCompletion.ts';
import { checkMarkers, type MarkerIssue } from './core/markerDiagnostics.ts';
import { markerHover } from './core/markerHover.ts';
import { MarkerRegistry } from './core/markers.ts';
import { annotationTokens, legend } from './semanticTokens.ts';
import builtIn from './core/controller-gen-markers.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };

const { version } = pkg;
const source = 'Go Annotations';
const severity = {
  error: DiagnosticSeverity.Error, warning: DiagnosticSeverity.Warning, info: DiagnosticSeverity.Information,
};
const compare = (a: Position, b: Position) => a.line - b.line || a.character - b.character;

function toDiagnostic(issue: MarkerIssue) {
  return {
    range: Range.create(issue.start.row, issue.start.column, issue.end.row, issue.end.column),
    severity: severity[issue.severity], code: issue.code, source, message: issue.message,
  };
}

async function main(): Promise<void> {
  const parser = await createGoParser(__dirname);
  const registry = MarkerRegistry.fromHelp(builtIn.categories);
  const connection = createConnection(ProposedFeatures.all);
  const documents = new TextDocuments(TextDocument);
  const cache = new Map<string, {
    version: number; tree: Tree; analysis: Analysis; issues: MarkerIssue[];
  }>();

  function parse(doc: TextDocument) {
    const prior = cache.get(doc.uri);
    if (prior?.version === doc.version) return prior;
    forget(doc.uri);
    const tree = parser.parse(doc.getText());
    if (!tree) throw new Error('Go parser did not return a tree');
    try {
      const analysis = analyze(tree.rootNode, {
        markers: true, structTags: true, docComments: true, registry,
      });
      const result = { version: doc.version, tree, analysis, issues: checkMarkers(analysis.markers, registry) };
      cache.set(doc.uri, result);
      return result;
    } catch (error) {
      tree.delete();
      throw error;
    }
  }

  function forget(uri: string) {
    cache.get(uri)?.tree.delete();
    cache.delete(uri);
  }

  function markerAt(uri: string, pos: Position) {
    const doc = documents.get(uri);
    if (doc?.languageId !== 'go' || pos.line >= doc.lineCount) return;
    const from = doc.offsetAt({ line: pos.line, character: 0 });
    const to = doc.offsetAt({ line: pos.line + 1, character: 0 });
    const line = doc.getText().slice(from, to).replace(/\r?\n$/, '');
    const start = /^\s*(?=\/\/\s*\+)/.exec(line)?.[0].length;
    if (start === undefined || pos.character < start || pos.character > line.length) return;
    const { tree, analysis } = parse(doc);
    // Do not offer marker features in a raw string or block comment that happens to contain // +.
    const at = { row: pos.line, column: start + 1 };
    const node = tree.rootNode.descendantForPosition(at);
    if (node?.type !== 'comment' || node.startPosition.row !== pos.line || node.startPosition.column !== start) return;
    return {
      text: line.slice(start), offset: pos.character - start,
      targets: analysis.targets.get(pos.line) ?? [],
      range: ([a, b]: [number, number]) => Range.create(pos.line, start + a, pos.line, start + b),
    };
  }

  connection.onInitialize(() => ({
    serverInfo: { name: source, version },
    capabilities: {
      positionEncoding: PositionEncodingKind.UTF16,
      textDocumentSync: TextDocumentSyncKind.Incremental,
      hoverProvider: true,
      completionProvider: { triggerCharacters: ['+', ':', ','] },
      semanticTokensProvider: { legend, full: true },
      codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix] },
    },
  }));

  connection.onHover(({ textDocument, position }) => {
    const comment = markerAt(textDocument.uri, position);
    if (!comment) return null;
    const hover = markerHover(comment.text, comment.offset, registry);
    return hover && {
      contents: { kind: MarkupKind.Markdown, value: hover.markdown },
      range: comment.range(hover.range),
    };
  });

  connection.onCompletion(({ textDocument, position }) => {
    const comment = markerAt(textDocument.uri, position);
    if (!comment) return [];
    return completeMarker(comment.text, comment.offset, comment.targets, registry).map((item) => {
      const [from, to] = item.range;
      const suffix = item.insertText.at(-1);
      // Keep an existing separator and its value when completing a partially typed name.
      const insertText = (suffix === '=' || suffix === ':') && comment.text[to] === suffix
        ? item.insertText.slice(0, -1)
        : item.insertText;
      return {
        label: item.label,
        kind: item.kind === 'marker' ? CompletionItemKind.Keyword : CompletionItemKind.Property,
        detail: item.detail,
        documentation: { kind: MarkupKind.Markdown, value: item.documentation },
        sortText: item.sortText,
        textEdit: { range: comment.range([from, to]), newText: insertText },
      };
    });
  });

  connection.languages.semanticTokens.on(({ textDocument }) => {
    const doc = documents.get(textDocument.uri);
    return doc?.languageId === 'go' ? annotationTokens(parse(doc).analysis.spans) : { data: [] };
  });

  connection.onCodeAction(({ textDocument, range, context }) => {
    const doc = documents.get(textDocument.uri);
    if (doc?.languageId !== 'go' || (context.only && !context.only.includes(CodeActionKind.QuickFix))) return [];
    const actions: CodeAction[] = [];
    for (const issue of parse(doc).issues) {
      if (!issue.fix) continue;
      const diagnostic = toDiagnostic(issue);
      const edit = diagnostic.range;
      if (compare(edit.end, range.start) < 0 || compare(range.end, edit.start) < 0) continue;
      actions.push({
        title: issue.fix.title,
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        edit: { changes: { [doc.uri]: [{ range: edit, newText: issue.fix.text }] } },
      });
    }
    return actions;
  });

  documents.onDidChangeContent(({ document }) => {
    if (document.languageId !== 'go') return;
    const diagnostics = parse(document).issues.map(toDiagnostic);
    void connection.sendDiagnostics({ uri: document.uri, version: document.version, diagnostics });
  });
  documents.onDidClose(({ document }) => {
    forget(document.uri);
    void connection.sendDiagnostics({ uri: document.uri, diagnostics: [] });
  });

  documents.listen(connection);
  connection.listen();
}

if (process.argv.includes('--version')) {
  console.log(version);
} else {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

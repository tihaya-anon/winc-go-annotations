import { SemanticTokensBuilder } from 'vscode-languageserver/node.js';
import type { Span, SpanKind } from './core/analyze.ts';

// Winc maps these standard token types to the active theme; unmarked text keeps its lexical colors.
export const legend = {
  tokenTypes: ['decorator', 'macro', 'property', 'string', 'parameter', 'type'],
  tokenModifiers: [],
};

const kinds: Record<SpanKind, string | null> = {
  markerPrefix: 'decorator',
  markerName: 'macro',
  markerArgument: 'property',
  markerValue: 'string',
  // Designed for VS Code's overlapping background decoration, not for LSP semantic tokens.
  markerArgumentPair: null,
  structTagKey: 'property',
  structTagName: 'string',
  structTagOption: 'parameter',
  docCommentName: 'type',
};

export function annotationTokens(spans: Span[]) {
  const ordered = spans.filter(({ start, end, kind }) => kinds[kind] !== null
    && start.row === end.row && end.column > start.column)
    .sort((a, b) => a.start.row - b.start.row || a.start.column - b.start.column
      || b.end.column - a.end.column);
  const builder = new SemanticTokensBuilder();
  let endRow = -1;
  let endColumn = -1;
  for (const { start, end, kind } of ordered) {
    // Doc names and their JSON aliases can overlap; the longer span wins at the same offset.
    if (start.row === endRow && start.column < endColumn) continue;
    const type = kinds[kind];
    if (type === null) continue;
    builder.push(start.row, start.column, end.column - start.column, legend.tokenTypes.indexOf(type), 0);
    endRow = end.row;
    endColumn = end.column;
  }
  return builder.build();
}

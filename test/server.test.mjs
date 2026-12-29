import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createProtocolConnection, StreamMessageReader, StreamMessageWriter } from 'vscode-languageserver/node.js';

const dist = fileURLToPath(new URL('../plugins/go-annotations/dist/', import.meta.url));
const uri = 'file:///sample.go';
const pos = (line, character) => ({ line, character });

test('built Winc server handles marker LSP requests and document updates', { timeout: 10000 }, async (t) => {
  const installed = process.env.GO_ANNOTATIONS_LSP;
  const child = installed
    ? spawn(installed, ['--stdio'])
    : spawn(process.execPath, [join(dist, 'server.cjs'), '--stdio'], { cwd: dist });
  const client = createProtocolConnection(new StreamMessageReader(child.stdout), new StreamMessageWriter(child.stdin));
  t.after(() => { client.dispose(); child.kill(); });
  const diagnostics = [];
  const waiters = [];
  client.onNotification('textDocument/publishDiagnostics', (params) => {
    const next = waiters.shift();
    if (next) next(params);
    else diagnostics.push(params);
  });
  const nextDiagnostics = () => diagnostics.length
    ? Promise.resolve(diagnostics.shift())
    : new Promise((resolve) => waiters.push(resolve));
  client.listen();

  const initialized = await client.sendRequest('initialize', { processId: process.pid, rootUri: null, capabilities: {} });
  assert.equal(initialized.capabilities.positionEncoding, 'utf-16');
  assert.deepEqual(initialized.capabilities.completionProvider.triggerCharacters, ['+', ':', ',']);
  assert.equal(initialized.capabilities.semanticTokensProvider, undefined, 'leave semantic colors to gopls');
  assert.deepEqual(initialized.capabilities.codeActionProvider.codeActionKinds, ['quickfix']);
  await client.sendNotification('initialized', {});

  const lines = [
    'package example',
    'type Spec struct {',
    '\t// +kubebuilder:validation:Minimum=1',
    '\tSize int',
    '\t// +kubebuilder:validation:Minimun=2',
    '\tOther int',
    '}',
    'const fake = `',
    '// +kubebuilder:validation:Minimum=1',
    '`',
    '/*',
    '// +kubebuilder:validation:Minimum=1',
    '*/',
  ];
  await client.sendNotification('textDocument/didOpen', { textDocument: { uri, languageId: 'go', version: 1, text: lines.join('\r\n') } });
  const first = await nextDiagnostics();
  assert.equal(first.version, 1);
  assert.deepEqual(first.diagnostics.map((issue) => [issue.code, issue.range.start.line]), [['unknown-marker', 4]]);
  assert.equal(first.diagnostics[0].range.start.character, lines[4].indexOf('kubebuilder'));

  const request = (method, line, character) => client.sendRequest(`textDocument/${method}`, { textDocument: { uri }, position: pos(line, character) });
  const hover = await request('hover', 2, lines[2].indexOf('Minimum'));
  assert.match(hover.contents.value, /kubebuilder:validation:Minimum/);
  assert.equal(hover.range.start.character, lines[2].indexOf('+'));
  assert.equal(await request('hover', 8, 20), null);
  assert.deepEqual(await request('completion', 11, 20), []);

  const marker = 'kubebuilder:validation:Minimum';
  const items = await request('completion', 4, lines[4].indexOf('='));
  assert.deepEqual(items.find((item) => item.label === marker)?.textEdit, {
    range: { start: pos(4, lines[4].indexOf('kubebuilder')), end: pos(4, lines[4].indexOf('=')) },
    newText: marker,
  });

  const quickFixParams = {
    textDocument: { uri }, range: first.diagnostics[0].range,
    context: { only: ['quickfix'], diagnostics: first.diagnostics },
  };
  const actions = await client.sendRequest('textDocument/codeAction', quickFixParams);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].kind, 'quickfix');
  const [fix] = actions[0].edit.changes[uri];
  assert.deepEqual(fix, { range: first.diagnostics[0].range, newText: marker });
  assert.deepEqual(await client.sendRequest('textDocument/codeAction', {
    ...quickFixParams, range: { start: pos(3, 0), end: pos(3, 0) },
  }), []);

  await client.sendNotification('textDocument/didChange', {
    textDocument: { uri, version: 2 },
    contentChanges: [{ range: fix.range, text: fix.newText }],
  });
  assert.deepEqual(await nextDiagnostics(), { uri, version: 2, diagnostics: [] });
  assert.deepEqual(await client.sendRequest('textDocument/codeAction', quickFixParams), []);

  await client.sendNotification('textDocument/didClose', { textDocument: { uri } });
  assert.deepEqual(await nextDiagnostics(), { uri, diagnostics: [] });
  assert.equal(await request('hover', 2, 13), null);
  await client.sendRequest('shutdown');
  const exited = once(child, 'exit');
  await client.sendNotification('exit');
  assert.deepEqual(await exited, [0, null]);
});

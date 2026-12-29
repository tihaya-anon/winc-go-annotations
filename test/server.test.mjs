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
  assert.equal(initialized.capabilities.semanticTokensProvider.full, true);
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
    '',
    '// +kubebuilder:validation:XValidation:rule="self > 0",message="positive"',
    '// 🦉 Thing is a sample.',
    'type Thing struct {',
    '\t// weird[ is a serialized field name.',
    '\tValue string `json:"weird[,omitempty"`',
    '}',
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

  const { data } = await client.sendRequest('textDocument/semanticTokens/full', { textDocument: { uri } });
  const legend = initialized.capabilities.semanticTokensProvider.legend.tokenTypes;
  const tokens = [];
  let line = 0;
  let column = 0;
  for (let i = 0; i < data.length; i += 5) {
    const [down, offset, length, kind] = data.slice(i, i + 4);
    const end = column + (i ? data[i - 3] : 0);
    line += down;
    column = down ? offset : column + offset;
    if (i && !down) assert.ok(column >= end, 'tokens on one row must not overlap');
    tokens.push([line, column, lines[line].slice(column, column + length), legend[kind]]);
  }
  const tokensOn = (row) => tokens.filter(([line]) => line === row).map((token) => token.slice(2));
  assert.deepEqual(tokensOn(2), [['+', 'decorator'], ['kubebuilder:validation:Minimum', 'macro'], ['1', 'string']]);
  assert.deepEqual(tokensOn(8), []);
  assert.deepEqual(tokensOn(11), []);
  assert.deepEqual(tokensOn(14).slice(2), [['rule', 'property'], ['"self > 0"', 'string'], ['message', 'property'], ['"positive"', 'string']]);
  assert.deepEqual(tokensOn(15), [['Thing', 'type']]);
  assert.equal(tokens.find(([line]) => line === 15)[1], lines[15].indexOf('Thing'));
  assert.deepEqual(tokensOn(17), [['weird[', 'type']]);
  assert.deepEqual(tokensOn(18), [['json', 'property'], ['weird[', 'string'], ['omitempty', 'parameter']]);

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

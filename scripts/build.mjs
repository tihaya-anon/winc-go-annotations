import { chmod, copyFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

const dist = 'plugins/go-annotations/dist';
await mkdir(dist, { recursive: true });
await Promise.all([
  copyFile('node_modules/web-tree-sitter/web-tree-sitter.wasm', `${dist}/web-tree-sitter.wasm`),
  copyFile('node_modules/tree-sitter-go/tree-sitter-go.wasm', `${dist}/tree-sitter-go.wasm`),
  ...['web-tree-sitter', 'tree-sitter-go', 'vscode-languageserver', 'vscode-languageserver-protocol',
    'vscode-languageserver-types', 'vscode-jsonrpc', 'vscode-languageserver-textdocument'].map(
    (name) => copyFile(
      `node_modules/${name}/${name.startsWith('vscode-') ? 'License.txt' : 'LICENSE'}`,
      `${dist}/${name}.LICENSE`,
    ),
  ),
]);
await build({
  entryPoints: ['src/server.ts'],
  outfile: `${dist}/server.cjs`,
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node22',
  banner: { js: "#!/usr/bin/env node\nconst __importMetaUrl = require('node:url').pathToFileURL(__filename).href;" },
  define: { 'import.meta.url': '__importMetaUrl' },
});
await chmod(`${dist}/server.cjs`, 0o755);

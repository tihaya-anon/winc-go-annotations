#!/bin/sh
set -eu

version=$(node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { name, version } = json('package.json');
const plugin = json('plugins/go-annotations/plugin.json');
assert.equal(plugin.version, version, 'Plugin and npm versions must match');
const url = `https://github.com/tihaya-anon/winc-go-annotations/releases/download/v${version}/${name}-${version}.tgz?download=1`;
assert.equal(plugin.contributes.languageServers[0].install[0].command,
  `npm install --global --ignore-scripts "${url}"`, 'Installer must match the release asset');
if (process.env.GITHUB_REF_TYPE === 'tag') {
  assert.equal(process.env.GITHUB_REF_NAME, `v${version}`, 'Tag and package version must match');
}
console.log(version);
JS
)

npm run check
mkdir -p release
"${WINC:-winc}" plugin check plugins/go-annotations
"${WINC:-winc}" plugin pack plugins/go-annotations -o "release/winc-go-annotations-$version.zip"
npm pack --ignore-scripts --pack-destination release

# Exercise the actual PATH command from a clean install rather than the checkout's bundle.
prefix=$(mktemp -d)
trap 'rm -rf "$prefix"' EXIT
npm install --global --ignore-scripts --prefix "$prefix" "./release/winc-go-annotations-$version.tgz"
export PATH="$prefix/bin:$PATH"
[ "$(go-annotations-lsp --version)" = "$version" ]
GO_ANNOTATIONS_LSP=go-annotations-lsp node --test

# Go Annotations for Winc

Kubebuilder marker hover, marker and argument completion, and diagnostics in Go files. A work-in-progress port of [Go Annotations for VS Code](https://github.com/tihaya-anon/vscode-go-annotations). It uses the built-in controller-gen v0.19.0 registry and does not run a project's `controller-gen`.

## Install in Winc 0.4.0 or later

1. Install Node.js 22 or later with npm **on the project host**. For a WSL project, use the Linux installation inside the distribution, not Windows Node.
2. Download `winc-go-annotations-0.1.1.zip` from the [GitHub release](https://github.com/tihaya-anon/winc-go-annotations/releases/latest). In Winc, use **Settings → Plugins → Add Plugin** to install the ZIP, then enable the plugin. If you loaded a development copy of this plugin earlier, remove it first.
3. In the project window, open **Settings → Language Servers**. On the `gopls` row, choose **Add Server…** and select **go-annotations-lsp**. Keep `gopls` first. If Winc offers **Install**, review the npm command and confirm. Alternatively, run this on the project host:

   ```sh
   npm install --global --ignore-scripts 'https://github.com/tihaya-anon/winc-go-annotations/releases/download/v0.1.1/winc-go-annotations-0.1.1.tgz?download=1'
   ```

4. Open a `.go` file and run **Start Language Server** or **Restart Language Server**, confirming if prompted. The status bar should list `gopls` and `go-annotations-lsp`. Hover over `Minimum` in `// +kubebuilder:validation:Minimum=1`, or change it to `Minimun` to see a warning.

The ZIP registers the server; the npm tarball installs its executable on the project host. No absolute paths are needed. If Winc cannot find it after installation, check `go-annotations-lsp --version` in a terminal on that host and make sure Winc can see the npm global bin directory on `PATH`. If you previously added the `node … server.cjs` custom command, remove that old secondary server when switching to the release.

## Development and releases

```sh
npm ci --ignore-scripts
npm run check
sh scripts/pack-release.sh    # requires the Winc CLI; writes the ZIP and tarball to release/
```

To try a local build, load `plugins/go-annotations` as a development plugin and install the locally packed tarball on the project host with `npm install --global --ignore-scripts ./release/winc-go-annotations-0.1.1.tgz`. Then add the server as above.

GitHub Actions checks and packages every push to `main`, PR, and `v*` tag. To release, update `package.json`, `package-lock.json`, the plugin manifest (including the installer URL), and the install examples, then push the matching `vX.Y.Z` tag. The workflow publishes both assets after testing the packaged executable.

## Port status

Struct-tag, doc-comment, and marker syntax coloring are not ported yet. This version also leaves out workspace-specific marker registries, doc-comment linting, and quick fixes. The editor-independent analyzer and registry in `src/core/` come from VS Code commit [`cdee062`](https://github.com/tihaya-anon/vscode-go-annotations/commit/cdee0626f2c0efedb8099e67aa8016df1df9775b); `src/server.ts` is the LSP adapter.

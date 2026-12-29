# Go Annotations for Winc

Kubebuilder marker hover, completion, diagnostics, and quick fixes in Go files, without changing your editor's syntax colors. A work-in-progress port of [Go Annotations for VS Code](https://github.com/tihaya-anon/vscode-go-annotations), using the built-in controller-gen v0.19.0 registry without running a project's `controller-gen`.

## Install in Winc 0.4.0 or later

1. Install Node.js 22 or later with npm **on the project host**. For a WSL project, use the Linux installation inside the distribution, not Windows Node.
2. Download `winc-go-annotations-0.2.1.zip` from the [GitHub release](https://github.com/tihaya-anon/winc-go-annotations/releases/latest). In Winc, use **Settings → Plugins → Add Plugin** to install the ZIP, then enable the plugin. If you loaded a development copy of this plugin earlier, remove it first.
3. In the project window, open **Settings → Language Servers**. On the `gopls` row, choose **Add Server…** and select **go-annotations-lsp**. Keep `gopls` first. If Winc offers **Install**, review the npm command and confirm. Alternatively, run this on the project host:

   ```sh
   npm install --global --ignore-scripts 'https://github.com/tihaya-anon/winc-go-annotations/releases/download/v0.2.1/winc-go-annotations-0.2.1.tgz?download=1'
   ```

4. Open a `.go` file and run **Start Language Server** or **Restart Language Server**, confirming if prompted. Click the language-server indicator to check that both `gopls` and `go-annotations-lsp` are running. Hover over `Minimum` in `// +kubebuilder:validation:Minimum=1`, or change it to `Minimun` to see a warning. Run **Show Code Actions** at the typo to apply the suggested correction.

**Upgrading?** Install the new ZIP and run the npm command above on the project host. Winc may not show **Install** if it finds an older `go-annotations-lsp` on `PATH`. Run `go-annotations-lsp --version` to verify the update.

The ZIP registers the server; the npm tarball installs its executable on the project host. No absolute paths are needed. If Winc cannot find it after installation, check `go-annotations-lsp --version` in a terminal on that host and make sure Winc can see the npm global bin directory on `PATH`. If you previously added the `node … server.cjs` custom command, remove that old secondary server when switching to the release.

### If Winc only starts `gopls` in WSL

If **Add Server…** appears to succeed but the second server does not persist, run **Open Global Config File** and merge this into the existing config. Use your actual WSL distribution name if it differs from `Ubuntu-22.04`:

```json
{
  "remote": {
    "hosts": {
      "wsl=Ubuntu-22.04": {
        "lspCommands": {
          "go": ["gopls", "go-annotations-lsp --stdio"]
        }
      }
    }
  }
}
```

Quit and reopen Winc, open a Go file in that WSL project, and start the language servers. Approve startup if Winc prompts you. Keep both commands in the array; a single command replaces the default Go configuration for that host.

## Editor styling

Keep `gopls` semantic coloring enabled. If you turned it off while trying v0.2.0, remove the `semanticTokens: false` overrides from both the `gopls` initialization options and its settings, then restart Winc. v0.2.1 no longer advertises semantic tokens, even when it is the first Go server.

The desired inline style is bold marker and documented names and italic marker arguments, all in the existing comment color. Winc 0.4.0's [plugin token overlay](https://github.com/DEEIX-AI/Winc/blob/v0.4.0/crates/winc-app/src/app/plugins/code/messages.rs#L792-L869) replaces token classes; it does not accept independent font weight or italic attributes. Its LSP semantic tokens also replace colors and are taken from one server at a time. Inline styling needs a Winc API that applies font attributes to document ranges **after** syntax and LSP highlighting, without replacing the foreground. The plugin does not modify your comments or override theme colors to imitate this.

## Development and releases

```sh
npm ci --ignore-scripts
npm run check
sh scripts/pack-release.sh    # requires the Winc CLI; writes the ZIP and tarball to release/
```

To try a local build, load `plugins/go-annotations` as a development plugin and install the locally packed tarball on the project host with `npm install --global --ignore-scripts ./release/winc-go-annotations-0.2.1.tgz`. Then add the server as above.

GitHub Actions checks and packages every push to `main`, PR, and `v*` tag. To release, update `package.json`, `package-lock.json`, the plugin manifest (including the installer URL), and the install examples, then push the matching `vX.Y.Z` tag. The workflow publishes both assets after testing the packaged executable.

## Port status

The Winc port leaves out workspace-specific marker registries, doc-comment linting, and editor text decorations. The editor-independent analyzer and registry in `src/core/` come from VS Code commit [`cdee062`](https://github.com/tihaya-anon/vscode-go-annotations/commit/cdee0626f2c0efedb8099e67aa8016df1df9775b); `src/server.ts` is the LSP adapter.

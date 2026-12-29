# Go Annotations for Winc

A work-in-progress Winc port of [Go Annotations for VS Code](https://github.com/tihaya-anon/vscode-go-annotations). The first version adds hover documentation, marker and argument completion, and diagnostics for Kubebuilder/controller-gen markers in Go files. It uses a built-in registry from controller-gen v0.19.0 and does not launch a project's `controller-gen`.

## Try it in Winc 0.4.0

Build with Node.js 22 or later:

```sh
npm ci --ignore-scripts
npm run check
winc plugin check .
```

1. In Winc, open **Settings → Plugins → Add Plugin → Load Development Plugin** and select `plugins/go-annotations`. Enable it and approve the permission to run `node`.
2. In the plugin's settings, set **Path to Go Annotations server.cjs** to the absolute path of `plugins/go-annotations/dist/server.cjs`. Keep the WASM files next to the server. Winc 0.4.0 does not expand `${plugin:dir}` in language-server arguments, so this path is explicit.
3. Under **Settings → Language Servers**, keep `gopls` as the primary server for Go and use **Add Server…** to add the `node` entry. Enable the server for the project when prompted.
4. In a Go struct, type `// +kubebuilder:validation:` above a field and invoke language-server completion. Try hovering over `Minimum` in `// +kubebuilder:validation:Minimum=1`, or change it to `Minimun` to see a warning.

### WSL or SSH: configure the server directly

Use the Winc window that's connected to your project host. You can skip loading the development plugin: it only advertises a server choice, and loading it or setting `serverPath` does not start a server.

1. On the project host, use `command -v node` and find the absolute path of the built `dist/server.cjs`. Both paths must be valid on that host (Linux paths for WSL, not Windows or UNC paths).
2. In **Settings → Language Servers**, open the `gopls` row menu and choose **Add Server… → Custom Command…**. Enter this command with your actual paths:

   ```text
   /absolute/path/to/node "/absolute/path/to/plugins/go-annotations/dist/server.cjs" --stdio
   ```

   Keep `gopls` in the first row. If the Go group names your WSL distribution or SSH host, this saves the command in that host's settings.
3. Open a `.go` file and run **Start Language Server** from the command palette (or **Restart Language Server** if already running). Confirm startup if prompted. Click the language-server status in the status bar to check that both `gopls` and `node` are running. If `node` appears but fails to start, use its **Show Server Log** action.

To share a development build, run the following from the repository root. Unpack the ZIP and load the extracted folder as a development plugin. Use a regular ZIP: Winc 0.4.0's `plugin pack` leaves out the server bundle because its path is supplied through a setting.

```sh
npm run build
winc plugin check .
(cd plugins/go-annotations && zip -r ../../go-annotations-0.1.0.zip plugin.json README.md LICENSE dist)
```

## Port status

Struct-tag, doc-comment, and marker syntax coloring are not ported yet. This version also leaves out workspace-specific marker registries, doc-comment linting, and quick fixes. The editor-independent analyzer and registry in `src/core/` come from VS Code commit [`cdee062`](https://github.com/tihaya-anon/vscode-go-annotations/commit/cdee0626f2c0efedb8099e67aa8016df1df9775b); `src/server.ts` is the Winc-facing LSP adapter.

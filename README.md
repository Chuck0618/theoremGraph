# TheoremGraph

A dependency-map viewer for theorems, lemmas, propositions, corollaries, and other document results. It is a standalone, static web project: no framework, build step, database, or external service is required.

## Run

```bash
python3 -m http.server 8082
```

Open <http://127.0.0.1:8082/>. For fully offline use, open `index.html` directly in a modern browser. The default graph and application code are embedded in the page, so the example also works without any server.

For a background server on a server:

```bash
./start.sh
./stop.sh
```

Override the address with `THEOREMGRAPH_HOST` and `THEOREMGRAPH_PORT` when needed.

## Use other JSON data

The default data file is `data/graph.json`. Replace it with your own data, keeping the same file name, or select another same-origin file without editing the page:

```text
http://127.0.0.1:8082/?data=examples/linear-proof.json
```

The example has a different title, result label, section order, node count, and dependency structure. No JavaScript changes are needed.

See **[JSON_FORMAT.md](JSON_FORMAT.md)** for the complete format and **[graph.schema.json](graph.schema.json)** for machine-readable JSON Schema.

## Features

- Automatic longest-path layering and barycentric ordering
- Directed SVG dependency arrows
- Upstream and downstream chain highlighting
- Direct prerequisite and dependent navigation
- Zoom, fit, scrolling, Escape to clear selection, and a text-only reading view
- Dynamic title, subtitle, result count, and section ordering
- Optional per-node visual level and ordering hints
- Validation for duplicate IDs, missing dependencies, self-dependencies, cycles, and invalid layout references
- Responsive desktop and mobile layouts with reduced-motion support
- Collapsible right inspector, closed by default and expanded with **Details**
- **Offline text** dialog with editable JSON, copy, download, import, apply, and reset

## Offline text and sharing

Choose **Offline text** to export the complete graph as one UTF-8 `.txt` file. It contains `format: "theorem-graph-offline-text-v1"`, `metadata`, `sectionOrder`, `layout`, and `results`.

Edit the text in the dialog, copy it, download it, import a `.txt` file, or paste text and choose **Apply text**. Import rebuilds the current graph without reloading or duplicating nodes. **Reset example** restores the embedded default data. The same workflow works over HTTP and through `file://`.

## Project structure

```text
index.html                 Page structure and styles
src/main.js                Graph layout, interaction, and rendering
src/data.js                JSON loading, normalization, and validation
data/graph.json            Default 33-result example dataset
examples/linear-proof.json Small independent replacement dataset
graph.schema.json          JSON Schema for the data format
JSON_FORMAT.md             Field-by-field format guide
start.sh / stop.sh         Optional background server helpers
```

## License

MIT. See `LICENSE`.

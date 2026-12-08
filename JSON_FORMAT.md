# TheoremGraph JSON format

A data file is a JSON object with a required non-empty `results` array. All other top-level fields are optional.

The application validates the data when it loads. Invalid data produces a readable error instead of a partial or broken graph. The supplied `graph.schema.json` also describes the format using JSON Schema 2020-12.

## Minimal example

```json
{
  "results": [
    {
      "id": "base",
      "number": "1.1",
      "kind": "lemma",
      "title": "A starting lemma"
    },
    {
      "id": "main-result",
      "number": "2.1",
      "kind": "theorem",
      "title": "A result proved from the lemma",
      "deps": ["base"]
    }
  ]
}
```

With omitted fields, this example uses the default page title, subtitle, section name (`Results`), empty dependency list for the first node, and a generic detail message.

## Top-level fields

| Field | Required | Meaning |
| --- | --- | --- |
| `metadata` | No | Page title, subtitle, and the label used beside the result count |
| `sectionOrder` | No | Preferred order of section names in the text view |
| `layout` | No | Visual layout settings; these do not change the dependency graph |
| `results` | Yes | Non-empty array of result objects |

### `metadata`

| Field | Default | Description |
| --- | --- | --- |
| `title` | `Theorem Dependencies` | HTML document title and main page heading |
| `subtitle` | A short dependency-direction explanation | Text below the page heading |
| `resultLabel` | `results` | Label beside the result count, for example `statements` |

### `sectionOrder`

`sectionOrder` is an array of unique, non-empty strings. Sections that appear in `results` but are omitted from this array are appended automatically in first-appearance order. If the field is omitted, all sections use first-appearance order.

## Result objects

| Field | Required | Type | Description |
| --- | --- | --- | --- |
| `id` | Yes | String | Unique internal identifier used by dependencies and layout settings |
| `number` | Yes | String or number | Printed theorem/result number, such as `A`, `4.7`, or `A.1` |
| `kind` | Yes | String | One of `main`, `theorem`, `lemma`, `proposition`, `corollary` |
| `title` | Yes | String | Short result title shown in the node and inspector |
| `section` | No | String | Section name; defaults to `Results` |
| `deps` | No | String array | IDs of direct prerequisites; defaults to `[]` and must not repeat IDs |
| `detail` | No | String | Explanation shown in the inspector and text view |

The `kind` controls the label, border style, and legend. `main` is intended for main or introductory theorems and is displayed as `Theorem`.

### Dependency rules

- Every `id` must be unique.
- Every entry in `deps` must reference an existing `id`.
- A result cannot depend on itself.
- Dependencies must form a directed acyclic graph (DAG). Cycles are rejected with the participating ID.
- An empty `deps` array means an initial input, not missing data.

## Layout settings

```json
{
  "layout": {
    "maxColumns": 6,
    "levelOverrides": {
      "auxiliary-lemma": 7
    },
    "lastInLayer": ["auxiliary-lemma"]
  }
}
```

| Field | Default | Meaning |
| --- | --- | --- |
| `maxColumns` | `6` | Integer from 1 to 12 controlling the maximum nodes per visual row |
| `levelOverrides` | `{}` | Optional map from result IDs to integer visual levels from 0 to 100 |
| `lastInLayer` | `[]` | IDs moved to the end of their visual layer after automatic ordering |

Automatic levels use longest-path layering. Only override a level when the visual layout needs it. After an override, every result must remain on a higher level than each of its direct prerequisites; otherwise the application reports the offending edge.

All IDs referenced by `layout` must exist. Layout settings affect placement only and never add, remove, or reorder dependencies in the data.

## Offline text format

The **Offline text** dialog exports the same normalized graph structure with an additional format identifier:

```json
{
  "format": "theorem-graph-offline-text-v1",
  "metadata": {"title": "Example", "subtitle": "...", "resultLabel": "results"},
  "sectionOrder": ["Results"],
  "layout": {"maxColumns": 6, "levelOverrides": {}, "lastInLayer": []},
  "results": []
}
```

The identifier is optional for ordinary data files and required to have the value `theorem-graph-offline-text-v1` when present. Exported text preserves every result and dependency, not only the visible selection. `layout` is included so a shared graph retains its presentation settings.

The dialog supports editing, clipboard copy, download, file import, paste-and-apply, and reset. Importing replaces the current graph in place and never appends duplicate nodes. `index.html` also embeds the default data and application code, so direct `file://` use requires no server.

## Selecting a data file

The default source is configured on the body element:

```html
<body data-graph-url="./data/graph.json">
```

A query parameter overrides it for the current page load:

```text
?data=examples/linear-proof.json
```

The path is resolved relative to the page. For security and predictable browser behavior, the JSON file must be served from the same origin as the page. A complete alternate example is provided in `examples/linear-proof.json`.

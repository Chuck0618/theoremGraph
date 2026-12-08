const KINDS = new Set(['main', 'theorem', 'lemma', 'proposition', 'corollary']);

function requireObject(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${path} must be an object`);
  }
  return value;
}

function requiredString(value, path) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${path} must be a non-empty string`);
  }
  return value;
}

function optionalString(value, path, fallback) {
  if (value === undefined) return fallback;
  return requiredString(value, path);
}

function displayNumber(value, path) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return requiredString(value, path);
}

function stringArray(value, path, { unique = true } = {}) {
  if (!Array.isArray(value)) throw new Error(`${path} must be an array`);
  const result = value.map((entry, index) => requiredString(entry, `${path}[${index}]`));
  if (unique && new Set(result).size !== result.length) {
    throw new Error(`${path} must not contain duplicate entries`);
  }
  return result;
}

export function normalizeGraph(raw) {
  requireObject(raw, 'The root');
  if (!Array.isArray(raw.results) || raw.results.length === 0) {
    throw new Error('results must be a non-empty array');
  }

  const ids = new Set();
  const results = raw.results.map((entry, index) => {
    requireObject(entry, `results[${index}]`);
    const path = `results[${index}]`;
    const id = requiredString(entry.id, `${path}.id`);
    if (ids.has(id)) throw new Error(`Duplicate result id: ${id}`);
    ids.add(id);
    if (!KINDS.has(entry.kind)) {
      throw new Error(`${path}.kind must be one of: ${[...KINDS].join(', ')}`);
    }
    const deps = entry.deps === undefined ? [] : stringArray(entry.deps, `${path}.deps`);
    return {
      id,
      number: displayNumber(entry.number, `${path}.number`),
      kind: entry.kind,
      title: requiredString(entry.title, `${path}.title`),
      section: optionalString(entry.section, `${path}.section`, 'Results'),
      detail: optionalString(entry.detail, `${path}.detail`, 'No additional detail is provided.'),
      deps,
    };
  });
  for (const result of results) {
    for (const dependency of result.deps) {
      if (!ids.has(dependency)) {
        throw new Error(`Result ${result.id} depends on missing id: ${dependency}`);
      }
      if (dependency === result.id) {
        throw new Error(`Result ${result.id} cannot depend on itself`);
      }
    }
  }

  const metadataInput = raw.metadata === undefined ? {} : requireObject(raw.metadata, 'metadata');
  const metadata = {
    title: optionalString(metadataInput.title, 'metadata.title', 'Theorem Dependencies'),
    subtitle: optionalString(
      metadataInput.subtitle,
      'metadata.subtitle',
      'Arrows point downward from a prerequisite to the result that uses it.',
    ),
    resultLabel: optionalString(metadataInput.resultLabel, 'metadata.resultLabel', 'results'),
  };

  const discoveredSections = [...new Set(results.map(result => result.section))];
  const requestedOrder = raw.sectionOrder === undefined
    ? []
    : stringArray(raw.sectionOrder, 'sectionOrder');
  const sectionOrder = [
    ...requestedOrder,
    ...discoveredSections.filter(section => !requestedOrder.includes(section)),
  ];

  const layoutInput = raw.layout === undefined ? {} : requireObject(raw.layout, 'layout');
  const maxColumns = layoutInput.maxColumns === undefined ? 6 : layoutInput.maxColumns;
  if (!Number.isInteger(maxColumns) || maxColumns < 1 || maxColumns > 12) {
    throw new Error('layout.maxColumns must be an integer between 1 and 12');
  }
  const overrideInput = layoutInput.levelOverrides === undefined
    ? {}
    : requireObject(layoutInput.levelOverrides, 'layout.levelOverrides');
  const levelOverrides = {};
  for (const [id, level] of Object.entries(overrideInput)) {
    if (!ids.has(id)) throw new Error(`layout.levelOverrides references missing id: ${id}`);
    if (!Number.isInteger(level) || level < 0 || level > 100) {
      throw new Error(`layout.levelOverrides.${id} must be an integer between 0 and 100`);
    }
    levelOverrides[id] = level;
  }
  const lastInLayer = layoutInput.lastInLayer === undefined
    ? []
    : stringArray(layoutInput.lastInLayer, 'layout.lastInLayer');
  for (const id of lastInLayer) {
    if (!ids.has(id)) throw new Error(`layout.lastInLayer references missing id: ${id}`);
  }

  return {
    metadata,
    sectionOrder,
    results,
    layout: { maxColumns, levelOverrides, lastInLayer },
  };
}

export function serializeGraph(data) {
  return JSON.stringify({
    format: 'theorem-graph-offline-text-v1',
    metadata: data.metadata,
    sectionOrder: data.sectionOrder,
    layout: data.layout,
    results: data.results,
  }, null, 2);
}

function normalizeOfflineText(text) {
  let raw;
  try { raw = JSON.parse(text); }
  catch { throw new Error('Offline text must be valid JSON. Paste the complete graph object.'); }
  if (raw.format !== undefined && raw.format !== 'theorem-graph-offline-text-v1') {
    throw new Error(`Unsupported offline format: ${raw.format}`);
  }
  return raw;
}

export async function loadGraph() {
  if (window.__offlineText) {
    const graph = normalizeGraph(normalizeOfflineText(window.__offlineText));
    graph.source = 'offline text';
    return graph;
  }
  if (window.location.protocol === 'file:') {
    const embedded = document.getElementById('default-graph-data');
    if (!embedded) throw new Error('The embedded default graph is missing.');
    const graph = normalizeGraph(JSON.parse(embedded.textContent));
    graph.source = 'embedded example';
    return graph;
  }
  const querySource = new URLSearchParams(window.location.search).get('data');
  const requested = querySource || document.body.dataset.graphUrl || './data/graph.json';
  const url = new URL(requested, document.baseURI);
  if (url.origin !== window.location.origin) {
    throw new Error('The data file must use the same origin as the page.');
  }
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`Cannot load ${url.pathname}: HTTP ${response.status}`);
  }
  let raw;
  try {
    raw = await response.json();
  } catch {
    throw new Error(`The data file is not valid JSON: ${url.pathname}`);
  }
  const graph = normalizeGraph(raw);
  graph.source = url.pathname;
  return graph;
}

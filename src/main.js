import { loadGraph, serializeGraph } from './data.js';

const KIND_LABELS = {
  main: 'Theorem', theorem: 'Theorem', lemma: 'Lemma',
  proposition: 'Proposition', corollary: 'Corollary',
};

function showError(error) {
  const status = document.getElementById('app-status');
  status.hidden = false;
  status.classList.add('error');
  status.textContent = `Unable to load the graph: ${error.message}`;
  const inspector = document.getElementById('inspector-content');
  const heading = document.createElement('h2');
  heading.textContent = 'Check the JSON data';
  const detail = document.createElement('p');
  detail.className = 'inspector-intro';
  detail.textContent = 'See JSON_FORMAT.md for the supported fields and validation rules.';
  inspector.replaceChildren(heading, detail);
  document.querySelectorAll('.control').forEach(button => { button.disabled = true; });
  document.documentElement.dataset.graphError = 'true';
}

async function main() {
  document.getElementById('graph-canvas').replaceChildren();
  const initialSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  initialSvg.id = 'graph-edges';
  initialSvg.setAttribute('class', 'graph-edges');
  document.getElementById('graph-canvas').appendChild(initialSvg);
  document.getElementById('text-content').replaceChildren();
  document.getElementById('inspector-content').replaceChildren();
  delete document.documentElement.dataset.graphError;
  const data = await loadGraph();
  const results = data.results;
  document.title = data.metadata.title;
  document.getElementById('page-title').textContent = data.metadata.title;
  document.getElementById('page-subtitle').textContent = data.metadata.subtitle;
  document.getElementById('result-count').textContent = String(results.length);
  document.getElementById('result-label').textContent = data.metadata.resultLabel;
  document.getElementById('header-stat').setAttribute('aria-label', `${results.length} ${data.metadata.resultLabel} in the graph`);

  const byId = new Map(results.map(result => [result.id, result]));
  const dependents = new Map(results.map(result => [result.id, []]));
  for (const result of results) {
    for (const dependency of result.deps) dependents.get(dependency).push(result.id);
  }

  // Longest-path layers make every dependency arrow point to a lower visual row.
  const levels = new Map();
  function getLevel(id, visiting = new Set()) {
    if (levels.has(id)) return levels.get(id);
    if (visiting.has(id)) throw new Error(`Dependency cycle at ${id}`);
    const node = byId.get(id);
    const nextVisiting = new Set(visiting).add(id);
    const level = node.deps.length ? Math.max(...node.deps.map(dep => getLevel(dep, nextVisiting))) + 1 : 0;
    levels.set(id, level);
    return level;
  }
  for (const result of results) getLevel(result.id);
  // Optional visual placement overrides are data-driven and never change the DAG.
  for (const [id,level] of Object.entries(data.layout.levelOverrides)) levels.set(id,level);
  for (const result of results) {
    for (const dependency of result.deps) {
      if (levels.get(result.id) <= levels.get(dependency)) {
        throw new Error(`Visual level of ${result.id} must be greater than its prerequisite ${dependency}`);
      }
    }
  }
  const maxLevel = Math.max(...levels.values());
  const layers = Array.from({length:maxLevel + 1}, () => []);
  for (const result of results) layers[levels.get(result.id)].push(result.id);

  // Barycentric ordering reduces crossings while preserving the vertical hierarchy.
  function orderLayers() {
    for (let pass = 0; pass < 4; pass++) {
      const downward = pass % 2 === 0;
      const sequence = downward ? layers.map((_,i) => i) : layers.map((_,i) => layers.length - 1 - i);
      for (const level of sequence) {
        if (level === 0 && downward) continue;
        const layer = layers[level];
        const centers = new Map();
        layer.forEach((id,index) => centers.set(id,index));
        const neighborIds = id => downward ? byId.get(id).deps : dependents.get(id);
        layer.sort((a,b) => {
          const aNeighbors = neighborIds(a).filter(id => levels.get(id) !== level);
          const bNeighbors = neighborIds(b).filter(id => levels.get(id) !== level);
          const center = (id,neighbors) => neighbors.length ? neighbors.reduce((sum,n) => {
            const parentLayer = layers[levels.get(n)];
            return sum + Math.max(0,parentLayer.indexOf(n));
          },0) / neighbors.length : centers.get(id);
          return center(a,aNeighbors) - center(b,bNeighbors);
        });
      }
    }
  }
  orderLayers();
  // Optional ordering hints place selected nodes at the end of their visual layer.
  for (const id of data.layout.lastInLayer) {
    const layer = layers[levels.get(id)];
    layer.push(layer.splice(layer.indexOf(id),1)[0]);
  }

  const NODE_WIDTH = 180;
  const NODE_HEIGHT = 82;
  const COLUMN_GAP = 20;
  const ROW_GAP = 48;
  const LEVEL_GAP = 58;
  const MAX_COLUMNS = data.layout.maxColumns;
  const MARGIN = 36;
  const positions = new Map();
  let y = MARGIN;
  let maxRowWidth = 0;

  for (const layer of layers) {
    const rowCount = Math.ceil(layer.length / MAX_COLUMNS);
    for (let row = 0; row < rowCount; row++) {
      const rowIds = layer.slice(row * MAX_COLUMNS,(row + 1) * MAX_COLUMNS);
      const rowWidth = rowIds.length * NODE_WIDTH + Math.max(0,rowIds.length - 1) * COLUMN_GAP;
      maxRowWidth = Math.max(maxRowWidth,rowWidth);
      rowIds.forEach((id,index) => {
        positions.set(id,{x:index * (NODE_WIDTH + COLUMN_GAP),y});
      });
      y += NODE_HEIGHT + (row === rowCount - 1 ? LEVEL_GAP : ROW_GAP);
    }
  }
  const graphWidth = maxRowWidth + 2 * MARGIN;
  const graphHeight = y - LEVEL_GAP + MARGIN;
  // Center every row independently within the fixed graph width.
  for (const layer of layers) {
    const rowCount = Math.ceil(layer.length / MAX_COLUMNS);
    for (let row = 0; row < rowCount; row++) {
      const rowIds = layer.slice(row * MAX_COLUMNS,(row + 1) * MAX_COLUMNS);
      const rowWidth = rowIds.length * NODE_WIDTH + Math.max(0,rowIds.length - 1) * COLUMN_GAP;
      const offset = MARGIN + (maxRowWidth - rowWidth) / 2;
      rowIds.forEach((id,index) => {
        const position = positions.get(id);
        position.x = offset + index * (NODE_WIDTH + COLUMN_GAP);
      });
    }
  }

  const canvas = document.getElementById('graph-canvas');
  const scaler = document.getElementById('graph-scaler');
  const viewport = document.getElementById('graph-viewport');
  const svg = document.getElementById('graph-edges');
  const inspector = document.getElementById('inspector-content');
  const zoomValue = document.getElementById('zoom-value');
  const zoomOut = document.getElementById('zoom-out');
  const zoomIn = document.getElementById('zoom-in');
  let selectedId = null;
  let zoom = 1;
  let autoFit = true;
  const edgeElements = [];
  const nodeElements = new Map();
  const NS = 'http://www.w3.org/2000/svg';

  canvas.style.width = `${graphWidth}px`;
  canvas.style.height = `${graphHeight}px`;
  svg.setAttribute('viewBox',`0 0 ${graphWidth} ${graphHeight}`);
  svg.setAttribute('width',graphWidth);
  svg.setAttribute('height',graphHeight);
  svg.innerHTML = `<defs>
    <marker id="arrow-default" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--edge)"></path></marker>
    <marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--active)"></path></marker>
  </defs>`;

  function nodeLabel(node) {
    return `${KIND_LABELS[node.kind]} ${node.number}`;
  }
  function edgeCurve(source,target) {
    const start = positions.get(source);
    const end = positions.get(target);
    const sx = start.x + NODE_WIDTH / 2;
    const sy = start.y + NODE_HEIGHT + 2;
    const tx = end.x + NODE_WIDTH / 2;
    const ty = end.y - 5;
    const distance = Math.max(38,ty - sy);
    const bend = Math.min(110,distance * .42);
    return `M ${sx} ${sy} C ${sx} ${sy + bend}, ${tx} ${ty - bend}, ${tx} ${ty}`;
  }
  for (const result of results) {
    for (const dependency of result.deps) {
      const path = document.createElementNS(NS,'path');
      path.setAttribute('d',edgeCurve(dependency,result.id));
      path.setAttribute('class','edge');
      path.setAttribute('marker-end','url(#arrow-default)');
      path.dataset.source = dependency;
      path.dataset.target = result.id;
      svg.appendChild(path);
      edgeElements.push(path);
    }
  }
  for (const result of results) {
    const position = positions.get(result.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `node kind-${result.kind}`;
    button.style.left = `${position.x}px`;
    button.style.top = `${position.y}px`;
    button.dataset.id = result.id;
    button.setAttribute('aria-label',`${nodeLabel(result)}: ${result.title}. Select to show dependencies.`);
    button.setAttribute('aria-pressed','false');
    const idLine = document.createElement('span');
    idLine.className = 'node-id';
    idLine.textContent = nodeLabel(result);
    const title = document.createElement('span');
    title.className = 'node-title';
    title.textContent = result.title;
    button.append(idLine,title);
    button.addEventListener('click',() => selectResult(result.id));
    canvas.appendChild(button);
    nodeElements.set(result.id,button);
  }

  function walk(id,neighbors) {
    const seen = new Set([id]);
    const stack = [id];
    while (stack.length) {
      const current = stack.pop();
      for (const next of neighbors(current)) {
        if (!seen.has(next)) { seen.add(next); stack.push(next); }
      }
    }
    return seen;
  }
  function activePath(id) {
    if (!id) return {nodes:new Set(),edges:new Set()};
    const nodes = new Set([...walk(id,key => byId.get(key).deps),...walk(id,key => dependents.get(key))]);
    const edges = new Set();
    function upstream(current) {
      for (const dep of byId.get(current).deps) {
        const key = `${dep}>${current}`;
        if (edges.has(key)) continue;
        edges.add(key);
        upstream(dep);
      }
    }
    function downstream(current) {
      for (const next of dependents.get(current)) {
        const key = `${current}>${next}`;
        if (edges.has(key)) continue;
        edges.add(key);
        downstream(next);
      }
    }
    upstream(id);
    downstream(id);
    return {nodes,edges};
  }
  function linkButton(id) {
    const node = byId.get(id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link-button';
    button.dataset.target = id;
    button.textContent = `${nodeLabel(node)} — ${node.title}`;
    return button;
  }
  function renderInspector() {
    inspector.replaceChildren();
    if (!selectedId) {
      const kicker = document.createElement('p');
      kicker.className = 'inspector-kicker';
      kicker.textContent = 'Reading direction';
      const heading = document.createElement('h2');
      heading.textContent = 'Choose a result';
      const intro = document.createElement('p');
      intro.className = 'inspector-intro';
      intro.textContent = 'The upper rows contain initial inputs. Each downward arrow leads to a result whose statement or proof directly uses the upper result.';
      const rule = document.createElement('hr');
      rule.className = 'inspector-rule';
      const detail = document.createElement('section');
      detail.className = 'detail-section';
      const subheading = document.createElement('h3');
      subheading.textContent = 'Trace a proof chain';
      const copy = document.createElement('p');
      copy.textContent = 'Click any node to highlight all of its upstream prerequisites and downstream applications. The panel then lists its direct prerequisites and direct dependents.';
      detail.append(subheading,copy);
      inspector.append(kicker,heading,intro,rule,detail);
      return;
    }
    const node = byId.get(selectedId);
    const path = activePath(selectedId);
    const kicker = document.createElement('p');
    kicker.className = 'inspector-kicker';
    kicker.textContent = `${nodeLabel(node)} · ${node.section}`;
    const heading = document.createElement('h2');
    heading.textContent = node.title;
    const description = document.createElement('section');
    description.className = 'detail-section';
    const descriptionTitle = document.createElement('h3');
    descriptionTitle.textContent = 'Role in the argument';
    const descriptionCopy = document.createElement('p');
    descriptionCopy.textContent = node.detail;
    description.append(descriptionTitle,descriptionCopy);
    const prerequisiteSection = document.createElement('section');
    prerequisiteSection.className = 'detail-section';
    const prerequisiteTitle = document.createElement('h3');
    prerequisiteTitle.textContent = `Direct prerequisites · ${node.deps.length}`;
    prerequisiteSection.appendChild(prerequisiteTitle);
    if (node.deps.length) {
      const list = document.createElement('div');
      list.className = 'link-list';
      node.deps.forEach(id => list.appendChild(linkButton(id)));
      prerequisiteSection.appendChild(list);
    } else {
      const empty = document.createElement('p');
      empty.className = 'empty-note';
      empty.textContent = 'No earlier theorem-like result is used.';
      prerequisiteSection.appendChild(empty);
    }
    const dependentSection = document.createElement('section');
    dependentSection.className = 'detail-section';
    const dependentTitle = document.createElement('h3');
    const directDependents = dependents.get(selectedId);
    dependentTitle.textContent = `Direct dependents · ${directDependents.length}`;
    dependentSection.appendChild(dependentTitle);
    if (directDependents.length) {
      const list = document.createElement('div');
      list.className = 'link-list';
      directDependents.forEach(id => list.appendChild(linkButton(id)));
      dependentSection.appendChild(list);
    } else {
      const empty = document.createElement('p');
      empty.className = 'empty-note';
      empty.textContent = 'No later result in the paper directly uses this entry.';
      dependentSection.appendChild(empty);
    }
    const rule = document.createElement('hr');
    rule.className = 'inspector-rule';
    const chain = document.createElement('p');
    chain.className = 'inspector-intro';
    chain.textContent = `${path.nodes.size} results are highlighted in the full upstream and downstream chain.`;
    inspector.append(kicker,heading,description,prerequisiteSection,dependentSection,rule,chain);
  }
  function updateGraph() {
    const path = activePath(selectedId);
    for (const [id,element] of nodeElements) {
      const isSelected = id === selectedId;
      element.classList.toggle('selected',isSelected);
      element.classList.toggle('related',Boolean(selectedId) && path.nodes.has(id) && !isSelected);
      element.classList.toggle('dimmed',Boolean(selectedId) && !path.nodes.has(id));
      element.setAttribute('aria-pressed',String(isSelected));
    }
    for (const edge of edgeElements) {
      const key = `${edge.dataset.source}>${edge.dataset.target}`;
      const active = Boolean(selectedId) && path.edges.has(key);
      edge.classList.toggle('active',active);
      edge.classList.toggle('dimmed',Boolean(selectedId) && !active);
      edge.setAttribute('marker-end',active ? 'url(#arrow-active)' : 'url(#arrow-default)');
    }
    renderInspector();
  }
  function centerNode(id) {
    const position = positions.get(id);
    viewport.scrollTo({
      left:(position.x + NODE_WIDTH / 2) * zoom - viewport.clientWidth / 2,
      top:(position.y + NODE_HEIGHT / 2) * zoom - viewport.clientHeight / 2,
      behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    });
  }
  function selectResult(id,fromInspector = false) {
    selectedId = selectedId === id && !fromInspector ? null : id;
    updateGraph();
    if (fromInspector && selectedId) centerNode(selectedId);
  }
  inspector.onclick = event => {
    const button = event.target.closest('button[data-target]');
    if (button) selectResult(button.dataset.target,true);
  };
  const inspectorToggle = document.getElementById('inspector-toggle');
  inspectorToggle.onclick = () => {
    const expanded = !document.body.classList.contains('inspector-expanded');
    document.body.classList.toggle('inspector-expanded', expanded);
    document.body.classList.toggle('inspector-collapsed', !expanded);
    inspectorToggle.setAttribute('aria-expanded', String(expanded));
    inspectorToggle.textContent = expanded ? 'Hide details' : 'Details';
  };
  document.getElementById('show-all').onclick = () => {
    selectedId = null;
    updateGraph();
  };
  document.onkeydown = event => {
    if (event.key === 'Escape' && selectedId) {
      selectedId = null;
      updateGraph();
    }
  };
  function applyZoom(nextZoom,preserveCenter = true) {
    const oldZoom = zoom;
    const centerX = (viewport.scrollLeft + viewport.clientWidth / 2) / oldZoom;
    const centerY = (viewport.scrollTop + viewport.clientHeight / 2) / oldZoom;
    zoom = Math.min(1.4,Math.max(.45,nextZoom));
    scaler.style.width = `${graphWidth * zoom}px`;
    scaler.style.height = `${graphHeight * zoom}px`;
    scaler.style.transform = `scale(${zoom})`;
    zoomValue.textContent = `${Math.round(zoom * 100)}%`;
    zoomOut.disabled = zoom <= .45;
    zoomIn.disabled = zoom >= 1.4;
    document.getElementById('fit-graph').setAttribute('aria-pressed',String(autoFit));
    if (preserveCenter) {
      viewport.scrollLeft = centerX * zoom - viewport.clientWidth / 2;
      viewport.scrollTop = centerY * zoom - viewport.clientHeight / 2;
    }
  }
  function fitGraph() {
    autoFit = true;
    const available = viewport.clientWidth - 24;
    const fitted = Math.min(1,available / graphWidth);
    const readableMinimum = viewport.clientWidth < 600 ? .8 : .45;
    applyZoom(Math.max(readableMinimum,fitted),false);
    viewport.scrollTo({left:0,top:0,behavior:'instant'});
  }
  zoomOut.onclick = () => { autoFit = false; applyZoom(zoom - .1); };
  zoomIn.onclick = () => { autoFit = false; applyZoom(zoom + .1); };
  document.getElementById('fit-graph').onclick = fitGraph;
  window.onresize = () => {
    if (!autoFit) return;
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(fitGraph);
  };

  function setupOfflineTools(data) {
    const dialog = document.getElementById('offline-dialog');
    const textarea = document.getElementById('offline-text');
    const status = document.getElementById('offline-status');
    document.getElementById('offline-tools').onclick = () => {
      textarea.value = serializeGraph(data);
      status.textContent = 'This is the complete graph, ready to copy or download.';
      if (!dialog.open) dialog.showModal();
    };
    document.getElementById('offline-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(textarea.value);
        status.textContent = 'Copied the complete offline graph to the clipboard.';
      } catch {
        textarea.focus(); textarea.select();
        document.execCommand('copy');
        status.textContent = 'Text selected. Copy it with Ctrl/Cmd+C.';
      }
    };
    document.getElementById('offline-download').onclick = () => {
      const blob = new Blob([textarea.value], {type: 'text/plain;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${data.metadata.title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').replace(/^-+|-+$/g, '') || 'theorem-graph'}.txt`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = 'Offline text downloaded. The file contains all results and dependencies.';
    };
    const fileInput = document.getElementById('offline-file');
    document.getElementById('offline-file-button').onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const file = fileInput.files[0];
      if (!file) return;
      textarea.value = await file.text();
      status.textContent = `Loaded ${file.name}. Review the text and choose Apply text.`;
    };
    document.getElementById('offline-apply').onclick = async () => {
      try {
        window.__offlineText = textarea.value;
        await main();
        dialog.close();
      } catch (error) { status.textContent = error.message; }
    };
    document.getElementById('offline-reset').onclick = async () => {
      delete window.__offlineText;
      await main();
      dialog.close();
    };
    document.getElementById('offline-close').onclick = () => dialog.close();
  }

  const sectionOrder = data.sectionOrder;
  const textContent = document.getElementById('text-content');
  for (const section of sectionOrder) {
    const heading = document.createElement('h3');
    heading.textContent = section;
    const list = document.createElement('ul');
    for (const node of results.filter(result => result.section === section)) {
      const item = document.createElement('li');
      const name = document.createElement('strong');
      name.textContent = `${nodeLabel(node)} (${node.title}). `;
      item.appendChild(name);
      item.append(document.createTextNode(node.detail));
      list.appendChild(item);
    }
    textContent.append(heading,list);
  }

  setupOfflineTools(data);
  updateGraph();
  requestAnimationFrame(fitGraph);

  document.getElementById('app-status').hidden = true;
  document.documentElement.dataset.graphReady = 'true';
}

main().catch(showError);

(() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

  function element(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(text, name, action, cls = '') {
    const b = element('button', cls, text);
    b.type = 'button';
    if (name) b.setAttribute('aria-label', name);
    b.addEventListener('click', action);
    return b;
  }
  function readingLink(item, open, cls) {
    const link = element('a', cls, item.title);
    link.href = location.pathname + location.search + '#read/' + encodeURIComponent(item.id);
    link.setAttribute('aria-label', 'Read ' + item.title);
    link.addEventListener('click', event => {
      if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      open(item.id);
    });
    return link;
  }
  function svg(tag, attrs) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  function actions(api, selected, select) {
    const bar = element('div', 'wf-actions');
    bar.setAttribute('role', 'group');
    function update(id) {
      const item = api.items.find(item => item.id === id);
      bar.replaceChildren();
      bar.hidden = !item;
      if (!item) return;
      bar.setAttribute('aria-label', 'Actions for ' + item.title);
      bar.append(button('Read', 'Read ' + item.title, () => api.open(id)));
      if (api.scope !== id) bar.append(button('Neighborhood', 'Explore neighborhood of ' + item.title, () => api.explore(id)));
      bar.append(button('Inspect', 'Inspect ' + item.title, () => api.inspect(id)),
        button('Commands', 'Commands for ' + item.title, () => api.commands(id)),
        button('×', 'Clear selection', () => select(null), 'wf-clear'));
    }
    update(selected);
    return { bar, update };
  }

  // A sheet's dimensions follow the shape of its contents. Coordinates are in
  // world space; opening a panel changes the viewport, never these positions.
  const landmarks = {
    go:       { wide: [-375, 63],   narrow: [-102, -40],  w: 147, h: 147 },
    tabs:     { wide: [-260, -193], narrow: [-92, -316],  w: 210, h: 99 },
    horizon:  { wide: [169, -175],  narrow: [100, -159],  w: 122, h: 157 },
    hypertext:{ wide: [-31, -19],   narrow: [101, 90],    w: 166, h: 96 },
    solo:     { wide: [382, 52],    narrow: [94, 325],    w: 116, h: 149 },
    barthes:  { wide: [-65, 204],   narrow: [-109, 205],  w: 174, h: 95 }
  };

  function geometry(items, scope, camera) {
    const seats = new Map();
    const compact = camera.layout === 'portrait';
    const local = !!scope;
    const neighbors = items.filter(item => item.id !== scope);
    const extra = items.filter(item => !landmarks[item.id]);
    for (const item of items) {
      const key = landmarks[item.id];
      let x, y;
      let w = key?.w || 154, h = key?.h || 94;
      if (!local && key) {
        [x, y] = compact ? key.narrow : key.wide;
      } else if (local && item.id === scope) {
        x = 0;
        y = 0;
      } else {
        const other = local ? neighbors : extra;
        const i = other.indexOf(item);
        if (local) {
          if (compact) {
            // A narrow field unfolds vertically. Leave a lane for the scoped sheet.
            const row = Math.floor(i / 2);
            const rows = Math.ceil(other.length / 2);
            const rowY = (row - (rows - 1) / 2) * 196;
            x = i % 2 ? 112 : -112;
            y = rowY + (rowY < 0 || (rowY === 0 && i % 2 === 0) ? -155 : 155);
          } else {
            const angle = -Math.PI * .81 + 2 * Math.PI * i / Math.max(3, other.length);
            x = Math.cos(angle) * Math.max(340, other.length * 49);
            y = Math.sin(angle) * Math.max(195, other.length * 29);
          }
        } else {
          x = (i % 3 - 1) * 227;
          y = 410 + Math.floor(i / 3) * 165;
        }
      }
      if (compact) { w *= .83; h *= .83; }
      const moved = camera.positions?.[item.id];
      seats.set(item.id, { x: moved?.x ?? x, y: moved?.y ?? y, w, h });
    }
    return seats;
  }

  function network(container, api) {
    const items = api.items;
    const camera = api.camera;
    const root = element('section', 'wf-network');
    root.tabIndex = 0;
    root.setAttribute('aria-label', 'Network. Use the arrow keys on the field to pan, plus and minus to zoom, or zero to fit. Select a sheet for actions or open its title to read.');
    const scene = element('div', 'wf-scene');
    const wires = svg('svg', { class: 'wf-wires', 'aria-hidden': 'true' });
    scene.append(wires);
    root.append(scene);
    container.replaceChildren(root);
    const abort = new AbortController();
    const listen = (node, type, fn, options) => node.addEventListener(type, fn, { ...options, signal: abort.signal });
    let width = root.clientWidth || container.clientWidth || window.innerWidth;
    let height = root.clientHeight || container.clientHeight || window.innerHeight;
    if (!camera.layout) camera.layout = width < 600 && height > width ? 'portrait' : 'landscape';
    const seats = geometry(items, api.scope, camera);
    const nodes = new Map();
    const lines = [];
    let selected = api.selected;
    let suppressedUntil = 0;
    let gesture;
    const fingers = new Map();
    const controls = actions(api, selected, select);
    root.append(controls.bar);
    const zoomBar = element('div', 'wf-zoom');
    zoomBar.setAttribute('role', 'group');
    zoomBar.setAttribute('aria-label', 'Network scale');
    const minus = button('−', 'Zoom out', () => zoom(1 / 1.25));
    const plus = button('+', 'Zoom in', () => zoom(1.25));
    const level = element('output', 'wf-level');
    level.setAttribute('aria-label', 'Current zoom');
    zoomBar.append(minus, level, plus, button('Fit', 'Fit visible resources', fit));
    root.append(zoomBar);

    for (const item of items) {
      const wrap = element('div', 'wf-node');
      wrap.dataset.resource = item.id;
      const page = button('', 'Select ' + item.title, () => select(item.id), 'wf-page');
      page.title = 'Select ' + item.title;
      const art = element('span', 'wf-art');
      art.setAttribute('aria-hidden', 'true');
      const preview = api.preview?.(item.id, true);
      art.append(preview || element('span', 'wf-fallback', item.short || item.title));
      page.append(art);
      const caption = readingLink(item, api.open, 'wf-caption');
      caption.title = item.title;
      wrap.append(page, caption);
      scene.append(wrap);
      nodes.set(item.id, { wrap, page, caption });
    }
    for (const edge of api.edges) {
      if (edge.from === edge.to || !nodes.has(edge.from) || !nodes.has(edge.to)) continue;
      const path = svg('line', {});
      const end = svg('circle', { r: 2.15 });
      const group = svg('g', {});
      const title = svg('title', {});
      title.textContent = [items.find(i => i.id === edge.from).title, edge.type, items.find(i => i.id === edge.to).title].join(' · ');
      group.append(title, path, end);
      wires.append(group);
      lines.push({ edge, group, path, end });
    }
    if (!items.length) root.append(element('p', 'wf-empty', 'No resources in this view.'));

    function mark(id) {
      selected = id;
      controls.update(id);
      for (const [key, dom] of nodes) {
        dom.wrap.classList.toggle('wf-current', key === id);
        dom.page.setAttribute('aria-pressed', String(key === id));
      }
      for (const { edge, group } of lines) group.classList.toggle('wf-active-link', edge.from === id || edge.to === id);
    }
    function select(id) {
      const previous = selected;
      mark(id);
      api.select(id);
      if (id === null && previous) nodes.get(previous)?.page.focus({ preventScroll: true });
    }

    function offset() {
      scene.style.transform = 'translate(' + (width / 2 - camera.x * camera.scale) + 'px,' + (height / 2 - camera.y * camera.scale) + 'px)';
    }
    function paint() {
      const s = camera.scale;
      for (const [id, pos] of seats) {
        const { wrap } = nodes.get(id);
        wrap.style.left = pos.x * s + 'px';
        wrap.style.top = pos.y * s + 'px';
        wrap.style.setProperty('--page-width', Math.max(14, pos.w * s) + 'px');
        wrap.style.setProperty('--page-height', Math.max(12, pos.h * s) + 'px');
        wrap.style.setProperty('--caption-width', clamp(pos.w * s + 45, 103, 250) + 'px');
        wrap.classList.toggle('wf-coarse', s * pos.w < (['go','horizon','solo'].includes(id) ? 44 : 72) || s * pos.h < 37);
        wrap.classList.toggle('wf-distant', s < .43);
      }
      for (const {edge, path, end} of lines) {
        const a = seats.get(edge.from), b = seats.get(edge.to);
        const dx = b.x - a.x, dy = b.y - a.y;
        const boundary = p => Math.min(p.w / 2 / (Math.abs(dx) || .001), p.h / 2 / (Math.abs(dy) || .001), .5);
        const ta = boundary(a), tb = boundary(b);
        const x1 = (a.x + dx * ta) * s, y1 = (a.y + dy * ta) * s;
        const x2 = (b.x - dx * tb) * s, y2 = (b.y - dy * tb) * s;
        path.setAttribute('x1', x1); path.setAttribute('y1', y1);
        path.setAttribute('x2', x2); path.setAttribute('y2', y2);
        end.setAttribute('cx', x2); end.setAttribute('cy', y2);
      }
      level.value = Math.round(100 * s) + '%';
      minus.disabled = s <= .145;
      plus.disabled = s >= 3;
      offset();
    }
    function fit() {
      if (!seats.size) return;
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const p of seats.values()) {
        left = Math.min(left, p.x - Math.max(p.w / 2, 75));
        right = Math.max(right, p.x + Math.max(p.w / 2, 75));
        top = Math.min(top, p.y - p.h / 2);
        bottom = Math.max(bottom, p.y + p.h / 2);
      }
      const padding = width < 600 ? 20 : clamp(width * .055, 32, 96);
      const topGap = width < 660 ? 62 : height < 460 ? 15 : 44;
      const bottomGap = width < 660 ? 92 : 82;
      camera.scale = clamp(Math.min((width - padding * 2) / Math.max(1, right - left),
        (height - topGap - bottomGap) / Math.max(1, bottom - top)), .14, 1.42);
      camera.x = (left + right) / 2;
      camera.y = (top + bottom) / 2 + (bottomGap - topGap) / (2 * camera.scale);
      paint();
    }
    function zoom(factor, x = width / 2, y = height / 2) {
      const before = camera.scale;
      camera.scale = clamp(before * factor, .14, 3);
      camera.x += (x - width / 2) * (1 / before - 1 / camera.scale);
      camera.y += (y - height / 2) * (1 / before - 1 / camera.scale);
      paint();
    }
    function move(id, dx, dy) {
      const p = seats.get(id);
      p.x += dx / camera.scale;
      p.y += dy / camera.scale;
      camera.positions ||= {};
      camera.positions[id] = { x: p.x, y: p.y };
      paint();
    }
    mark(selected);
    if (!Number.isFinite(camera.x) || !Number.isFinite(camera.y) || !(camera.scale > 0)) fit();
    else paint();

    const resize = new ResizeObserver(() => {
      if (root.clientWidth && root.clientHeight) {
        width = root.clientWidth;
        height = root.clientHeight;
        offset();
      }
    });
    resize.observe(root);
    listen(root, 'contextmenu', e => {
      const id = e.target.closest('.wf-page')?.parentElement.dataset.resource;
      if (id) { e.preventDefault(); select(id); api.commands(id); }
    });
    listen(root, 'dblclick', e => {
      const page = e.target.closest('.wf-page');
      if (page) api.open(page.parentElement.dataset.resource);
    });
    listen(root, 'keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey || !items.length) return;
      const fromPage = e.target.closest('.wf-page');
      const id = fromPage?.parentElement.dataset.resource;
      if (e.target !== root && !id) return;
      const step = e.shiftKey ? 48 : 16;
      const shifts = { ArrowLeft: [-step,0], ArrowRight: [step,0], ArrowUp: [0,-step], ArrowDown: [0,step] };
      if (shifts[e.key]) {
        const [dx, dy] = shifts[e.key];
        if (id) move(id, dx, dy);
        else { camera.x += dx / camera.scale; camera.y += dy / camera.scale; offset(); }
      } else if (e.key === '+' || e.key === '=') zoom(1.25);
      else if (e.key === '-') zoom(1 / 1.25);
      else if (e.key === '0') fit();
      else if (e.key === 'Enter' && id && selected === id) api.open(id);
      else return;
      e.preventDefault();
    });
    listen(root, 'focusin', e => {
      const wrap = e.target.closest('.wf-node');
      if (!wrap || !e.target.matches(':focus-visible')) return;
      const p = seats.get(wrap.dataset.resource);
      const x = width / 2 + (p.x - camera.x) * camera.scale;
      const y = height / 2 + (p.y - camera.y) * camera.scale;
      if (x < 20 || x > width - 20 || y < 20 || y > height - 55) {
        camera.x = p.x; camera.y = p.y; offset();
      }
    });
    listen(root, 'wheel', e => {
      if (e.ctrlKey || e.metaKey || e.target.closest('.wf-zoom,.wf-actions') || !items.length) return;
      e.preventDefault();
      const r = root.getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1;
      zoom(Math.exp(-clamp(e.deltaY * unit, -90, 90) * .003), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    listen(root, 'pointerdown', e => {
      if (e.button !== 0 || e.target.closest('.wf-actions,.wf-zoom,.wf-caption') || !items.length) return;
      const page = e.target.closest('.wf-page');
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 1) gesture = { id: page?.parentElement.dataset.resource, x: e.clientX, y: e.clientY, moving: false };
      else gesture = { moving: true };
      // Capture on the pressed control so an ordinary tap still activates it.
      (page || root).setPointerCapture(e.pointerId);
    });
    function pinch() {
      const [a, b] = [...fingers.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
    }
    listen(root, 'pointermove', e => {
      const old = fingers.get(e.pointerId);
      if (!old || !gesture) return;
      const pre = fingers.size === 2 && pinch();
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pre) {
        const now = pinch(), r = root.getBoundingClientRect();
        if (pre.d > 1 && now.d > 1) {
          zoom(now.d / pre.d, pre.x - r.left, pre.y - r.top);
          camera.x -= (now.x - pre.x) / camera.scale; camera.y -= (now.y - pre.y) / camera.scale; offset();
        }
      } else if (fingers.size === 1) {
        if (!gesture.moving && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 5) return;
        const dx = e.clientX - (gesture.moving ? old.x : gesture.x);
        const dy = e.clientY - (gesture.moving ? old.y : gesture.y);
        gesture.moving = true;
        root.classList.add('wf-moving');
        if (gesture.id) move(gesture.id, dx, dy);
        else { camera.x -= dx / camera.scale; camera.y -= dy / camera.scale; offset(); }
      }
    });
    function release(e) {
      if (!fingers.delete(e.pointerId)) return;
      if (gesture?.moving) suppressedUntil = performance.now() + 100;
      if (!fingers.size) { gesture = null; root.classList.remove('wf-moving'); }
      else gesture = { moving: true };
    }
    listen(root, 'pointerup', release);
    listen(root, 'pointercancel', release);
    listen(root, 'lostpointercapture', release);
    listen(root, 'click', e => {
      if (performance.now() < suppressedUntil && e.detail > 0 && e.target.closest('.wf-node')) {
        e.preventDefault(); e.stopPropagation();
      }
    }, { capture: true });
    const cleanup = () => { resize.disconnect(); abort.abort(); };
    cleanup.setSelected = mark;
    return cleanup;
  }

  function collection(container, api) {
    const root = element('section', 'wf-collection');
    const body = element('div', 'wf-collection-scroll');
    const grouped = api.view === 'board';
    let selected = api.selected;
    let groupBy = 'kind';
    const controls = actions(api, selected, pick);
    root.append(body, controls.bar);
    container.replaceChildren(root);
    function mark(id) {
      selected = id;
      controls.update(id);
      for (const row of body.querySelectorAll('[data-resource]')) {
        const current = row.dataset.resource === id;
        row.classList.toggle('wf-current', current);
        row.querySelector('.wf-pick')?.setAttribute('aria-pressed', String(current));
      }
    }
    function pick(id) {
      const previous = selected;
      mark(id); api.select(id);
      if (id === null && previous) [...body.querySelectorAll('[data-resource]')].find(row => row.dataset.resource === previous)?.querySelector('.wf-pick')?.focus();
    }
    function rowHead(item) {
      const cell = element('div', 'wf-row-head');
      const open = readingLink(item, api.open, 'wf-index-link');
      const pickButton = button('···', 'Actions for ' + item.title, () => pick(item.id), 'wf-pick');
      pickButton.title = 'Actions for ' + item.title;
      cell.append(open, pickButton);
      return cell;
    }
    function render() {
      body.replaceChildren();
      if (!api.items.length) {
        body.append(element('p', 'wf-empty', 'No resources in this view.'));
        return;
      }
      if (grouped) {
        const label = element('label', 'wf-group-label', 'Group by');
        const choice = element('select');
        for (const [value, title] of [['kind', 'Kind'], ['group', 'Collection']]) {
          const opt = element('option', '', title); opt.value = value; choice.append(opt);
        }
        choice.value = groupBy;
        choice.addEventListener('change', () => { groupBy = choice.value; render(); body.querySelector('select').focus(); });
        label.append(choice);
        body.append(label);
        const columns = element('div', 'wf-columns');
        const groups = new Map();
        for (const item of api.items) {
          const key = item[groupBy] || 'Unassigned';
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(item);
        }
        for (const [key, members] of groups) {
          const section = element('section', 'wf-column');
          section.append(element('h2', '', key));
          for (const item of members) {
            const card = element('div', 'wf-column-item');
            card.dataset.resource = item.id;
            card.append(rowHead(item), element('span', 'wf-index-detail', (groupBy === 'kind' ? item.group : item.kind) || ''));
            section.append(card);
          }
          columns.append(section);
        }
        body.append(columns);
      } else {
        const table = element('table', 'wf-table');
        table.setAttribute('aria-label', 'Resources');
        const tr = table.createTHead().insertRow();
        const columns = [['title','Resource'],['kind','Kind'],['group','Collection']];
        if (api.items.some(item => item.revision)) columns.push(['revision','Revision']);
        else if (api.items.some(item => item.date)) columns.push(['date','Record date']);
        for (const [key, title] of columns) {
          const th = element('th', 'wf-col-' + key, title); th.scope = 'col'; tr.append(th);
        }
        const tbody = table.createTBody();
        for (const item of api.items) {
          const row = tbody.insertRow(); row.dataset.resource = item.id;
          for (const [key, label] of columns) {
            const td = row.insertCell(); td.className = 'wf-col-' + key; td.dataset.label = label;
            if (key === 'title') td.append(rowHead(item));
            else td.textContent = item[key] || '—';
          }
        }
        body.append(table);
      }
      mark(selected);
    }
    render();
    const cleanup = () => {};
    cleanup.setSelected = mark;
    return cleanup;
  }

  window.WorkField = { mount(container, api) {
    return api.view === 'network' ? network(container, api) : collection(container, api);
  } };
})();

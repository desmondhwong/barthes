// A history entry retains the position and selection of one visit. The desk,
// pinned revisions and simulated runs belong to this tab, across visits.
(() => {
  'use strict';
  const {items, edges} = WorkData;
  const records = new Map(items.map(item => [item.id, item]));
  const byId = id => document.getElementById(id);
  const surface = byId('surface'), options = byId('options'), inspection = byId('inspection');
  const viewButton = byId('view-trigger'), commandButton = byId('command-trigger');
  const storageKey = 'barthes.v2.session.1';
  const views = ['network', 'list', 'board'];
  const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function button(label, fn, cls) {
    const el = node('button', label, cls);
    el.type = 'button'; el.addEventListener('click', fn);
    return el;
  }
  let stored = {};
  try { stored = JSON.parse(sessionStorage.getItem(storageKey)) || {}; } catch {}
  const state = {
    desk: [], targets: [], context: [], runs: [], cameras: {}, reader: {},
    frame: 'ordinary', readerSize: 100, pinned: null, ...stored
  };
  function save() {
    try { sessionStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
  }
  let current, unmount, palette, restoreTo;
  let serial = 0;
  const known = id => records.get(id);
  const title = id => known(id)?.title || id;
  function parse() {
    const parts = location.hash.slice(1).split('/');
    try {
      const mode = parts[0] || 'network';
      if (parts.length > 2) return {mode:'missing',id:location.hash.slice(1)};
      const id = decodeURIComponent(parts[1] || '');
      if (mode === 'read' && id || views.includes(mode)) return {mode, id:id || null};
    } catch {}
    return {mode:'missing',id:location.hash.slice(1)};
  }
  function routeURL(mode,id) {
    return location.pathname + location.search + '#' + mode + (id ? '/' + encodeURIComponent(id) : '');
  }
  function anchorLink(label, mode, id, fn, cls) {
    const el = node('a', label, cls); el.href = routeURL(mode,id);
    el.addEventListener('click', e => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); fn();
    });
    return el;
  }
  function persistEntry() {
    if (!current) return;
    if (current.mode === 'network') current.camera = structuredClone(state.cameras[current.id || 'workspace'] || {});
    current.scroll = surface.scrollTop;
    const focused = document.activeElement;
    if (surface.contains(focused) && focused !== surface) {
      current.focusId = focused.id || null;
      current.focusLabel = focused.getAttribute('aria-label') || null;
    }
    history.replaceState(current, '');
    save();
  }
  function navigation(mode, id = null, anchor = null) {
    closeOverlays();
    if (current.mode === mode && current.id === id) {
      if (anchor) byId(anchor)?.scrollIntoView({block:'center'});
      return;
    }
    persistEntry();
    const entry = {mode,id,select:mode === 'read' ? id : current.select,anchor,scroll:0,previous:true};
    entry.trail = [...current.trail, {mode,id}].slice(-24);
    history.pushState(entry,'',routeURL(mode,id));
    current = entry;
    render(true);
  }
  function collectionScope() {
    if (current.mode !== 'read') return current.id;
    const from = current.trail.slice(0,-1).reverse().find(step => views.includes(step.mode));
    if (from && collection(from.id).some(item => item.id === current.id)) return from.id;
    return known(current.id)?.parent || null;
  }
  function changeView(mode) {
    if (views.includes(mode)) navigation(mode, collectionScope());
  }
  function announce(text) { byId('announcement').textContent = text; }
  function select(id) {
    current.select = id;
    unmount?.setSelected?.(id);
    history.replaceState(current,''); save();
  }
  const isOnDesk = id => state.desk.includes(id);
  function toggleDesk(id) {
    if (!known(id)) return;
    if (isOnDesk(id)) {
      for (const group of ['desk','targets','context']) state[group] = state[group].filter(value => value !== id);
    } else state.desk.push(id);
    save();
  }
  function scopeId() {
    if (current.mode === 'read') return current.id === 'solo' ? 'solo-pdf' : current.id;
    return current.select || current.id || null;
  }
  function closeOverlays() {
    for (const d of [options,inspection]) if (d.open) d.close();
    palette?.close();
  }
  function commands(id = scopeId(), query = '') { closeOverlays(); palette.open(id, query); }
  function read(id,anchor) { navigation('read',id,anchor); }
  function explore(id) {
    navigation('network',id);
    if (id) select(id);
  }
  function related(id) { return edges.filter(edge => edge.from === id || edge.to === id); }
  function collection(id) {
    if (!id) return items.filter(item => !item.parent);
    const ids = new Set([id]);
    for (const edge of related(id)) { ids.add(edge.from); ids.add(edge.to); }
    return items.filter(item => ids.has(item.id));
  }
  function pathLabel(step) {
    if (step.mode === 'missing' || step.id && !known(step.id)) return 'Unavailable reference';
    if (step.mode === 'read') return title(step.id);
    return step.id ? title(step.id) + ' / ' + capital(step.mode) : capital(step.mode);
  }
  function drawPath() {
    const nav = byId('path');
    nav.replaceChildren(anchorLink('hyphaeon','network',null,() => navigation('network'), 'home'));
    current.trail.forEach((step, i, trail) => {
      const previous = trail[i-1];
      const inline = previous?.mode === 'read' && step.mode === 'read';
      const sep = node('span', inline ? '•' : '/', 'sep');
      sep.setAttribute('aria-hidden','true'); nav.append(sep);
      const last = i === trail.length-1;
      const element = last ? node('span',pathLabel(step)) :
        anchorLink(pathLabel(step),step.mode,step.id,() => history.go(i - trail.length + 1),'earlier');
      if (last) element.setAttribute('aria-current','location');
      nav.append(element);
    });
    nav.scrollLeft = nav.scrollWidth;
    document.title = pathLabel(current) + ' / hyphaeon';
  }
  function group(parent,title) {
    const section = node('section',null,'panel-group');
    if (title) section.append(node('h3',title));
    parent.append(section); return section;
  }
  function pair(list,name,value,literal) {
    const row = node('div',null,'value-pair');
    row.append(node('dt',name),node('dd',value,literal?'literal':'')); list.append(row);
  }
  function drawInspection(body, id, pinned) {
    body.replaceChildren();
    const item = known(id); if (!item) return;
    const props = group(body);
    const facts = node('dl');
    pair(facts,'Resource',item.title); pair(facts,'Type',item.kind);
    if (item.revision) pair(facts,'Revision',item.revision);
    pair(facts,'Source',item.path,true);
    pair(facts,'Identity',id,true);
    if (item.sample) pair(facts,'Material','Public specimen');
    props.append(facts);
    const relations = group(body,'Relationships');
    for (const edge of related(id)) {
      const outgoing = edge.from === id;
      const other = outgoing ? edge.to : edge.from;
      const row = node('div',null,'relation-row');
      const label = node('span', (outgoing ? 'To · ' : 'From · ') + edge.type);
      label.title = title(edge.from) + ' ' + edge.type + ' ' + title(edge.to);
      row.append(label,anchorLink(title(other),'read',other,() => read(other)));
      relations.append(row);
    }
    const actions = group(body); actions.classList.add('button-line');
    actions.append(button('Commands',() => commands(id)),button('Neighborhood',() => explore(id)));
    if (!pinned) actions.append(button('Pin inspector',() => {
      state.pinned = id; inspection.close(); save(); drawPin(); byId('pinned').querySelector('button').focus();
    }));
  }
  function drawPin() {
    const pin = byId('pinned');
    pin.hidden = !known(state.pinned);
    pin.replaceChildren();
    if (pin.hidden) return;
    const head = node('div',null,'panel-head'), body = node('div',null,'pin-body');
    head.append(node('h2','Inspect'),button('Unpin',() => { state.pinned = null; save(); drawPin(); viewButton.focus(); }));
    pin.append(head,body); drawInspection(body,state.pinned,true);
  }
  function inspect(id) {
    if (!known(id)) return;
    restoreTo = document.activeElement;
    closeOverlays();
    drawInspection(inspection.querySelector('.panel-body'),id,false);
    inspection.showModal();
  }
  function applyPreferences() {
    document.body.dataset.frame = state.frame;
    byId('reveal').hidden = state.frame !== 'zen';
    document.documentElement.style.setProperty('--reader-size',(state.readerSize/100)+'rem');
    save();
  }
  function choices(parent,title,values,active,fn) {
    const container = group(parent,title);
    const row = node('div',null,'menu-choices');
    for (const x of values) {
      const [value,label] = Array.isArray(x) ? x : [x,capital(x)];
      const action = button(label,() => {fn(value); if (options.open) drawOptions(label);},'menu-row');
      action.setAttribute('aria-pressed',String(value === active)); row.append(action);
    }
    container.append(row);
  }
  function drawOptions(focusLabel) {
    const body = options.querySelector('.panel-body'); body.replaceChildren();
    const scope = collectionScope();
    choices(body,scope && known(scope) ? 'Collection · '+title(scope) : 'Workspace collection',views,current.mode,changeView);
    const tools = group(body);
    for (const [label,fn] of [['Working set',()=>palette.desk()],['Activity',()=>palette.activity()]]) {
      tools.append(button(label,()=>{options.close();fn();},'menu-row'));
    }
    if (known(scopeId())) tools.append(button('Inspect '+title(scopeId()),()=>inspect(scopeId()),'menu-row'));
    if (state.frame === 'zen') tools.append(button('Commands',()=>commands(),'menu-row'));
    choices(body,'Appearance',['system','light','dark'],document.documentElement.dataset.theme || 'system',value=>{
      document.documentElement.dataset.theme = value;
      try { localStorage.setItem('barthes.v2.appearance',value); } catch {}
    });
    choices(body,'Frame',['ordinary','reduced','zen'],state.frame,value=>{
      state.frame = value; applyPreferences(); options.close();
      (value==='zen'?byId('reveal'):viewButton).focus();
      if (value==='zen') announce('Menu reveals controls. Escape exits Zen.');
    });
    if (current.mode === 'read') choices(body,'Reading size',[[100,'100%'],[125,'125%'],[150,'150%'],[200,'200%']],state.readerSize,value=>{
      state.readerSize = value; applyPreferences();
    });
    if (focusLabel) Array.from(body.querySelectorAll('button')).find(b=>b.textContent === focusLabel)?.focus();
  }
  function showOptions() {
    restoreTo = document.activeElement;
    drawOptions(); options.showModal();
  }
  function unavailable() {
    const article = node('article',null,'unavailable');
    article.append(node('h1','Unavailable reference'),node('p',current.id || location.hash,'literal'),
      node('p','This address is outside the sample workspace.'),
      anchorLink('Open workspace','network',null,()=>navigation('network')));
    return article;
  }
  function refresh() {
    const awaiting = state.runs.filter(run => run.status === 'Awaiting review').length;
    commandButton.title = awaiting ? awaiting + (awaiting === 1 ? ' checkpoint awaits review' : ' checkpoints await review') : 'Find resources and commands';
    viewButton.title = 'Collection, working set, activity and appearance';
    if (options.open) drawOptions();
  }
  function render(moveFocus) {
    const generation = ++serial;
    unmount?.(); unmount=null;
    surface.replaceChildren();
    const reading = current.mode === 'read';
    const missing = current.mode === 'missing' || current.id && !known(current.id);
    surface.classList.toggle('reading',reading && !missing);
    surface.scrollTop = 0; drawPath(); applyPreferences(); drawPin();
    if (missing) surface.append(unavailable());
    else if (reading) {
      surface.append(WorkReader.render(current.id,{
        open:read,explore,inspect,commands,toggleDesk,isOnDesk,selected:current.select,state:state.reader,save
      }));
    } else {
      const collectionItems = collection(current.id);
      const ids = new Set(collectionItems.map(item => item.id));
      const key = current.id || 'workspace';
      state.cameras[key] ||= {};
      if (current.camera) Object.assign(state.cameras[key],structuredClone(current.camera));
      unmount = WorkField.mount(surface,{
        items:collectionItems,edges:edges.filter(edge=>ids.has(edge.from)&&ids.has(edge.to)),
        selected:current.select,view:current.mode,scope:current.id,camera:state.cameras[key],
        select,open:id=>{select(id);read(id);},inspect,explore,commands,preview:WorkReader.preview
      });
    }
    refresh();
    requestAnimationFrame(()=>{
      if (generation !== serial) return;
      let el = current.focusId && byId(current.focusId);
      if (!el && current.focusLabel) el = [...surface.querySelectorAll('[aria-label]')].find(n=>n.getAttribute('aria-label') === current.focusLabel);
      if (moveFocus) (el || surface).focus({preventScroll:true});
      if (current.scroll) surface.scrollTop = current.scroll;
      else if (current.anchor) byId(current.anchor)?.scrollIntoView({block:'center'});
    });
    if (moveFocus) announce(pathLabel(current));
  }
  function snapshot() {
    persistEntry();
  }
  palette = WorkCommands.create({items,edges,open:read,explore,inspect,select,view:changeView,isOnDesk,toggleDesk,state,save,announce,refresh});
  commandButton.querySelector('kbd').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  commandButton.addEventListener('click',()=>commands());
  viewButton.addEventListener('click',showOptions);
  byId('reveal').addEventListener('click',showOptions);
  byId('skip').addEventListener('click',e=>{e.preventDefault();surface.focus();});
  for (const dialog of [inspection,options]) {
    dialog.querySelector('[data-close]').onclick = ()=>dialog.close();
    dialog.addEventListener('click',e=>{ if(e.target===dialog) {
      const r = dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close();
    }});
    dialog.addEventListener('close',()=>{
      if (document.activeElement === document.body && restoreTo?.isConnected && !restoreTo.hidden) restoreTo.focus();
    });
  }
  document.addEventListener('keydown',e=>{
    if(e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    const typing = e.target.closest('input,textarea,select,[contenteditable=true]');
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==='k') { e.preventDefault();commands();return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if(e.key==='/') {e.preventDefault(); commands();}
    else if(e.key==='Escape' && state.frame==='zen') {state.frame='ordinary';applyPreferences();viewButton.focus();}
    else if(e.key.toLowerCase()==='g') {if(current.mode==='read') changeView('network'); else if(current.select) read(current.select);}
    else if(e.key.toLowerCase()==='v') showOptions();
  });
  // Take the camera snapshot before a click navigates, and coalesce continuous
  // pan/scroll activity so even native browser Back has a recent entry state.
  let pending;
  function scheduleSnapshot() { clearTimeout(pending); pending = setTimeout(snapshot,70); }
  for(const event of ['pointerup','wheel','keyup','scroll']) surface.addEventListener(event,scheduleSnapshot,{capture:true,passive:true});
  surface.addEventListener('click',snapshot,true);
  for(const trigger of [viewButton,commandButton]) trigger.addEventListener('click',snapshot,true);
  window.addEventListener('pagehide',snapshot);
  history.scrollRestoration = 'manual';
  let lastURL = location.href;
  function restore() {
    clearTimeout(pending);
    const dest = parse(), saved = history.state;
    current = saved?.mode === dest.mode && saved?.id === dest.id && Array.isArray(saved.trail)
      ? saved : {...dest,select:dest.mode==='read'?dest.id:null,scroll:0,trail:[dest]};
    history.replaceState(current,''); lastURL=location.href;
    closeOverlays(); render(true);
  }
  window.addEventListener('popstate',restore);
  window.addEventListener('hashchange',()=>{if(lastURL !== location.href) restore();});
  restore();
})();

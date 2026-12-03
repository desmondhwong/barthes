(() => {
  'use strict';
  const records = new Map(window.WorkData.items.map(item => [item.id, item]));
  const svgNS = 'http://www.w3.org/2000/svg';
  const nth = [
    [22, 'Text input design'], [23, 'Go Field', 'go-capture'], [24, 'Pricing calculator'],
    [27, 'Solo Serif agreement', 'solo'], [33, 'Horizon Fund report', 'horizon'],
    [36, 'Hypertext workspace', 'hypertext']
  ];
  // One-based world coordinates (1252, 761) through (1270, 779), inclusive.
  // Crop of move 7,823,366 in the published first-run checkpoint archive.
  const later = [
    '0100110000200020002','2022002002000100020','2122200002122210001','0020022001012120111',
    '0012210020201020002','1201221001112021012','0102100000100000102','0001011001111022200',
    '0000110002002000122','1002000021200000100','0020100000020020001','0112001102010010000',
    '0000011010002010200','0012011010000000200','0000200200010022020','0022100002010120211',
    '2100000120001200000','0012200020201001200','2100201111002002002'
  ];
  const frames = {
    before: {rows: Array(19).fill('2'.repeat(19)), move:'7,716,104', counts:'361 white · 0 empty', label:'Before capture'},
    after: {rows: Array(19).fill('0'.repeat(19)), move:'7,716,105', counts:'361 empty', label:'After capture'},
    later: {rows: later, move:'7,823,366', counts:'75 black · 78 white · 208 empty', label:'Later observation'}
  };
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function svgElement(name, props) {
    const node = document.createElementNS(svgNS, name);
    for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
    return node;
  }
  function board(frameId) {
    const f = frames[frameId];
    const svg = svgElement('svg', {viewBox:'0 0 190 190', role:'img', 'aria-label':
      'Go position at move ' + f.move + '. ' + f.counts + ' in a 19 by 19 window.'});
    svg.append(svgElement('rect', {width:190,height:190,fill:'#cfba91'}));
    const stones = ['', '', ''];
    let grid = '';
    for (let i = 5; i < 190; i += 10) grid += 'M'+i+' 0v190M0 '+i+'h190';
    svg.append(svgElement('path', {d:grid,fill:'none',stroke:'#897853','stroke-width':'.75'}));
    for (const [y,row] of f.rows.entries()) {
      [...row].forEach((value, x) => {
        if (value === '0') return;
        stones[value] += 'M' + (x*10 + .7) + ' '+ (y*10+5) + 'a4.3 4.3 0 1 0 8.6 0a4.3 4.3 0 1 0 -8.6 0z';
      });
    }
    [1,2].forEach(c => {
      if (stones[c]) svg.append(svgElement('path', {d:stones[c],fill:c===1?'#292a25':'#fbf9eb',stroke:c===1?'#1b1c18':'#817b67','stroke-width':'.65'}));
    });
    return svg;
  }

  function op(label, fn) {
    const b = element('button', label);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function link(api, id, label, anchor) {
    const a = element('a', label || records.get(id)?.title || id);
    a.href = '#read/' + encodeURIComponent(id) + (anchor ? '/' + encodeURIComponent(anchor) : '');
    a.addEventListener('click', ev => {
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
      ev.preventDefault();
      api.open(id, anchor);
    });
    return a;
  }
  function file(url, text) {
    const node = element('a', text);
    node.href = url;
    node.target = '_blank';
    node.rel = 'noopener';
    node.setAttribute('aria-label',text+' (opens in new tab)');
    return node;
  }
  function paragraph(...parts) {
    const node = element('p'); node.append(...parts); return node;
  }
  function facts(rows) {
    const dl = element('dl',null,'wr-facts');
    for (const [label,value] of rows) {
      const dd = element('dd'); dd.append(value);
      dl.append(element('dt',label), dd);
    }
    return dl;
  }
  function pageImage(art, alt) {
    const img = element('img',null,'wr-art'); img.src = art; img.alt = alt; img.decoding = 'async'; return img;
  }

  function preview(id, compact) {
    const item = records.get(id);
    if (!item) return null;
    const wrap = element('div',null,'wr-preview');
    if (id === 'go' || id === 'go-capture') {
      wrap.append(board(id === 'go' ? 'later' : 'before'));
    } else if (item.art) {
      wrap.append(pageImage(item.art, item.title+' sample page'));
    } else if (id === 'tabs') {
      for (const [i,label] of nth.slice(0,3)) {
        const row = element('div',null,'wr-tabmini'+(i===23?' current':''));
        row.append(element('span',String(i)),element('span',label)); wrap.append(row);
      }
    } else if (id === 'barthes') {
      const svg = svgElement('svg',{viewBox:'0 0 166 89',role:'img','aria-label':'Selected links among Help, Your first net, Local files, Home, Publishing and Replies in the Barthes net'});
      // Corresponding documents in the public demo-barthes collection.
      const nodes = [[16,41,12,16],[43,16,14,20],[50,58,10,14],[87,37,20,28],[125,15,12,17],[137,60,12,17]];
      for (const [a,b] of [[0,1],[0,2],[1,3],[3,2],[3,4],[3,5],[4,5]]) {
        const [x,y,w,h] = nodes[a], [xx,yy,ww,hh] = nodes[b];
        svg.append(svgElement('line',{x1:x+w/2,y1:y+h/2,x2:xx+ww/2,y2:yy+hh/2,stroke:'#77816f'}));
      }
      for (const [x,y,w,h] of nodes) svg.append(svgElement('rect',{x,y,width:w,height:h,fill:'#fcfcf7',stroke:'#697367'}));
      wrap.append(svg);
    } else if (id === 'horizon-chart') {
      wrap.append(chart());
    } else if (id === 'hypertext') {
      for (const name of ['Go Field','Horizon Fund report','Solo Serif agreement']) wrap.append(element('span',name,'wr-citation'));
    } else {
      wrap.append(element('span', item.short,'wr-mini-text'));
    }
    if (compact) wrap.classList.add('wr-compact');
    return wrap;
  }

  function goReader(content, api) {
    const figure = element('figure',null,'wr-board');
    figure.id = 'capture';
    const graphic = element('div');
    const caption = element('figcaption');
    caption.setAttribute('aria-live','polite');
    const controls = element('div',null,'wr-controls');
    const buttons = new Map();
    function display(id) {
      const frame = frames[id];
      api.state.goFrame = id;
      api.save?.();
      graphic.replaceChildren(board(id));
      caption.textContent = 'Move ' + frame.move + ' · ' + frame.counts;
      buttons.forEach((b,key) => b.setAttribute('aria-pressed',String(key===id)));
    }
    for (const [id,frame] of Object.entries(frames)) {
      const b = op(frame.label, () => display(id));
      buttons.set(id,b); controls.append(b);
    }
    figure.append(graphic,caption,controls);
    const chosen = Object.hasOwn(frames,api.state.goFrame) ? api.state.goFrame : 'before';
    display(chosen);
    content.append(figure,
      paragraph('Black plays at (1551, 789), beyond the right edge of the window. The placement takes the last liberty of one connected chain. It removes 142,585 white stones across the field, including all 361 stones shown here.'),
      paragraph('The later observation returns to the same 19 × 19 window after 107,261 further placements. ',link(api,'go-digest','Read the project digest'),'.'),
      file('https://desmond.network/go-field/','Open the full Go Field replay'));
  }
  function digest(content, api) {
    content.append(facts([
      ['Record','Local v6 · 29 November 2026'],['Replay',link(api,'go-capture','Move 7,716,105')]]),
      element('h2','Recorded'), paragraph('The local v6 replay opens one placement before a chain of 142,585 white stones loses its last liberty. The public v2 reader includes the same capture under First run.'),
      element('h2','Interpretation'), paragraph('The later window holds 153 stones out of 361. A single local view obscures the earlier event because the capturing move occurred outside the frame.'),
      element('h2','Suggested comparison'), paragraph('Follow a second window closer to the final liberty. Compare both windows at the same move. The comparison is still open.'),
      file('https://desmond.network/go-field/','Published replay · First run'));
  }
  function tabs(content, api) {
    content.append(paragraph('Selected entries from the 36-tab group saved on 3 December 2026. The numbers retain their positions in the original group.'));
    const list = element('ol',null,'wr-tablist');
    for (const [i,title,target] of nth) {
      const li = element('li'); li.value = i;
      const l = target ? link(api,target,title) : element('span',title);
      l.id = 'slot-'+i;
      li.append(l); list.append(li);
    }
    content.append(list);
  }
  function chart(withDenominator = true) {
    const table = element('table',null,'wr-chart');
    table.append(element('caption','Illustrative awards'));
    const head = table.createTHead().insertRow();
    for (const col of ['Programme','Awards']) { const cell=element('th',col); cell.scope='col'; head.append(cell); }
    const body = table.createTBody();
    for (const [label,total] of [['Learning',10],['Access',6],['Research',4]]) {
      const row = body.insertRow();
      row.insertCell().textContent = label;
      const cell = row.insertCell();
      cell.append(element('span',withDenominator ? total+' / 20' : String(total)));
    }
    return table;
  }
  function reportIndex(content, api, id) {
    const addendum = id === 'horizon-addendum';
    content.append(paragraph(addendum
      ? 'The addendum documents the denominator used in the report. It has its own layout and one-page proof.'
      : 'One sample chart appears in two layouts. The feedback asks for the total beside each award count. The revised layout puts 20 next to every value.'));
    const rows = addendum ? [
      ['Layout',link(api,'horizon-addendum-v1')], ['Review copy',link(api,'horizon-addendum-proof')], ['Companion report',link(api,'horizon')]
    ] : [
      ['Revised layout',link(api,'horizon-v31')], ['Prior layout',link(api,'horizon-v3')],
      ['Correspondence',link(api,'horizon-feedback')], ['Data',link(api,'horizon-chart')], ['Companion report',link(api,'horizon-addendum')]
    ];
    content.append(facts(rows));
  }
  function transcript(item) {
    const detail = element('details',null,'wr-transcript');
    detail.append(element('summary','Read page as text'));
    if (item.group === 'Solo Serif') {
      detail.append(paragraph('Solo Serif · Annual agreement · v5'), facts([
        ['01  Use','The specimen covers one family in a single publication. The working files and the review copy share revision v5.'],
        ['02  Term','The sample term is twelve months from the start date. The parties and dates are unassigned.'],
        ['03  Review copy','The PDF is the reading copy. The layout is an editable source for this public demonstration.']
      ]),paragraph('Illustrative text. No license is granted.'));
    } else {
      detail.append(paragraph((item.parent === 'horizon-addendum' ? 'Allocation addendum' : 'Horizon Fund report')+' · '+item.revision),chart(item.revision !== 'v3'),
        paragraph(item.revision === 'v3' ? 'Each row gives the number of awards in one programme. The series contains 20 awards in all.'
          : item.revision === 'v1' ? 'This table uses invented programme data. The denominator is the full series of 20 awards.'
          : 'Each row gives the number of awards in one programme out of the full series. All three rows total 20 awards.'));
    }
    return detail;
  }
  function documentReader(content, api, item) {
    const pdf = item.kind === 'PDF';
    const controls = element('div',null,'wr-filecontrols');
    controls.append(file(item.path, pdf ? 'Open PDF' : 'Open SVG source'));
    const counterpart = pdf
      ? window.WorkData.edges.find(e => e.from === item.id && e.type === 'rendered from')?.to
      : window.WorkData.edges.find(e => e.to === item.id && e.type === 'rendered from')?.from;
    if (counterpart) controls.append(link(api,counterpart,pdf ? 'Editable layout' : 'Matching PDF'));
    const figure = element('figure',null,'wr-doc');
    figure.append(pageImage(item.art,item.title+'. Single page. Full text follows the page preview.'));
    content.append(controls,figure,transcript(item));
  }
  function render(id, api) {
    const item = records.get(id);
    const article = element('article',null,'wr-sheet');
    if (!item) { article.append(element('h1','Resource unavailable')); return article; }
    const body = element('div',null,'wr-body');
    const heading = element('header',null,'wr-heading');
    heading.append(element('h1',item.title));
    let descriptor = item.kind;
    if (id === 'go' || id === 'go-capture') descriptor = 'Seed 1 · 19 × 19 observation';
    else if (id === 'solo') descriptor = 'Public agreement specimen · v5';
    else if (id === 'horizon') descriptor = 'Project record · public sample';
    else if (id === 'hypertext') descriptor = 'Project record';
    else if (item.sample) descriptor += ' · Public sample';
    heading.append(element('span',descriptor));
    body.append(heading);
    const content = element('div',null,'wr-content');
    if (id === 'go' || id === 'go-capture') goReader(content,api);
    else if (id === 'tabs') tabs(content,api);
    else if (id === 'go-digest') digest(content,api);
    else if (id === 'horizon' || id === 'horizon-addendum') reportIndex(content,api,id);
    else if (id === 'solo') documentReader(content,api,records.get('solo-pdf'));
    else if ((item.kind === 'Layout' || item.kind === 'PDF') && item.art) documentReader(content,api,item);
    else if (id === 'solo-record') {
      content.append(facts([['Source',link(api,'solo-layout')],['Review copy',link(api,'solo-pdf')],['Revision','v5']]),
        paragraph('The layout and PDF contain the same public specimen text. Source and rendered proof are separately addressable. The specimen names no parties and grants no license.'));
    } else if (id === 'horizon-chart') {
      content.append(chart(),paragraph('The three programme counts sum to 20. ',link(api,'horizon-feedback','Review feedback'), ' asks for the denominator beside each count.'));
    } else if (id === 'horizon-feedback') {
      content.append(facts([['From','Sample reviewer'],['To','Layout desk'],['Subject','Denominator in award chart']]),
        paragraph('I can read the three counts, but I need to see what each one is out of. Please put the total beside each number.'),
        paragraph('The ',link(api,'horizon-v3','v3 layout'),' uses raw counts. ',link(api,'horizon-v31','The v3.1 layout'),' pairs each count with the total of 20.'));
    } else if (id === 'horizon-draft') {
      const draft = window.WorkData.draft;
      content.append(facts([['To',draft.recipient],['Subject',draft.subject],['State','Unsent sample']]),
        paragraph(draft.body),
        paragraph('The proof checkpoint binds the attachment and revision for each run.'));
    } else if (id === 'barthes') {
      content.append(paragraph('A document opens as a sheet in a field of linked blocks. Following a link adds its destination to the reading path. The network preserves the position of the same block.'),
        paragraph('In the ',file('https://barthes.network/?bn=demo-barthes&bp=home','Barthes net'), ', Home links to Publishing and Local files. Publishing leads to Replies. The sheet preview shows a selection of these authored links.'),
        paragraph(file('https://barthes.network/?bn=demo-hlc&bp=home','Read the HLC sample'), ' in the public Barthes reader.'),
        paragraph('See how the ',link(api,'hypertext','workspace project'),' uses these relationships.'));
    } else if (id === 'hypertext') {
      content.append(paragraph('The ',link(api,'tabs','saved Cube tab group'),' kept 36 places open. Go Field occupied place 23. A tab restored in place was still difficult to find.'),
        paragraph('The workspace brief brings ',link(api,'go','the experiment'),', ',link(api,'horizon','the report'),', and ',link(api,'solo','the agreement'),' into one field. Each resource retains an address and a way back into its material.'),
        paragraph(link(api,'barthes','Barthes'),' is the source for the spatial reading model.'));
    }
    const actions = element('footer',null,'wr-actions');
    // The primary action in a PDF or layout's reader binds to that exact file.
    const target = id === 'solo' ? 'solo-pdf' : id;
    const deskButton = op('',() => {
      api.toggleDesk(target);
      refreshDesk();
    });
    function refreshDesk() {
      const added = api.isOnDesk(target);
      deskButton.textContent = added ? 'Remove from desk' : 'Add to desk';
      deskButton.setAttribute('aria-pressed',String(added));
    }
    refreshDesk();
    actions.append(op('Commands',() => api.commands(target)),deskButton,op('Inspect',() => api.inspect(target)));
    body.append(content,actions); article.append(body);
    return article;
  }
  window.WorkReader = {render,preview};
})();

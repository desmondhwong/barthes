/* Public fixtures. The layouts, figures and correspondence are illustrative.
   The Go capture and selected Cube tab indices are recorded observations. */
(() => {
  const items = [];
  const edges = [];
  function item(id, title, kind, group, date, short, fields = {}) {
    const resource = { id, title, kind, group, date, short, path: 'sample:/' + id, ...fields };
    items.push(resource);
    return resource;
  }
  function edge(from, type, to) { edges.push({from, type, to}); }

  const go = 'Go Field', horizon = 'Horizon Fund', solo = 'Solo Serif';
  const goDate = '2026-11-29', sampleDate = '2026-12-03';
  item('go','Go Field','Experiment',go,goDate,'A fixed 19 × 19 window on a 1,900 × 1,900 lattice.',{path:'https://desmond.network/go-field/'});
  item('tabs','Cube tabs','Snapshot','Cube',sampleDate,'Selected entries from a saved group of 36 tabs.');
  item('horizon','Horizon Fund report','Project',horizon,sampleDate,'Two sample layouts, chart feedback and revision-bound proofs.',{art:'samples/horizon-layout-v3.1.svg'});
  item('solo','Solo Serif agreement','Document',solo,sampleDate,'Public agreement specimen and its editable layout.',{art:'samples/solo-layout-v5.svg'});
  item('barthes','Barthes','Reader','Barthes','2026-12-03','Linked documents in a spatial reader.',{path:'https://barthes.network/'});
  item('hypertext','Hypertext workspace','Workspace','Hypertext','2026-12-03','Project record for the spatial workspace and command interface.');

  item('go-capture','Historical capture','Replay',go,goDate,'Move 7,716,105 clears the observation window.',{parent:'go',revision:'v6 observation'});
  item('go-digest','Latest in Go Field','Digest',go,goDate,'Recorded changes, interpretation and an open question.',{parent:'go'});
  const report = {parent:'horizon',sample:true};
  for (const [version, suffix] of [['v3','v3'],['v3.1','v31']]) {
    const art = 'samples/horizon-layout-' + version + '.svg';
    item('horizon-'+suffix,'Report layout · '+version,'Layout',horizon,sampleDate,
      version === 'v3' ? 'Chart labeled with award counts.' : 'Chart labels include the denominator.',
      {...report, revision:version, art, path:art});
    item('horizon-proof-'+suffix,'Report proof · '+version,'PDF',horizon,sampleDate,'One-page proof of the public '+version+' layout.',
      {...report, revision:version, art, path:'samples/horizon-proof-'+version+'.pdf'});
    edge('horizon-proof-'+suffix,'rendered from','horizon-'+suffix);
    edge('horizon-'+suffix,'includes','horizon-chart');
  }
  item('horizon-feedback','Chart feedback','Thread',horizon,sampleDate,'The reviewer asks to show the denominator beside each award count.',report);
  item('horizon-chart','Award distribution','Chart',horizon,sampleDate,'20 illustrative awards across three programmes.',report);
  item('horizon-draft','Proof review draft','Draft',horizon,sampleDate,'Unsent sample message to review@example.invalid.',report);
  item('horizon-addendum','Allocation addendum','Report',horizon,sampleDate,'Separate one-page report for reusing the proof procedure.',
    {...report,art:'samples/horizon-addendum-v1.svg'});
  item('horizon-addendum-v1','Addendum layout · v1','Layout',horizon,sampleDate,'Methods note for the award distribution.',
    {parent:'horizon-addendum',sample:true,revision:'v1',art:'samples/horizon-addendum-v1.svg',path:'samples/horizon-addendum-v1.svg'});
  item('horizon-addendum-proof','Addendum proof · v1','PDF',horizon,sampleDate,'One-page proof of the allocation addendum.',
    {parent:'horizon-addendum',sample:true,revision:'v1',art:'samples/horizon-addendum-v1.svg',path:'samples/horizon-addendum-proof.pdf'});

  const agreement = {parent:'solo',sample:true,revision:'v5'};
  item('solo-pdf','Agreement PDF · v5','PDF',solo,sampleDate,'Reading copy of the public specimen.',
    {...agreement,art:'samples/solo-layout-v5.svg',path:'samples/solo-agreement-v5.pdf'});
  item('solo-layout','Agreement layout · v5','Layout',solo,sampleDate,'Editable vector source for the agreement specimen.',
    {...agreement,art:'samples/solo-layout-v5.svg',path:'samples/solo-layout-v5.svg'});
  item('solo-record','Agreement provenance','Record',solo,sampleDate,'Source, proof and scope of the public specimen.',agreement);

  for (const resource of items) if (resource.parent) edge(resource.parent,'contains', resource.id);
  edge('hypertext','references','tabs');
  edge('hypertext','references','go');
  edge('hypertext','draws on','barthes');
  edge('hypertext','references','horizon');
  edge('hypertext','references','solo');
  edge('tabs','records a tab for','go');
  edge('tabs','records a tab for','solo');
  edge('tabs','records a tab for','horizon');
  edge('go-digest','cites','go-capture');
  edge('horizon-feedback','discusses','horizon-chart');
  edge('horizon-v31','revision of','horizon-v3');
  edge('horizon-v31','addresses','horizon-feedback');
  edge('horizon-addendum-proof','rendered from','horizon-addendum-v1');
  edge('solo-pdf','rendered from','solo-layout');
  edge('solo-record','describes','solo-pdf');
  const draft = {
    recipient: 'review@example.invalid',
    subject: 'Report proof for review',
    body: 'The proof is ready for review. Please check the award counts and their denominator in the attached page.'
  };
  window.WorkData = {items, edges, draft};
})();

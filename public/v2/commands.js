/* Local commands share the same source bindings whether opened from a sheet,
   a search result, or the desk. Runs record user decisions in the sample. */
window.WorkCommands = (() => {
  "use strict";

  const proofs = {
    "horizon-v3": "horizon-proof-v3",
    "horizon-v31": "horizon-proof-v31",
    "horizon-addendum-v1": "horizon-addendum-proof"
  };

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function action(label, fn, key) {
    const button = el("button", label);
    button.type = "button";
    button.addEventListener("click", fn);
    if (key) button.dataset.key = key;
    return button;
  }

  function check(label, checked, onChange) {
    const wrap = el("label", undefined, "wc-check");
    const input = el("input");
    input.type = "checkbox";
    input.checked = checked;
    input.addEventListener("change", () => onChange(input.checked));
    wrap.append(input, el("span", label));
    return wrap;
  }

  function group(parent, label) {
    const section = el("section");
    section.append(el("h3", label));
    parent.append(section);
    return section;
  }

  function create(api) {
    const state = api.state;
    const items = api.items;
    const byId = new Map(items.map(item => [item.id, item]));
    const availableLayouts = Object.keys(proofs).filter(id => byId.has(id) && byId.has(proofs[id]));
    const draftTemplate = window.WorkData.draft;
    const title = id => byId.get(id)?.title || id;
    const children = id => items.filter(item => item.parent === id);
    const scopeLabel = id => id ? title(id) : "hyphaeon";
    const dialog = el("dialog", undefined, "wc-dialog");
    dialog.setAttribute("aria-labelledby", "wc-title");
    document.body.append(dialog);
    const remembered = new Map();
    let history = [];
    let page = null;
    let origin;
    let leaveForResource = false;
    let rememberScope;

    function save() { api.save(); }
    function capture() {
      if (!page) return;
      page.focusKey = document.activeElement?.closest("[data-key]")?.dataset.key;
      page.scroll = dialog.querySelector(".wc-body")?.scrollTop || 0;
    }
    function show(next, push = true) {
      if (push && page) {
        capture();
        history.push(page);
      }
      page = next;
      if (!dialog.open) {
        origin = document.activeElement;
        dialog.showModal();
      }
      render();
    }
    function back() {
      if (!history.length) return close();
      page = history.pop();
      render(true);
    }
    function close() {
      if (!dialog.open) return;
      capture();
      // Store the current search and its trail per invocation scope.
      const trail = [...history, page];
      const last = trail.findLastIndex(p => p?.type === "browse");
      if (last >= 0) remembered.set(rememberScope, trail.slice(0, last + 1));
      dialog.close();
      if (!leaveForResource && origin?.isConnected) origin.focus({preventScroll:true});
      history = [];
      page = null;
    }
    function leave(fn) {
      leaveForResource = true;
      close();
      leaveForResource = false;
      fn();
    }
    function browse(scope = null, query = "") {
      return {type:"browse", scope, query, recent:false};
    }
    function open(scope = null, query = "") {
      scope = typeof scope === "object" ? scope?.id || null : scope || null;
      if (dialog.open) close();
      rememberScope = scope;
      const stored = !query && remembered.get(scope);
      if (stored?.length) {
        history = stored.slice(0, -1);
        show(stored.at(-1), false);
      } else {
        show(browse(scope, query), false);
      }
    }
    function start(type) {
      if (!dialog.open) rememberScope = null;
      show({type});
    }
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      back();
    });
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close();
    });
    dialog.addEventListener("keydown", event => {
      if (event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        event.stopPropagation();
        if (page.type !== "browse" || page.scope) show(browse(null, page.type === "browse" ? page.query : ""));
        dialog.querySelector("input[type=search]")?.focus();
        return;
      }
      if (page.type !== "browse") return;
      const input = event.target.matches('input[type="search"]');
      const results = [...dialog.querySelectorAll(".wc-result")];
      const index = results.indexOf(event.target);
      if (index < 0 && !input) return;
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && results.length) {
        event.preventDefault();
        const next = index < 0 ? (event.key === "ArrowDown" ? 0 : results.length - 1)
          : (index + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
        results[next].focus();
      } else if (input && event.key === "Enter") {
        event.preventDefault();
        results[0]?.click();
      } else if (!input && event.key === "ArrowRight" && event.target.dataset.resource) {
        event.preventDefault();
        event.target.click();
      } else if (!input && event.key === "ArrowLeft" && history.length) {
        event.preventDefault();
        back();
      }
    });

    function render(restore = false) {
      dialog.replaceChildren();
      const header = el("header", undefined, "wc-head");
      const names = {browse:"Commands", desk:"Desk", activity:"Activity", proof:"Prepare proof", run:"Review checkpoint", artifact:title(page.id)};
      const heading = el("h2", names[page.type]);
      heading.id = "wc-title";
      heading.tabIndex = -1;
      if (history.length) header.append(action("Back", back, "back"));
      header.append(heading, action("Close", close, "close"));
      const body = el("div", undefined, "wc-body");
      dialog.append(header, body);
      if (page.type === "browse") renderBrowser(body);
      if (page.type === "desk") renderDesk(body);
      if (page.type === "proof") renderProof(body);
      if (page.type === "activity") renderActivity(body);
      if (page.type === "run") renderRun(body);
      if (page.type === "artifact") renderArtifact(body);
      const target = restore && page.focusKey &&
        [...dialog.querySelectorAll("[data-key]")].find(node => node.dataset.key === page.focusKey);
      (target || body.querySelector("input[type=search]") || heading).focus({preventScroll:true});
      body.scrollTop = restore ? page.scroll || 0 : 0;
    }
    function result(parent, label, meta, fn, key, resource = false) {
      const btn = action("", fn, key);
      btn.className = "wc-result";
      if (resource) btn.dataset.resource = "true";
      btn.append(el("span", label), el("span", meta, "wc-meta"));
      parent.append(btn);
    }
    function browseItem(id) { show(browse(id)); }
    function renderBrowser(body) {
      const item = byId.get(page.scope);
      const scope = el("nav", undefined, "wc-scope");
      scope.setAttribute("aria-label", "Command scope");
      const lineage = [];
      let cursor = item;
      while (cursor && !lineage.includes(cursor.id)) {
        lineage.unshift(cursor.id);
        cursor = byId.get(cursor.parent);
      }
      for (const id of [null, ...lineage]) {
        if (scope.childElementCount) {
          const separator = el("span", "/");
          separator.setAttribute("aria-hidden","true");
          scope.append(separator);
        }
        if (id === page.scope) {
          const currentScope = el("span",scopeLabel(id));
          currentScope.setAttribute("aria-current","location");
          scope.append(currentScope);
        } else {
          const ancestor = action(scopeLabel(id), () => show(browse(id, page.query)), "scope-" + (id || "root"));
          ancestor.title = id ? "Search within " + title(id) : "Search the whole workspace";
          scope.append(ancestor);
        }
      }
      const search = el("input");
      search.type = "search";
      search.dataset.key = "query";
      search.placeholder = "Find a resource or enter a command";
      search.setAttribute("aria-label", search.placeholder);
      search.autocomplete = "off";
      search.spellcheck = false;
      search.value = page.query;
      const results = el("div", undefined, "wc-results");
      body.append(scope, search, results);
      const populate = () => {
        results.replaceChildren();
        const query = page.query.trim().toLowerCase();
        const words = query.split(/\s+/).filter(Boolean);
        const matches = words.length ? text => words.every(w => text.toLowerCase().includes(w)) : () => true;
        const commandGroup = el("div");
        const cmd = (label, alias, fn, key, always = false) => {
          if (always || matches(label + " " + alias)) result(commandGroup, label, alias, fn, key);
        };
        if (item) {
          cmd("Open resource", item.kind, () => leave(() => api.open(item.id)), "open");
          cmd("Explore neighborhood", "", () => leave(() => api.explore(item.id)), "explore");
          cmd("Inspect properties", "", () => leave(() => api.inspect(item.id)), "inspect");
          cmd(api.isOnDesk(item.id) ? "Remove from desk" : "Add to desk", "", () => {
            toggleDesk(item.id);
            populate();
            results.querySelector('[data-key="desk-toggle"]')?.focus();
          }, "desk-toggle");
        }
        cmd("Working set", "/desk", () => start("desk"), "desk");
        const canProof = !item || item.id === "horizon" || item.parent === "horizon" ||
          item.parent === "horizon-addendum" || availableLayouts.includes(item.id);
        const proofRequested = query === "/proof" || /\b(proof|proofread|prepare pdf|export pdf)\b/.test(query);
        if (canProof || proofRequested) {
          cmd("Prepare report proof", "/proof", () => beginProof(page.scope, page.query), "proof", proofRequested);
        }
        const digestRequested = query.includes("latest") && /\bgo\b/.test(query);
        if (byId.has("go-digest") && (digestRequested || item?.id === "go" || query.includes("digest"))) {
          cmd("Latest in Go Field", "Project digest", () => leave(() => api.open("go-digest")), "digest", true);
        }
        cmd("Activity", "/activity", () => start("activity"), "activity");
        if (!item && query) {
          for (const view of ["network", "list", "board"]) {
            cmd("Open " + view, "Workspace view", () => leave(() => api.view(view)), view);
          }
        }
        const entryRows = el("div");
        // Empty scope starts with projects. A query searches the indexed sample
        // globally or across descendants of the current resource.
        const atScope = id => {
          const seen = new Set();
          let parent = byId.get(id)?.parent;
          while (parent && !seen.has(parent)) {
            if (parent === page.scope) return true;
            seen.add(parent);
            parent = byId.get(parent)?.parent;
          }
          return false;
        };
        let candidates = query ? items.filter(r => (!item || atScope(r.id)) &&
          matches([r.title, r.kind, r.short, r.path, r.revision, r.group].filter(Boolean).join(" ")))
          : item ? children(item.id) : items.filter(r => !r.parent);
        const sortByName = (a,b) => a.title.localeCompare(b.title);
        candidates.sort(page.recent
          ? (a,b) => (b.date || "").localeCompare(a.date || "") || sortByName(a,b)
          : (a,b) => Number(Boolean(a.parent)) - Number(Boolean(b.parent)) || sortByName(a,b));
        for (const r of candidates) result(entryRows, r.title, page.recent && r.date ? r.date : r.kind,
          () => browseItem(r.id), r.id, true);
        if (query && commandGroup.children.length) results.append(commandGroup);
        if (candidates.length) {
          const block = group(results, item ? "Resources in scope" : "Resources");
          const order = action(page.recent ? "Order by name" : "Order by date", () => {
            page.recent = !page.recent;
            populate();
            results.querySelector('[data-key="order"]')?.focus();
          }, "order");
          block.firstChild.append(order);
          block.append(entryRows);
        }
        if (!query && item?.path) results.prepend(el("p", item.path, "wc-path"));
        if (!query) {
          const block = group(results, "Commands");
          block.append(commandGroup);
          if (item) {
            const links = api.edges.filter(edge => edge.type !== "contains" && (edge.to === item.id || edge.from === item.id));
            if (links.length) {
              const relations = group(results, "Connections");
              for (const edge of links) {
                const outgoing = edge.from === item.id;
                const neighbor = outgoing ? edge.to : edge.from;
                result(relations, title(neighbor), outgoing ? edge.type : title(neighbor) + " " + edge.type + " this resource",
                  () => browseItem(neighbor), "related-" + neighbor, true);
              }
            }
          }
        }
        if (!entryRows.children.length && !commandGroup.children.length) results.append(el("p","No matches in this scope."));
      };
      search.addEventListener("input", () => { page.query = search.value; populate(); });
      populate();
    }

    function toggleDesk(id) {
      api.toggleDesk(id);
      if (!api.isOnDesk(id)) {
        state.targets = state.targets.filter(x => x !== id);
        state.context = state.context.filter(x => x !== id);
      }
      save();
      api.announce((api.isOnDesk(id) ? "Added to desk: " : "Removed from desk: ") + title(id));
    }
    function changeMembership(field, id, present) {
      state[field] = state[field].filter(x => x !== id);
      if (present) state[field].push(id);
      save();
    }
    function renderDesk(body) {
      if (!state.desk.length) {
        body.append(el("p","The desk is empty."), action("Find resources", () => show(browse(null))));
        return;
      }
      const list = el("div");
      const actions = el("div", undefined, "wc-actions");
      body.append(list, actions);
      const updateActions = () => {
        actions.replaceChildren();
        const targets = state.targets.filter(id => state.desk.includes(id) && byId.has(id));
        if (targets.length) {
          actions.append(action("Review selection (" + targets.length + ")", () => {
            const run = record({kind:"review", targets:[...targets], context:[...state.context]});
            show({type:"run", id:run.id});
          }));
          if (targets.length === 1 && availableLayouts.includes(targets[0])) {
            actions.append(action("Prepare proof", () => beginProof(targets[0], "", true)));
          }
        } else {
          actions.append(el("span","Select a target to review.", "wc-meta"));
        }
        actions.append(action("Find resources", () => show(browse(null))));
      };
      for (const id of state.desk) {
        const row = el("div", undefined, "wc-desk-row");
        row.append(action(title(id), () => browseItem(id), id));
        for (const [field, label] of [["targets","Target"],["context","Context"]]) {
          const option = check(label, state[field].includes(id), checked => {
            changeMembership(field, id, checked); updateActions();
          });
          option.firstChild.setAttribute("aria-label", label + " · " + title(id));
          row.append(option);
        }
        const remove = action("Remove", () => { toggleDesk(id); render(); });
        remove.setAttribute("aria-label", "Remove " + title(id) + " from desk");
        row.append(remove);
        list.append(row);
      }
      updateActions();
    }

    function beginProof(scope, instruction = "", useDesk = false) {
      const item = byId.get(scope);
      const family = scope === "horizon-addendum" || item?.parent === "horizon-addendum" ? "horizon-addendum"
        : scope === "horizon" || item?.parent === "horizon" ? "horizon" : null;
      let source = availableLayouts.includes(scope) ? scope :
        availableLayouts.find(id => proofs[id] === scope) || null;
      if (!source && /\baddendum\b/i.test(instruction)) source = "horizon-addendum-v1";
      else if (!source && /\bv?3\.1\b/i.test(instruction)) source = "horizon-v31";
      else if (!source && /\bv3\b/i.test(instruction)) source = "horizon-v3";
      if (!source && !scope && state.targets.length === 1 && availableLayouts.includes(state.targets[0])) source = state.targets[0];
      const context = useDesk ? state.context.filter(id => byId.has(id)) : [];
      if (/\b(feedback|thread)\b/i.test(instruction) && byId.has("horizon-feedback") && !context.includes("horizon-feedback")) context.push("horizon-feedback");
      show({type:"proof", source, family, context, instruction:instruction.trim()});
    }
    function record(data) {
      const run = {
        id:globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2)),
        date:new Date().toISOString(), status:"Awaiting review", ...data
      };
      state.runs.unshift(run);
      save();
      api.refresh();
      api.announce("Review checkpoint recorded in Activity.");
      return run;
    }
    function facts(parent, entries) {
      const dl = el("dl", undefined, "wc-facts");
      for (const [name, value] of entries) {
        const dd = el("dd");
        if (value instanceof Node) dd.append(value);
        else dd.textContent = value;
        dl.append(el("dt", name), dd);
      }
      parent.append(dl);
    }
    function renderProof(body) {
      if (page.instruction && page.instruction !== "/proof") body.append(el("p",page.instruction, "wc-instruction"));
      const selection = el("fieldset");
      selection.append(el("legend", "Source revision"));
      const revision = byId.get(page.source);
      if (revision && !page.choosing) {
        facts(selection, [["Layout",revision.title],["Path",el("code",revision.path || revision.id)]]);
        selection.append(action("Change source", () => { page.choosing = true; render(); }));
      } else {
        const options = availableLayouts.filter(id => !page.family || byId.get(id)?.parent === page.family);
        for (const id of options) {
          const label = el("label", undefined, "wc-check");
          const radio = el("input");
          radio.type = "radio";
          radio.name = "wc-source";
          radio.value = id;
          radio.checked = id === page.source;
          radio.addEventListener("change", () => {
            page.source = id; page.choosing = false; render();
            dialog.querySelector(".wc-prepare")?.focus();
          });
          label.append(radio, el("span", title(id)));
          selection.append(label);
        }
      }
      body.append(selection);
      const bindings = el("fieldset");
      bindings.append(el("legend","Context"));
      const allowed = [...new Set(["horizon-feedback", ...state.desk, ...page.context])].filter(id => id !== page.source && byId.has(id));
      for (const id of allowed) bindings.append(check(title(id), page.context.includes(id), value => {
        page.context = page.context.filter(x => x !== id);
        if (value) page.context.push(id);
      }));
      body.append(bindings);
      if (revision) facts(body, [["Proof sample",title(proofs[revision.id])],["Draft recipient",draftTemplate.recipient]]);
      body.append(el("p","Simulation · inspect the sample PDF and draft before marking the review complete.", "wc-meta"));
      const prepare = action("Prepare review", () => {
        if (!page.source || !availableLayouts.includes(page.source)) return;
        const artifact = proofs[page.source];
        const draft = {...draftTemplate, attachment:byId.get(artifact).path, revision:revision.revision};
        const run = record({kind:"proof", source:page.source, artifact, draft,
          targets:[page.source], context:page.context.filter(id => id !== page.source), instruction:page.instruction});
        // Back from a recorded checkpoint returns to the invoking scope.
        show({type:"run", id:run.id}, false);
      });
      prepare.className = "wc-prepare";
      prepare.disabled = !revision;
      body.append(prepare);
    }
    function renderActivity(body) {
      if (!state.runs.length) {
        body.append(el("p","No review checkpoints recorded."), action("Prepare report proof", () => beginProof(null)));
        return;
      }
      for (const run of state.runs) {
        result(body, run.kind === "proof" ? "Proof · " + title(run.source) : "Review · " + run.targets.map(title).join(", "),
          run.status, () => show({type:"run", id:run.id}), run.id);
      }
    }
    function renderArtifact(body) {
      const item = byId.get(page.id);
      const link = el("a", "Open " + item.kind.toLowerCase() + " in a new tab");
      link.href = item.path;
      link.target = "_blank";
      link.rel = "noopener";
      body.append(el("p", item.path, "wc-path"), link);
      if (item.kind === "PDF") {
        const pdf = el("object", undefined, "wc-document");
        pdf.type = "application/pdf";
        pdf.data = item.path;
        pdf.setAttribute("aria-label", item.title);
        pdf.append(el("p","Use the file link to open this PDF in your viewer."));
        body.append(pdf);
      } else {
        const pageImage = el("img", undefined, "wc-document");
        pageImage.src = item.path;
        pageImage.alt = item.title + ". " + item.short;
        body.append(pageImage);
      }
    }
    function renderRun(body) {
      const run = state.runs.find(r => r.id === page.id);
      if (!run) { body.append(el("p","This checkpoint is unavailable.")); return; }
      const isProof = run.kind === "proof";
      const summary = el("p", isProof ? "Proof · " + title(run.source) : "Review selected resources");
      body.append(summary, el("p",run.status + " · simulation","wc-meta"));
      const details = el("details", undefined, "wc-detail");
      details.open = page.detail ?? true;
      details.append(el("summary","Bindings and artifacts"));
      details.addEventListener("toggle", () => { if (page?.id === run.id) page.detail = details.open; });
      const sourceLink = id => action(title(id), () => {
        const item = byId.get(id);
        if (item && ["PDF","Layout"].includes(item.kind) && item.path.startsWith("samples/")) {
          show({type:"artifact", id});
        } else {
          leave(() => api.open(id));
        }
      }, "artifact-" + id);
      const refs = ids => {
        const span = el("div", undefined, "wc-ref-list");
        if (!ids.length) span.textContent = "None";
        for (const id of ids) span.append(sourceLink(id));
        return span;
      };
      facts(details, [["Target",refs(run.targets)],["Context",refs(run.context)]]);
      if (isProof) {
        const source = byId.get(run.source);
        const artifactLink = sourceLink(run.artifact);
        const message = run.draft || {...draftTemplate, attachment:byId.get(run.artifact)?.path || run.artifact};
        const draft = el("div", undefined, "wc-draft");
        draft.append(el("div","To · " + message.recipient),
          el("div","Subject · " + message.subject),
          el("p",message.body), el("div","Attachment · " + message.attachment.split("/").at(-1)));
        const bindings = [["Layout path",el("code",source?.path || run.source)]];
        for (const edge of api.edges) {
          if (edge.from === run.source && edge.type === "includes" && byId.get(edge.to)?.kind === "Chart") {
            bindings.push(["Chart",sourceLink(edge.to)]);
          }
        }
        bindings.push(["Sample PDF",artifactLink], ["Message draft",draft]);
        facts(details, bindings);
        details.append(el("p","The PDF is a bundled sample. The draft is local; recording this review sends no email.", "wc-meta"));
      }
      body.append(details);
      const controls = el("div", undefined, "wc-actions");
      const setStatus = value => { run.status = value; save(); api.refresh(); api.announce(value); render(); };
      if (run.status === "Awaiting review") {
        controls.append(action("Mark reviewed", () => setStatus("Reviewed")), action("Pause review", () => setStatus("Paused")));
      } else if (run.status === "Paused") {
        controls.append(action("Resume review", () => setStatus("Awaiting review")));
      }
      if (isProof && run.status !== "Reviewed") {
        controls.append(action("Change context", () => {
          page.editingContext = !page.editingContext;
          render();
        }));
        if (page.editingContext) {
          const section = group(body, "Context for this review");
          const proposed = new Set(run.context);
          const choices = [...new Set([...state.desk, ...run.context, "horizon-feedback", "horizon-chart"])]
            .filter(id => byId.has(id) && !run.targets.includes(id));
          for (const id of choices) section.append(check(title(id), proposed.has(id), included => {
            if (included) proposed.add(id); else proposed.delete(id);
          }));
          section.append(action("Apply context", () => {
            run.context = [...proposed]; page.editingContext = false; save(); render();
          }), action("Cancel", () => { page.editingContext = false; render(); }));
        }
      }
      if (isProof) controls.append(action("Reuse workflow", () => show({type:"proof", source:null, context:[], instruction:""})));
      controls.append(action("All activity", () => start("activity")));
      body.append(controls);
    }
    for (const key of ["desk","targets","context","runs"]) if (!Array.isArray(state[key])) state[key] = [];
    return {open, activity:() => start("activity"), desk:() => start("desk"), close};
  }

  return {create};
})();

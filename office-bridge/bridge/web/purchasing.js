"use strict";
// Keep the current comparison local. Only an explicit save writes a snapshot.
const Purchasing = (() => {
  const roles = { orders: "Purchase orders", receipts: "Goods receipts", invoices: "Invoices" };
  const labels = {
    po: "Order ID",
    line: "Line ID",
    qty: "Quantity",
    price: "Unit price",
    ref: "Document ID",
  };
  const columnsFor = {
    orders: ["po", "line", "qty", "price"],
    receipts: ["po", "line", "qty", "ref"],
    invoices: ["po", "line", "qty", "price", "ref"],
  };
  const names = { all: "Run lines", exception: "Exceptions", pending: "Pending", match: "Matched" };
  const states = { exception: "Exception", pending: "Pending", match: "Matched" };
  const changes = { all: "All", changed: "Changed", new: "New", removed: "Removed", unchanged: "Unchanged" };
  const rules = {
    po: /^(po|order|purchaseorder)(no|num|number|id)?$/,
    line: /^(line(item)?|sku|item|product|orderline|poline)(no|num|number|id|code)?$/,
    qty: /qty|quantity|units|^(ordered|billed|received|invoiced)$/,
    price: /^(unit(cost|price|rate)|price(perunit)?|rate|cost)$/,
    ref: /^(receipt|grn|shipment|document|invoice|inv|bill|ref|reference|delivery)(no|number|id|num)?$/,
  };
  const reset = () => ({ status: "all", change: "all", q: "", offset: 0, against: 0 });
  let applied,
    sid,
    history = [],
    current = 0,
    result,
    filters = reset(),
    imported = [],
    revision = 0;
  const display = (value) => (value == null ? "—" : esc(value));
  const action = (name, img, label, style = "") => btn("po:" + name, img, label, style);
  const buttons = (content) => `<div class="po-actions">${content}</div>`;
  const status = (r) => `<span class="po-tag po-${r.status}">${states[r.status]}</span>`;
  const runName = (run) => `#${run.id} · ${run.name}`;
  const tag = (key) => `<span class="po-delta po-${key}">${changes[key]}</span>`;
  const pick = (key, value) => (filters[key] === value ? "true" : "false");
  const loadData = async (preferred) => {
    const ticket = sequence;
    const list = await here("runs");
    if (ticket !== sequence) return;
    history = list.runs;
    if (sid !== space.id || !history.some((r) => r.id === current)) {
      sid = space.id;
      current = history[0]?.id;
      filters = reset();
      imported = [];
    }
    if (!history.some((r) => r.id === filters.against)) {
      filters.against = 0;
      filters.change = "all";
    }
    if (preferred.length) imported = preferred;
    if (!current) return startScreen();
    return refresh();
  };
  const canMap = () =>
    tables().filter((t) => t.headers.length >= 4).length >= 3 && tables().some((t) => t.headers.length >= 5);
  function startScreen() {
    const demo = space.sample;
    $("#content").innerHTML =
      heading(
        "Three-way match",
        "Check orders, deliveries and invoices together.",
        btn("import", "up", "Import files"),
      ) +
      `<section class="panel po-welcome">
      <div class="po-story"><div class="po-eyebrow">${icon("box")} Worked example</div>
      <h2>Both deliveries arrived.<br>Why is the bill higher?</h2>
      <p>A price change on 100 units adds $50. Follow the delivery receipts, check the invoice and share the lines that need attention.</p>
      ${buttons((demo ? action("demo", "chart", "Load demo", "primary") : "") + action("setup", "plus", "New run", demo ? "" : "primary"))}
      </div>
      <div class="po-example">
      <div class="row"><strong>PO-2401 · PAPER-A4</strong><span class="spacer"></span>${status({ status: "exception" })}</div>
      ${[
        ["box", "Ordered", "100 × $12.00"],
        ["check", "Received", "40 + 60 units"],
        ["report", "Billed", "100 × $12.50"],
      ]
        .map(([i, t, v]) => `<div class="row">${icon(i)}${t}<strong class="spacer">${v}</strong></div>`)
        .join("")}
      <div class="row">Variance<strong class="spacer">+$50.00</strong></div>
      </div>
    </section>
    <section class="panel po-basics"><h2>Start with your files</h2>
    <p>Import three CSV files or three worksheets in an Excel workbook. Use the same order and line IDs, currency and units throughout. Every receipt and invoice needs a document ID.</p>
    ${buttons(action("samples", "down", "Download sample CSVs") + btn("import", "up", "Import files") + (canMap() ? action("setup", "arrow", "Map columns", "primary") : ""))}</section>`;
  }
  function suggestion(role, field, headers) {
    const matches = headers
      .map((h, i) => ({ key: h.toLowerCase().replace(/[^a-z0-9]/g, ""), i }))
      .filter((x) => rules[field].test(x.key));
    const priorities = {
      line: /^(poline|orderline|line)(id|no|number)?$/,
      po: /^(po|purchaseorder)(id|no|number)?$/,
      price: /^unitprice$/,
      qty: { orders: /order/, receipts: /receiv/, invoices: /bill|invoic/ }[role],
      ref: role === "receipts" ? /receipt|grn/ : /inv|bill/,
    };
    const specific = matches.filter((x) => priorities[field].test(x.key));
    const choices = specific.length ? specific : matches;
    return choices.length === 1 ? choices[0].i : -1;
  }
  function suggestSheet(choices, role, used) {
    const eligible = choices.filter(
      (x) => !used.has(ref(x)) && (!imported.length || imported.includes(x.id)),
    );
    for (const key of ["name", "title"]) {
      const hits = eligible.filter((x) => x[key].toLowerCase().includes(role.slice(0, -1)));
      if (hits.length) return hits.length === 1 ? hits[0] : null;
    }
  }
  function fieldSelectors(role, t, prior) {
    if (!t) return "";
    return columnsFor[role]
      .map((field) => {
        const previous = prior?.headers[prior.fields[field]];
        const index =
          previous !== undefined
            ? t.headers[prior.fields[field]] === previous &&
              t.id === prior.id &&
              t.sheet === prior.sheet_index
              ? prior.fields[field]
              : t.headers.filter((h) => h === previous).length === 1
                ? t.headers.indexOf(previous)
                : -1
            : suggestion(role, field, t.headers);
        const title = field === "ref" ? (role === "receipts" ? "Receipt ID" : "Invoice ID") : labels[field];
        return `<label>${title}<select required name="${role}-${field}">${opt("", "Choose…", index < 0 ? "" : null)}${t.headers.map((h, i) => opt(i, `${i + 1} · ${h}`, index)).join("")}</select></label>`;
      })
      .join("");
  }
  function setup(base) {
    if (!canMap())
      return popup(
        "Import your source tables",
        `<p>Choose three populated worksheets or CSV files. Orders and receipts each need at least four columns. Invoices need five.</p>${buttons(action("samples", "down", "Sample CSVs") + btn("import", "up", "Import files", "primary"))}`,
      );
    const available = tables()
      .filter((t) => t.headers.length >= 4)
      .sort((a, b) => Number(imported.includes(b.id)) - Number(imported.includes(a.id)));
    const used = new Set();
    const selectors = Object.entries(roles)
      .map(([role, label]) => {
        const prior = base?.sources[role];
        const choices = available.filter((t) => t.headers.length >= columnsFor[role].length);
        const t = prior
          ? choices.find((x) => x.id === prior.id && x.sheet === prior.sheet_index)
          : suggestSheet(choices, role, used);
        if (t) used.add(ref(t));
        return `<div class="po-mapping"><label>${label}
      <select required name="${role}" data-source="${role}">${opt("", prior ? "Select replacement for " + prior.title : "Choose a source…", t ? null : "")}${choices.map((x) => opt(ref(x), `${x.title} · ${x.name} (${x.count})`, t && ref(t))).join("")}</select></label>
      <div class="po-fields" id="po-${role}">${fieldSelectors(role, t, prior)}</div></div>`;
      })
      .join("");
    popup(
      base ? "Run again" : "New three-way match",
      `<form id="po-config">
      <div class="po-settings">
      <label>Run name<input name="name" required maxlength="100" value="${esc(base ? ("Review · " + base.name).slice(0, 100) : "Purchasing review")}"></label>
      <label>Currency<input name="currency" required pattern="[a-zA-Z]{3}" maxlength="3" value="${esc(base?.currency ?? "USD")}"></label>
      <label>Unit price tolerance<input name="tolerance" required inputmode="decimal" value="${esc(base?.tolerance ?? "0")}"></label></div>
      ${selectors}
      <p>Verify the suggested columns. Use one currency and consistent units. Tolerance is an absolute difference per unit. Saving keeps the mapped values, file metadata and all column headers, even if you delete a source.</p>
      <div class="actions">${btn("close", "", "Cancel")}<button class="primary">${icon("save", 16)}Save run</button></div></form>`,
      true,
    );
    const form = $("#po-config");
    form.onchange = (e) => {
      const role = e.target.dataset.source;
      if (role)
        $("#po-" + role).innerHTML = fieldSelectors(
          role,
          available.find((t) => ref(t) === e.target.value),
          base?.sources[role],
        );
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const submit = form.querySelector(".primary");
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const values = Object.fromEntries(new FormData(form));
        const config = {
          name: values.name,
          currency: values.currency.toUpperCase(),
          tolerance: values.tolerance.trim(),
        };
        for (const role of Object.keys(roles)) {
          const { id, sheet } = available.find((t) => ref(t) === values[role]);
          config[role] = { id, sheet };
          for (const field of columnsFor[role]) config[role][field] = Number(values[role + "-" + field]);
        }
        await create("runs", config, base?.id);
      } catch (e) {
        fail(e);
      } finally {
        submit.disabled = false;
      }
    };
  }
  async function create(path, config, baseline) {
    const ticket = sequence;
    const run = await post(path, config);
    if (ticket !== sequence) return;
    current = run.id;
    filters = reset();
    if (baseline && run.currency === result.currency) filters.against = baseline;
    imported = [];
    modal.close();
    await load("purchasing");
  }
  async function refresh() {
    const ticket = sequence,
      request = ++revision;
    const params = new URLSearchParams({ status: filters.status, offset: filters.offset, q: filters.q });
    if (filters.against) {
      params.set("against", filters.against);
      params.set("change", filters.change);
    }
    const panel = $(".po-review");
    if (panel) panel.inert = true;
    let data;
    try {
      data = await here(`runs/${current}?${params}`);
    } catch (error) {
      if (ticket !== sequence || request !== revision) return;
      if (panel && result && history.some((r) => r.id === result.id)) {
        current = result.id;
        filters = { ...applied };
        draw();
      } else
        $("#content").innerHTML = empty(
          "Run unavailable",
          "Refresh the workspace and try again.",
          btn("refresh", "refresh", "Refresh"),
        );
      throw error;
    }
    if (ticket !== sequence || request !== revision) return;
    applied = { ...filters };
    result = data;
    draw();
  }

  function draw() {
    const r = result,
      f = filters;
    const baseline = history.find((x) => x.id === f.against);
    const compare = history.filter((x) => x.id !== r.id && x.currency === r.currency);
    const counts = { all: r.total, ...r.counts };
    const tiles = Object.entries(names)
      .map(
        ([
          k,
          label,
        ]) => `<button type="button" class="panel po-stat po-${k}" data-act="po:status:${k}" aria-pressed="${pick("status", k)}">
      <span><i></i>${label}</span><b>${counts[k]}</b></button>`,
      )
      .join("");
    const options = (runs, id) => runs.map((x) => opt(x.id, runName(x), id)).join("");
    const rows = r.rows
      .map(
        (x, i) => `<button class="po-grid po-record" data-act="po:trace:${i}">
      <span class="po-key"><strong>${esc(x.po) || "Missing PO"}</strong><small>${esc(x.line) || "Missing line"}</small></span>
      <span class="po-state">${status(x)}${x.change ? tag(x.change) : ""}</span>
      ${["ordered", "received", "billed", "variance"].map((k) => `<span class="po-number" data-title="${k}">${display(x[k])}</span>`).join("")}
      <span class="po-reason">${esc(x.reasons[0] || "Within tolerance")}${x.reasons.length > 1 ? ` <b>+${x.reasons.length - 1}</b>` : ""}</span>${icon("arrow", 15)}
      </button>`,
      )
      .join("");
    const criteria = (x) =>
      JSON.stringify([
        x.algorithm,
        x.tolerance,
        ...Object.keys(roles).map((k) =>
          Object.entries(x.sources[k].fields)
            .sort()
            .map(([key, i]) => [key, x.sources[k].headers[i]]),
        ),
      ]);
    const delta = !r.diff
      ? ""
      : `<div class="po-changes">
        ${Object.entries(changes)
          .map(
            ([k, label]) =>
              `<button data-act="po:change:${k}" aria-pressed="${pick("change", k)}">${label} ${k === "all" ? "" : r.diff[k]}</button>`,
          )
          .join("")}
        <small>Includes ${r.diff.removed} removed · comparison values</small>
        ${criteria(r) !== criteria(baseline) ? `<p>Settings or column labels differ. The comparison uses the saved results from each run. Comparison tolerance was ${esc(baseline.tolerance)} ${r.currency}.</p>` : ""}
        </div>`;
    $("#content").innerHTML =
      heading(
        "Three-way match",
        "Review orders, deliveries and bills before payment.",
        buttons(btn("import", "up", "Import files") + action("setup", "plus", "New run", "primary")),
      ) +
      `<div class="po-review">
      <section class="panel po-controls">
        <div class="po-run"><label>Saved run<select id="po-history">${options(history, r.id)}</select></label>
        <label>Compare with<select id="po-baseline">${opt("", compare.length ? "No comparison" : "No other run in " + r.currency, f.against ? "-" : "")}${options(compare, f.against)}</select></label>
        ${buttons(action("repeat", "refresh", "Run again") + action("package", "down", "Export", "solid"))}</div>
        <div class="po-meta">${icon("lock", 14)}${shortDate(r.created)} · ${r.currency} · Tolerance ${esc(r.tolerance)} per unit
        ${action("inputs", "", "View sources", "inline")}<span class="spacer"></span>${action("publish", "memory", "Share handoff", "inline")}</div>
      </section>
      <div class="po-stats" aria-label="Current run totals. Filter by status.">${tiles}</div>
      <section class="panel po-results">
        <div class="po-bar"><h2>Line review</h2>
        <span aria-live="polite">${r.filtered} results</span><span class="spacer"></span>
        ${f.status !== "all" || f.change !== "all" || f.q ? action("clear", "close", "Clear filters", "inline") : ""}
        <form id="po-search"><input type="search" maxlength="200" aria-label="Find in run" value="${esc(f.q)}" placeholder="Order, item or reference"><button aria-label="Search lines">${icon("search", 16)}</button></form></div>
        ${delta}
        <div class="po-grid po-head"><span>Order / Line</span><span>Status</span><span>Ordered</span><span>Received</span><span>Billed</span><span>Variance</span><span>Review note</span></div>
        ${rows || `<div class="po-noresult"><p>No lines match these filters.</p>${action("clear", "refresh", "Clear filters")}</div>`}
        <div class="po-bar"><span>${r.filtered ? `${r.offset + 1}–${r.offset + r.rows.length} of ${r.filtered}` : "0 lines"}</span><span class="spacer"></span>
        ${r.offset ? action("prev", "", "Previous") : ""}${r.offset + r.limit < r.filtered ? action("next", "", "Next") : ""}</div>
      </section>
      <div class="po-foot">Variance = invoiced amount − received quantity × ordered unit price. A dash indicates an unavailable value.
      ${action("delete", "trash", "Delete run", "inline")}</div></div>`;
    $("#po-history").onchange = (e) => {
      current = Number(e.target.value);
      filters = reset();
      refresh().catch(fail);
    };
    $("#po-baseline").onchange = (e) => {
      filters.against = Number(e.target.value);
      filters.change = "all";
      filters.offset = 0;
      refresh().catch(fail);
    };
    $("#po-search").onsubmit = (e) => {
      e.preventDefault();
      filters.q = $("#po-search input").value.trim();
      filters.offset = 0;
      refresh().catch(fail);
    };
  }
  function trace(x) {
    const previous = history.find((r) => r.id === result.diff?.against);
    function evidence(r, run, which) {
      const values = {
        Ordered: r.ordered,
        Received: r.received,
        Billed: r.billed,
        "Order price": r.unit_price,
        "Invoice total": r.amount,
        Variance: r.variance,
      };
      return `<section class="po-trace">
        <div class="row">${status(r)}<strong>${which} · ${esc(run.name)}</strong></div>
        <ul>${r.reasons.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
        <div class="po-figures">${Object.entries(values)
          .map(([k, v]) => `<div>${k}<strong>${display(v)}</strong></div>`)
          .join("")}</div>
        <p>${run.currency} · Unit tolerance ${esc(run.tolerance)} · ${esc(run.algorithm)}</p>
        ${Object.entries(roles)
          .map(([key, label]) => {
            const src = run.sources[key],
              records = r.evidence[key];
            return `<div class="po-origin"><strong>${label}</strong> · ${esc(src.title)} / ${esc(src.sheet)}
          ${records.length ? records.map((item) => `<div class="po-raw"><b>Row ${item.row}</b><span>${esc(item.ref)}</span><span>Qty ${esc(item.qty) || "—"}</span><span>${key !== "receipts" ? "Unit " + (esc(item.price) || "—") : ""}</span></div>`).join("") : "<p>No source rows</p>"}</div>`;
          })
          .join("")}</section>`;
    }
    popup(
      `${x.po || "Missing PO"} · ${x.line || "Missing line"}`,
      (x.change === "removed"
        ? "<p>Removed from the selected run. Only comparison values are shown.</p>"
        : evidence(x, result, "Selected run")) +
        (x.previous ? evidence(x.previous, previous, "Comparison run") : ""),
      true,
    );
  }
  function inputs() {
    popup(
      "Saved sources",
      `<p>Captured when this run was saved. The source files can be removed independently.</p>` +
        Object.entries(roles)
          .map(([key, label]) => {
            const s = result.sources[key];
            return `<div class="po-origin"><strong>${label}</strong> · #${s.id} · ${esc(s.title)} / ${esc(s.sheet)} ${find(s.id) ? "" : "(source removed)"}
        <p>${columnsFor[key].map((field) => `${labels[field]} → ${esc(s.headers[s.fields[field]])}`).join(" · ")}</p>
        <small>Fingerprint · ${esc(s.digest)}</small></div>`;
          })
          .join(""),
      true,
    );
  }
  async function download(kind, id) {
    const samples = kind === "samples";
    let path = samples ? "runs/samples" : `runs/${id}/${kind}`;
    let name = samples ? "purchasing-samples.zip" : `three-way-${id}.${kind === "bundle" ? "zip" : "xlsx"}`;
    if (kind === "changes") {
      const { against, q, change, status } = applied;
      path += "?" + new URLSearchParams({ against, q, change, status });
      name = `comparison-${id}-vs-${against}.csv`;
    }
    const panel = modal.querySelector(".po-export");
    if (panel) {
      panel.inert = true;
      $("#po-progress").textContent = "Preparing download… Large workbooks can take a moment.";
    }
    try {
      saveFile(await here(path, { blob: true }), name);
      if (panel?.isConnected) $("#po-progress").textContent = "Download ready.";
    } finally {
      if (panel) panel.inert = false;
    }
  }
  async function act(name, arg) {
    if (
      ["share", "workbook", "bundle", "changes", "remove"].includes(name) &&
      (Number(arg) !== result?.id || sid !== space.id)
    )
      throw Error("Reopen this action from the selected run.");
    switch (name) {
      case "demo":
        return create("runs/demo", {});
      case "setup":
        return setup();
      case "repeat":
        return setup(result);
      case "trace":
        return trace(result.rows[Number(arg)]);
      case "inputs":
        return inputs();
      case "delete":
        return popup(
          "Delete this run?",
          `<p>Delete ${esc(runName(result))} in ${esc(space.name)} and its saved source rows. You cannot undo this. Imported files, shared handoffs and previous downloads remain.</p><div class="actions">${btn("close", "", "Cancel")}${action("remove:" + result.id, "trash", "Delete run", "danger")}</div>`,
        );
      case "remove": {
        const ticket = sequence;
        await here(`runs/${arg}`, { method: "DELETE" });
        if (ticket !== sequence) return;
        modal.close();
        return load("purchasing");
      }
      case "package":
        return popup(
          "Export evidence",
          `<p><strong>${esc(runName(result))} · ${esc(space.name)}</strong> includes all ${result.total} lines, mapped values and source references. The ZIP includes all input headers and fingerprints. The workbook and ZIP ignore filters and exclude comparison rows. Keep these files private.</p>
      <div class="po-export">${action("workbook:" + result.id, "table", "Excel workbook")}<p>Five sheets with summaries, exceptions and original source rows.</p>
      ${action("bundle:" + result.id, "down", "Evidence ZIP", "primary")}<p>Includes the same workbook, run JSON and checksums to verify file integrity.</p>
      ${result.diff ? action("changes:" + result.id, "down", "Comparison CSV") + `<p>All ${result.filtered} results after filters, across all pages. Includes values from comparison run #${result.diff.against} and the selected run.</p>` : ""}</div><div id='po-progress' role='status'></div>`,
        );
      case "samples":
      case "changes":
      case "workbook":
      case "bundle":
        return download(name, arg);
      case "publish":
        return popup(
          "Share a handoff?",
          `<p>Sharing <strong>${esc(runName(result))}</strong> in <strong>${esc(space.name)}</strong> copies all ${result.counts.exception} exceptions and ${result.counts.pending} pending lines regardless of filters. It includes currency, tolerance, IDs, quantities, reasons, file names, references and row numbers, even from removed sources. Workspace agents can read the copy even after you delete this run. Delete the shared report separately.</p><div class="actions">${btn("close", "", "Cancel")}${action("share:" + result.id, "memory", "Share report", "primary")}</div>`,
        );
      case "share": {
        const ticket = sequence;
        const res = await post(`runs/${arg}/publish`, {});
        if (ticket !== sequence) return;
        modal.close();
        await load("purchasing");
        toast(res.existing ? "Already shared" : "Handoff saved to shared memory");
        return;
      }
      case "next":
      case "prev":
        filters.offset = Math.max(0, result.offset + (name === "next" ? result.limit : -result.limit));
        break;
      case "clear":
        filters = { ...reset(), against: filters.against };
        break;
      case "change":
      case "status":
        filters[name] = arg;
        filters.offset = 0;
        break;
      default:
        return;
    }
    await refresh();
    if (name === "next" || name === "prev") $(".po-results")?.scrollIntoView();
  }
  return { load: loadData, act };
})();

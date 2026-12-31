"use strict";
const $ = (s) => document.querySelector(s);
const icons = {
  reconcile: "M3 7h18m-4-4 4 4-4 4M21 17H3m4-4-4 4 4 4",
  folder: "M3 6a2 2 0 0 1 2-2h5l2.5 3H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18",
  memory: "M14 3H5v18h14v-9M9 9h2m-2 4h4m-4 4h6m2-14 1.4 3.6L22 8l-3.6 1.4L17 13l-1.4-3.6L12 8l3.6-1.4z",
  plug: "m14 5 3 3 3-3m-8 2 5 5m-9 0 4 4m-9 5 4-4m-1-4 5 5m-4-6-2 2a3 3 0 0 0 5 5l2-2m0-10 2-2a3.5 3.5 0 0 1 5 5l-2 2",
  link: "M9 15l6-6m-4-3 1.5-1.5a5 5 0 0 1 7 7L18 13m-5 5-1.5 1.5a5 5 0 0 1-7-7L6 11",
  search: "M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 6 5 5",
  plus: "M5 12h14M12 5v14",
  up: "M12 16V3m-5 5 5-5 5 5M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5",
  down: "M12 3v12m-5-5 5 5 5-5M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5",
  save: "M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z",
  arrow: "m9 6 6 6-6 6",
  expand: "m6 9 6 6 6-6",
  switch: "m8 9 4-4 4 4m-8 6 4 4 4-4",
  table: "M3 4h18v16H3zM3 9h18M3 14.5h18M9 9v11",
  note: "M5 3h14v12l-6 6H5zM13 21v-6h6M9 8h6m-6 4h3",
  file: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h6",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2",
  check: "m4 12 5 5 11-11",
  close: "m6 6 12 12M6 18 18 6",
  refresh: "M4 10a8 8 0 0 1 14-4l2 2m0-5v5h-5M20 14a8 8 0 0 1-14 4l-2-2m0 5v-5h5",
  copy: "M9 9h12v12H9zM15 6V3H3v12h3",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
  chart: "M4 4v16h17M8 15v-4m5 4V6m5 9V9",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.5",
  box: "M4 7l8-4 8 4v10l-8 4-8-4ZM4 7l8 4 8-4m-8 4v10",
  filter: "M3 7h10m4 0h4M3 17h4m4 0h10M13 5h4v4h-4zM7 15h4v4H7z",
  report: "M4 3h16v18H4zM8 8h8M8 16v-3m4 3v-6m4 6v-4",
};
const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
  );
const btn = (action, img, label, style = "") =>
  `<button type="button" class="${style}" data-act="${action}">${img ? icon(img, 16) : ""}${label}</button>`;
const ib = (action, img, label) =>
  `<button type="button" class="ghost icon" data-act="${action}" title="${label}" aria-label="${label}">${icon(img)}</button>`;
const opt = (key, text, selected) =>
  `<option value="${esc(key)}" ${key === selected ? "selected" : ""}>${esc(text)}</option>`;
const modal = $("#modal");
let token = location.hash.slice(1) || sessionStorage.bridge || "";
if (location.hash) history.replaceState(null, "", "/");
let spaces = [],
  space,
  items = [],
  supported = [],
  page = "compare",
  columns,
  rows = [],
  filter = "review",
  start = 0;
let sequence = 0,
  timer;
const perPage = 25;
const views = {
  compare: ["reconcile", "Reconcile"],
  purchasing: ["box", "Three-way match"],
  files: ["folder", "File library"],
  notes: ["memory", "Shared memory"],
  agents: ["link", "Connect agents"],
};
const statuses = {
  match: "Matched",
  mismatch: "Mismatch",
  duplicate: "Duplicate",
  left_only: "Missing in B",
  right_only: "Missing in A",
  invalid: "Check data",
};
const documents = () => items.filter((i) => !["report", "note"].includes(i.kind));
const find = (id) => items.find((i) => i.id === Number(id));
const tables = () =>
  items
    .flatMap((i) => i.sheets.map((s, j) => ({ ...s, title: i.title, id: i.id, sheet: j })))
    .filter((t) => t.headers.length >= 2 && t.count);
const ref = (t) => t.id + "-" + t.sheet;
const shortDate = (d) =>
  new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric" });
const formatType = (i) =>
  i.kind === "note" ? "Note" : i.kind === "report" ? "Report" : i.kind.toUpperCase();
function toast(text, error = false) {
  clearTimeout(timer);
  const el = $("#toast");
  el.textContent = text;
  el.className = error ? "error" : "";
  el.hidden = false;
  timer = setTimeout(() => (el.hidden = true), error ? 7000 : 3100);
}
function fail(e) {
  const err = modal.open && $("#err");
  if (err) err.textContent = e.message;
  else toast(e.message, true);
}
function lock(message = "") {
  sessionStorage.removeItem("bridge");
  token = "";
  modal.close();
  ++sequence;
  $("#lock").hidden = false;
  $("#workspace").hidden = true;
  $("#content").replaceChildren();
  $("#login-error").textContent = message;
  $("#unlock").reset();
}
async function api(path, { method = "GET", data, file, blob = false } = {}) {
  const headers = { Authorization: "Bearer " + token };
  if (data) headers["Content-Type"] = "application/json";
  const res = await fetch("/api/" + path, {
    method,
    headers,
    body: file ?? (data ? JSON.stringify(data) : undefined),
  });
  if (res.status === 401) lock("Check the private link and try again.");
  if (!res.ok) throw Error((await res.json().catch(() => ({}))).error || "Server request failed.");
  return blob ? res.blob() : res.json();
}
const here = (path, opts) => api(`spaces/${space.id}/${path}`, opts);
const post = (path, data) => here(path, { method: "POST", data });
function popup(title, body, wide = false) {
  modal.className = wide ? "wide" : "";
  modal.innerHTML = `<div class="modal-head"><h2 id="modal-title">${esc(title)}</h2>${ib("close", "close", "Close")}</div>${body}<div id="err" role="alert"></div>`;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function heading(title, desc, action = "") {
  return `<div class="heading"><div><h1>${title}</h1><p>${desc}</p></div>${action}</div>`;
}
function empty(title, desc, action = "", img = "folder") {
  return `<div class="panel empty"><div class="tile">${icon(img, 25)}</div><h2>${title}</h2><p>${desc}</p>${action}</div>`;
}
function frame() {
  $("#switcher").innerHTML =
    `<button class="switcher" data-act="workspaces"><span class="avatar">${esc(space.name[0].toUpperCase())}</span><span class="stretch">${esc(space.name)}</span>${icon("switch", 17)}</button>`;
  $("#nav").innerHTML = Object.entries(views)
    .map(
      ([id, [img, name]]) =>
        `<button class="nav-item ${id === page ? "current" : ""}" data-act="view:${id}">${icon(img, 19)}${name}</button>`,
    )
    .join("");
  $("#tools").innerHTML =
    `<a class="nav-item" aria-label="Market ranking" href="/opportunity" target="_blank" rel="noopener">${icon("chart")}Market ranking</a>
    <div class="local"><i></i>Local server${ib("lock", "lock", "Lock this tab")}</div>`;
  $("#top").innerHTML =
    `<div class="crumb">${icon("box", 17)}<span>${esc(space.name)}</span>${space.sample ? '<b class="sample">Demo</b>' : ""}</div>
    <div class="spacer"></div><button class="search" data-act="search" aria-label="Search workspace">${icon("search", 17)}<span>Search workspace</span><kbd>Ctrl K</kbd></button>${ib("refresh", "refresh", "Refresh workspace")}`;
}
async function login(preferred) {
  if (!token) {
    lock();
    return;
  }
  const state = await api("state");
  if (!state.owner) {
    lock("Use the owner link from ./office login.");
    return;
  }
  spaces = state.spaces;
  supported = state.supported;
  sessionStorage.bridge = token;
  space = spaces.find((s) => s.id === Number(preferred || localStorage.lastSpace)) || spaces[0];
  localStorage.lastSpace = space.id;
  columns = null;
  $("#lock").hidden = true;
  $("#workspace").hidden = false;
  await load("compare");
}
async function load(view = page, preferred = []) {
  const ticket = ++sequence;
  const res = await here("items");
  if (ticket !== sequence) return;
  items = res.items;
  page = view;
  frame();
  if (preferred.length && page !== "purchasing") {
    const ordered = Array.from(new Set(preferred));
    const all = tables();
    const first = ordered.map((id) => all.find((t) => t.id === id)).filter(Boolean);
    const [a, b] = [...new Set([...first, ...all])];
    if (a && b) columns = { left: defaults(a), right: defaults(b), mode: "money" };
    filter = "review";
  }
  if (page === "purchasing") return Purchasing.load(preferred);
  if (page === "compare") return reconcile();
  if (page === "agents") return agents();
  library();
}
function workspaces() {
  popup(
    "Workspaces",
    `<div class="list">${spaces.map((s) => `<button class="entry" data-act="space:${s.id}"><span class="avatar">${esc(s.name[0])}</span><span class="stretch">${esc(s.name)} ${s.sample ? " · Demo" : ""}</span>${s.id === space.id ? icon("check") : ""}</button>`).join("")}</div>
  <form id="create"><label>New workspace<input name="name" maxlength="60" required placeholder="e.g. Client projects"></label><button class="primary">Create</button></form>`,
  );
}

const importButton = () => btn("import", "up", "Import files", "primary");
function importFiles() {
  popup(
    "Import files",
    `<p>Files are indexed in <strong>${esc(space.name)}</strong>. Agents connected to this workspace can read extracted text and preview matches across current tables.</p>
    ${space.sample ? `<div class="tip">Using real data? ${btn("space:" + spaces.find((s) => !s.sample).id, "", "Switch to My workspace", "inline")} first.</div>` : ""}
    <label class="drop">${icon("up", 24)}<strong>Choose files or drop them here</strong><small>Up to 12 MiB per file</small>
      <input id="picker" type="file" multiple accept="${supported.join(",")}"></label>
    <p>Compare CSV, TSV or XLSX. You can also search PDF, DOCX, PPTX, Markdown, TXT and JSON.</p>
    <div id="progress" aria-live="polite"></div><div class="actions">${btn("done", "", "Done")}</div>`,
  );
  const drop = $(".drop");
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("over");
  };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    upload(e.dataTransfer.files).catch(fail);
  };
  $("#picker").onchange = (e) => upload(e.target.files).catch(fail);
}
async function upload(selected) {
  const input = $("#picker"),
    progress = $("#progress");
  if (input.disabled) return;
  input.disabled = true;
  const done = modal.querySelector('[data-act="done"]');
  done.disabled = true;
  const target = space.id;
  const imported = [];
  for (const file of Array.from(selected)) {
    const message = document.createElement("p");
    progress.append(message);
    const write = (result) => (message.textContent = file.name + " · " + result);
    write("Reading…");
    try {
      if (file.size > 12582912) throw Error("Over 12 MiB");
      const res = await api(`spaces/${target}/files?name=${encodeURIComponent(file.name)}`, {
        method: "POST",
        file,
      });
      write(
        (res.existing ? "Already imported" : "Imported") +
          (res.item.warning ? " · Search only. " + res.item.warning : ""),
      );
      if (res.item.sheets.length) imported.push(res.item.id);
    } catch (e) {
      write(e.message);
      message.className = "error-text";
    }
  }
  input.value = "";
  input.disabled = false;
  done.disabled = false;
  if (space.id === target && token) {
    if (imported.length && page !== "purchasing") columns = null;
    await load(page, imported);
  }
}
function defaults(t) {
  const guess = (re) => t.headers.findIndex((h) => re.test(h));
  let key = guess(/\bid\b|number|invoice|reference|code|sku|_id/i);
  if (key < 0) key = 0;
  let value = guess(/amount|total|price|balance|cost|quantity|value/i);
  if (value < 0 || key === value) value = key ? 0 : 1;
  return { id: t.id, sheet: t.sheet, key, value };
}
const states = { open: "Open", follow_up: "Follow up", checked: "Checked" };

async function showMappings(selected) {
  const ticket = sequence;
  const { mappings } = await here("mappings");
  if (ticket !== sequence) return;
  const active = selected ?? mappings[0]?.id;
  const existing = mappings.length
    ? `<section class="preset">
         <label>Saved in ${esc(space.name)}
           <select id="mapping-select">${mappings.map((m) => opt(m.id, m.name, active)).join("")}</select>
         </label>
         <div id="mapping-preview"></div>
         <label class="verification"><input type="checkbox" id="mapping-confirm">
           I verified the file order and units, including currency where applicable.</label>
         <div class="actions">
           ${btn("remove-mapping", "trash", "Remove")}
           ${btn("apply-mapping", "check", "Apply mapping", "primary")}
         </div>
       </section>`
    : `<p>Reuse the same columns when next month’s exports arrive. Only the four selected header names and comparison mode are saved.</p>`;
  popup(
    "Column mappings",
    `${existing}
    <label>Save current settings as
      <input id="mapping-name" maxlength="60" placeholder="e.g. Monthly invoices">
    </label>
    <div class="actions">${btn("save-mapping", "save", "Save mapping")}</div>`,
  );
  if (!mappings.length) return;
  const preview = () => {
    const profile = mappings.find((m) => m.id === Number($("#mapping-select").value));
    const side = (key, label) => {
      const input = columns[key];
      const item = find(input.id);
      const sheet = item.sheets[input.sheet];
      return `<div><strong>${label} · ${esc(item.title)} · ${esc(sheet.name)}</strong>
        <small>${esc(profile[key][0])} → ${esc(profile[key][1])}</small></div>`;
    };
    $("#mapping-preview").innerHTML = `${side("left", "A")}${side("right", "B")}
      <small>${profile.mode === "money" ? "Amount · B − A" : "Text · case sensitive"} · Exact headers required</small>`;
    $("#mapping-confirm").checked = false;
    $("#err").textContent = "";
  };
  $("#mapping-select").onchange = preview;
  preview();
}
function mapping(key, all) {
  const a = columns[key],
    t = all.find((v) => ref(v) === ref(a));
  const name = key === "left" ? "A" : "B";
  const select = (field, label, options) =>
    `<label>${label}<select aria-label="${name} ${label}" data-side="${key}" data-field="${field}">${options}</select></label>`;
  const label = (t) =>
    t.title +
    (find(t.id).kind === "xlsx" ? " / " + t.name : "") +
    (items.some((i) => i.id !== t.id && i.title === t.title) ? " #" + t.id : "");
  return `<div class="source ${key}">
   <div class="row"><span class="tile">${icon("table", 21)}</span>
    <div class="stretch"><div class="source-name"><span>${esc(label(t))}</span>${icon("expand", 15)}
      <select aria-label="Source ${name}" data-side="${key}" data-field="source">${all.map((v) => opt(ref(v), label(v), ref(a))).join("")}</select></div>
    <small>Source ${name} <em>·</em> ${t.count.toLocaleString()} rows</small></div></div>
   <div class="pair">${select("key", "Match by", t.headers.map((h, j) => opt(j, h, a.key)).join(""))}
   ${select("value", "Compare", t.headers.map((h, j) => opt(j, h, a.value)).join(""))}</div></div>`;
}
async function reconcile() {
  const all = tables();
  let html = heading(
    "Reconcile files",
    "Match two exports and check the records that differ.",
    importButton(),
  );
  if (all.length < 2) {
    const count = all.length;
    $("#content").innerHTML =
      html +
      empty(
        count ? "Add a second table" : "Start with two tables",
        "Choose CSV, TSV or Excel exports with a header row, a shared ID and a value to compare. Each table needs at least two columns and one record.",
        btn("import", "plus", count ? "Add table" : "Choose files", "primary"),
        "reconcile",
      );
    return;
  }
  if (!columns || ["left", "right"].some((side) => !all.some((t) => ref(t) === ref(columns[side])))) {
    const candidates = all.filter((t) => find(t.id).author !== "Purchasing demo");
    const [a, b] = candidates.length >= 2 ? candidates : all;
    columns = { left: defaults(a), right: defaults(b), mode: "money" };
    filter = "review";
  }
  $("#content").innerHTML =
    html +
    `<section class="panel setup">
    <div class="mapping">${mapping("left", all)}
      <button class="swap" title="Swap sources" aria-label="Swap sources" data-act="swap">${icon("reconcile", 17)}</button>
      ${mapping("right", all)}</div>
    <div class="setup-footer"><div class="row"><span>Compare as</span>
      <div class="toggle">${["money", "text"].map((m) => btn("mode:" + m, "", m === "money" ? "Amount" : "Text", columns.mode === m ? "active" : "")).join("")}</div>
      ${ib("info", "info", "How comparisons work")}
      ${btn("mappings", "filter", "Mappings", "preset-button")}</div>
      <div class="row" id="auto" aria-live="polite">Comparing…</div>
    </div>
  </section><section id="result"></section>`;
  const ticket = ++sequence;
  try {
    const res = await post("compare", columns);
    if (sequence !== ticket) return;
    rows = res.rows;
    start = 0;
    $("#auto").innerHTML = `${icon("check", 16)} Compared ${rows.length.toLocaleString()} groups`;
    results();
  } catch (e) {
    if (sequence !== ticket) return;
    $("#auto").textContent = "Check selections";
    $("#result").innerHTML = `<div class="tip">${esc(e.message)}</div>`;
  }
}
function value(v) {
  if (!v.length) return '<span class="muted">—</span>';
  if (v.length > 1) return `${v.length} entries`;
  return esc(v[0].value || "Blank");
}
function badge(r) {
  return `<span class="badge ${r.status}"><i></i>${statuses[r.status]}</span>`;
}
function results() {
  const issues = rows.filter((r) => r.status !== "match");
  const count = (state) => issues.filter((r) => r.review_state === state).length;
  const progress = issues.length
    ? `<div id="review-progress" aria-live="polite">
         <span>${count("open")} open</span><span>${count("follow_up")} follow up</span>
         <span>${count("checked")} checked</span>
         <small>Review decisions stay with this pair of files and settings.</small>
       </div>`
    : "";
  const selection =
    filter === "review" ? issues : filter === "all" ? rows : rows.filter((r) => r.status === "match");
  const tabs = [
    ["review", "Flagged", issues.length],
    ["match", "Matched", rows.length - issues.length],
    ["all", "All", rows.length],
  ];
  const nav = `<div class="results-head"><div class="tabs">${tabs.map(([id, title, count]) => btn("tab:" + id, "", title + " <b>" + count + "</b>", id === filter ? "active" : "")).join("")}</div>
    <div class="row">${btn("export", "down", "Export CSV")}${btn("save", "save", "Save handoff", "solid")}</div></div>`;
  const delta = columns.mode === "money";
  const body = selection
    .slice(start, start + perPage)
    .map(
      (r) => `<tr data-act="detail:${rows.indexOf(r)}">
      <td><button class="key">${esc(r.key || "No ID")}</button></td><td>${value(r.left)}</td><td>${value(r.right)}</td>
      ${delta ? `<td class="${r.status === "mismatch" ? "changed" : "muted"}">${r.delta && r.status === "mismatch" ? (r.delta.startsWith("-") ? "" : "+") + esc(r.delta) : "—"}</td>` : ""}
      <td>${badge(r)}${r.review_state && r.review_state !== "open" ? `<small class="review-label">${states[r.review_state]}</small>` : ""}</td><td>${icon("arrow", 16)}</td></tr>`,
    )
    .join("");
  const table = `<div class="panel scroll"><table><thead><tr><th>Record ID</th><th>Source A</th><th>Source B</th>${delta ? "<th>Difference</th>" : ""}<th>Status</th><th></th></tr></thead>
    <tbody>${body}</tbody></table></div>`;
  const footer = `<div class="pager"><span>${selection.length > perPage ? `${start + 1}–${Math.min(start + perPage, selection.length)} of ` : ""}${selection.length} records</span>
    ${start ? btn("prev", "", "Previous") : ""}${start + perPage < selection.length ? btn("next", "", "Next") : ""}
    <span class="spacer"></span>${delta ? "Difference = B − A" : ""}</div>`;
  $("#result").innerHTML =
    nav +
    progress +
    (body
      ? table + footer
      : empty(
          filter === "review" ? "No exceptions to review" : "No matching records",
          filter === "review"
            ? "All selected values match."
            : "Try another filter or check the selected columns.",
          "",
          "check",
        ));
}
function detail(r) {
  const section = (
    key,
    label,
  ) => `<div class="block"><strong>${label} · ${esc(find(columns[key].id).title)}</strong>
    ${r[key].map((e) => `<div class="pair"><span>Row ${e.row}</span><b>${esc(e.value || "Blank")}</b></div>`).join("") || "<p>Missing</p>"}
    ${btn("open:" + columns[key].id, "file", "View source", "inline")}</div>`;
  const editor = r.review_state
    ? `<div class="review-editor" data-index="${rows.indexOf(r)}">
         <label>Review status<select id="review-state">${Object.entries(states)
           .map(([v, label]) => opt(v, label, r.review_state))
           .join("")}</select></label>
         <label>Reviewer comment<textarea rows="2" id="review-comment" maxlength="500" placeholder="Record what you checked or who to contact">${esc(r.review_comment)}</textarea></label>
         <small>Checked records a review only. It never approves payment. Saved decisions appear in CSV exports and new handoffs.</small>
       </div>`
    : "";
  popup(
    r.key || "No ID",
    `${badge(r)}<p>${esc(r.reason)}</p>${section("left", "A")}${section("right", "B")}
    ${editor}
    <div class="actions">${btn("annotate:" + rows.indexOf(r), "note", "Add review note")}
      ${editor ? btn("apply-review", "check", "Save decision", "primary") : ""}</div>`,
  );
}
function tile(i) {
  return `<span class="tile ${i.kind}">${icon(i.sheets.length ? "table" : i.kind === "note" ? "note" : i.kind === "report" ? "report" : "file", 20)}</span>`;
}
function library() {
  const notes = page === "notes";
  const data = notes ? items.filter((i) => ["note", "report"].includes(i.kind)) : documents();
  const action = notes ? btn("note", "plus", "New note", "primary") : importButton();
  const header = notes
    ? heading("Shared memory", "Notes and saved comparisons available to connected agents.", action)
    : heading("File library", "Search extracted text, check row references and manage sources.", action);
  const list = data
    .map(
      (i) => `<button class="entry" data-act="open:${i.id}">${tile(i)}
    <span class="stretch"><strong>${esc(i.title)}</strong><small>${formatType(i)} ${i.warning ? " · Search only" : ""} · ${esc(i.author)} · ${i.total} sections</small></span><small>${shortDate(i.created)}</small>${icon("arrow", 16)}</button>`,
    )
    .join("");
  $("#content").innerHTML =
    header +
    (list
      ? `<section class="panel list">${list}</section>`
      : empty(
          notes ? "Share the next step" : "No files yet",
          notes
            ? "Save a handoff after comparing files or add a note."
            : "Import files to make them available for search and comparison.",
          action,
          notes ? "memory" : "folder",
        ));
}
async function openItem(id, offset = 0) {
  const data = await here(`items/${id}?offset=${offset}`);
  const i = data.item;
  popup(
    i.title,
    `<p>${formatType(i)} · ${esc(i.author)} · ${shortDate(i.created)} · Source #${i.id}</p>
    ${i.warning ? `<div class="tip">${esc(i.warning)}</div>` : ""}
    <div class="passages">${data.chunks.map((c) => `<article><small>${esc(c.locator)}</small><div>${esc(c.text)}</div></article>`).join("")}</div>
    <div class="actions">${ib("remove:" + id, "trash", "Remove item")}${btn("markdown:" + id, "down", "Markdown")}
    <span class="spacer"></span>${offset ? btn("open:" + id + ":" + Math.max(0, offset - 20), "", "Previous") : ""}
    ${offset + 20 < data.total ? btn("open:" + id + ":" + (offset + 20), "", "Next") : ""}</div>`,
    true,
  );
}
function saveFile(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function markdown(id) {
  const blob = await here(`items/${id}/markdown`, { blob: true });
  saveFile(blob, "handoff-" + id + ".md");
}
function addNote(r) {
  const context = r
    ? ["left", "right"]
        .map(
          (k) =>
            find(columns[k].id).title +
            " · " +
            (r[k].map((v) => "row " + v.row + " = " + v.value).join(", ") || "missing"),
        )
        .join("\n") +
      "\n" +
      r.reason +
      "\n\n"
    : "";
  popup(
    "New shared note",
    `<form id="note">
    <label>Title<input required name="title" maxlength="160" value="${r ? esc("Review " + r.key) : ""}" placeholder="What should the next person know?"></label>
    <label>Note<textarea required maxlength="20000" name="text" rows="7" placeholder="Decision, next step or context…">${esc(context)}</textarea></label>
    <div class="actions"><button class="primary">Save note</button></div></form>`,
  );
}
function search() {
  popup(
    "Search workspace",
    `<input id="query" type="search" maxlength="256" placeholder="Search files, notes and reports" aria-label="Search workspace">
    <div id="hits"><p>Try a name, reference number or a few keywords.</p></div>`,
    true,
  );
  const input = $("#query"),
    hits = $("#hits");
  let timeout;
  input.focus();
  input.oninput = () => {
    clearTimeout(timeout);
    const q = input.value.trim();
    hits.replaceChildren();
    if (!q) return;
    timeout = setTimeout(async () => {
      try {
        const res = await here("search?q=" + encodeURIComponent(q));
        if (input.value.trim() !== q) return;
        hits.innerHTML =
          res.hits
            .map(
              (h) => `<button class="hit" data-act="open:${h.id}:${h.position}">
          <strong>${esc(h.title)} · ${esc(h.locator)}</strong><span>${esc(h.text)}</span></button>`,
            )
            .join("") || "<p>No matches. Try fewer words.</p>";
      } catch (e) {
        hits.textContent = e.message;
      }
    }, 150);
  };
}
async function agents() {
  const ticket = sequence;
  const { connections } = await here("connections");
  if (ticket !== sequence || page !== "agents") return;
  const grants = connections
    .map((c) => {
      const role = c.role === "read" ? "Read only" : "Read and add notes";
      const title = c.name ?? "Shared access (legacy)";
      const date = c.created ? " · Issued " + shortDate(c.created) : "";
      return `<div class="grant-row">
      <div class="grant-title"><strong>${esc(title)}</strong><small>${role}${date}</small></div>
      <div class="row">${btn("show-config:" + c.id, "copy", "Show config")}${btn("revoke:" + c.id, "", "Revoke")}</div>
    </div>`;
    })
    .join("");
  $("#content").innerHTML =
    heading("Connect agents", "Share this workspace with an assistant that supports local MCP servers.") +
    `
    <section class="panel pad"><h2>${esc(space.name)}</h2>
    <p>Choose a separate name for each trusted client. It can search files, compare tables, preview three-way matches and read handoffs. Saved runs are private to the owner. Its provider may receive the content it reads.</p>
    <div class="grant-form">
      <label>Connection name<input id="agent-name" placeholder="e.g. Invoice reviewer" maxlength="48" required></label>
      <label>Agent permissions<select id="role">${opt("read", "Read only", "read")}${opt("notes", "Read and add notes")}</select></label>
      ${btn("grant", "link", "Create connection", "primary")}
    </div></section>
    <section class="panel pad"><h2>Active connections (${connections.length})</h2>
    <div id="connections">${grants || "<p>No agents have access yet.</p>"}</div>
    </section>
    <section class="pad"><h2>How to connect</h2>
    <p>1. Create a connection and choose Show config. The private token stays in a file on this server.</p>
    <p>2. Merge the entry into your local MCP client configuration on this host. Restart the client with Office Bridge running.</p>
    <p>3. Ask your assistant to find a reference, cite the file and row, and list questions for the reviewer.</p>
    <p>Each grant controls API access. Software running as your Unix user can independently read your files. Revoking a connection leaves earlier copies and downloads intact.</p>
    </section>`;
}
async function act(action) {
  const [name, arg, extra] = action.split(":");
  switch (name) {
    case "po":
      return Purchasing.act(arg, extra);
    case "lock":
      lock();
      location.reload();
      break;
    case "close":
    case "done":
      modal.close();
      break;
    case "workspaces":
      workspaces();
      break;
    case "space":
      modal.close();
      await login(arg);
      break;
    case "view":
      await load(arg);
      break;
    case "refresh":
      await load();
      toast("Workspace refreshed");
      break;
    case "import":
      importFiles();
      break;
    case "mappings":
      await showMappings();
      break;
    case "save-mapping": {
      const saved = await post("mappings", { ...columns, name: $("#mapping-name").value });
      await showMappings(saved.id);
      break;
    }
    case "remove-mapping": {
      const id = Number($("#mapping-select").value);
      popup(
        "Remove mapping?",
        `<p>Remove this preset from the workspace? Existing decisions and reports stay intact.</p>
        <div class="actions">${btn("mappings", "", "Cancel")}${btn("drop-mapping:" + id, "trash", "Remove", "danger")}</div>`,
      );
      break;
    }
    case "drop-mapping":
      await here("mappings", { method: "DELETE", data: { id: Number(arg) } });
      await showMappings();
      break;
    case "apply-mapping": {
      if (!$("#mapping-confirm").checked) throw Error("Check the direction and units before applying.");
      const ticket = sequence;
      const mapped = await post("resolve-mapping", { ...columns, id: Number($("#mapping-select").value) });
      if (ticket !== sequence || !$("#mapping-confirm")) break;
      columns = mapped;
      modal.close();
      filter = "review";
      await reconcile();
      toast("Mapping applied");
      break;
    }
    case "apply-review": {
      const editor = $(".review-editor");
      const row = rows[editor.dataset.index];
      const saved = await post("decisions", {
        ...columns,
        anchor: row.anchor,
        state: $("#review-state").value,
        comment: $("#review-comment").value,
      });
      if (editor !== $(".review-editor")) break;
      Object.assign(row, saved);
      modal.close();
      results();
      toast("Review decision saved");
      break;
    }
    case "swap":
      [columns.left, columns.right] = [columns.right, columns.left];
      await reconcile();
      break;
    case "mode":
      columns.mode = arg;
      await reconcile();
      break;
    case "info":
      popup(
        "How comparisons work",
        `<p>We group by the first selected column on each side. IDs are case-sensitive, with outside spaces trimmed. Repeated IDs need review.</p><p>Amounts compare exactly. Use a decimal point and optional comma thousands separators, without currency symbols. Use one currency for both sources. Text comparison trims outside spaces and respects case.</p><p>Formulas are never calculated. Use a values-only export if needed. A match covers only the two selected fields.</p>`,
      );
      break;
    case "tab":
      filter = arg;
      start = 0;
      results();
      break;
    case "next":
    case "prev":
      start += name === "next" ? perPage : -perPage;
      results();
      $("#result").scrollIntoView();
      break;
    case "detail":
      detail(rows[arg]);
      break;
    case "save": {
      const result = await post("report", columns);
      await load("notes");
      await openItem(result.item.id);
      break;
    }
    case "export": {
      const count = rows.filter((r) => r.status !== "match").length;
      popup(
        "Export comparison",
        `<p>CSV includes record IDs, source rows, values, differences, reasons, review decisions and comments. Duplicate groups expand to separate rows.</p>
        <div class="actions">${btn("csv:all", "down", "All (" + rows.length + ")")}${btn("csv:issues", "down", "Flagged (" + count + ")", "primary")}</div>`,
      );
      break;
    }
    case "csv": {
      const blob = await here("csv", {
        method: "POST",
        data: { ...columns, review: arg === "issues" },
        blob: true,
      });
      saveFile(blob, "comparison-" + arg + ".csv");
      modal.close();
      break;
    }
    case "note":
      addNote();
      break;
    case "annotate":
      addNote(rows[arg]);
      break;
    case "search":
      search();
      break;
    case "open":
      await openItem(+arg, Number(extra || 0));
      break;
    case "markdown":
      await markdown(+arg);
      break;
    case "remove": {
      const entry = find(arg) || (await here("items/" + arg + "?limit=1")).item;
      popup(
        "Remove this item?",
        `<p>Remove <strong>${esc(entry.title)}</strong> and its search entries from this workspace. Saved runs, notes, reports and downloads keep their own copies.</p>
       <div class="actions">${btn("close", "", "Cancel")}${btn("delete:" + arg, "trash", "Remove", "danger")}</div>`,
      );
      break;
    }
    case "delete":
      await here("items/" + arg, { method: "DELETE" });
      modal.close();
      await load();
      toast("Item removed");
      break;
    case "grant": {
      const input = $("#agent-name");
      if (!input.reportValidity()) break;
      const ticket = sequence;
      await post("connections", { role: $("#role").value, name: input.value });
      if (sequence !== ticket) break;
      await agents();
      toast("Connection created");
      break;
    }
    case "show-config": {
      const ticket = sequence;
      const config = await here("connections/" + arg);
      if (ticket !== sequence) break;
      popup(
        "MCP configuration",
        `<p>Merge this entry into the selected local client. The path points to its private grant file.</p>
         <pre id="snippet">${esc(JSON.stringify(config, null, 2))}</pre>
         <div class="actions">${btn("copy", "copy", "Copy JSON", "primary")}</div>`,
        true,
      );
      break;
    }
    case "copy":
      await navigator.clipboard.writeText($("#snippet").textContent);
      modal.close();
      toast("Configuration copied");
      break;
    case "revoke": {
      const title = $(`[data-act="revoke:${arg}"]`).closest(".grant-row").querySelector("strong").textContent;
      popup(
        "Revoke access?",
        `<p>Clients using <strong>${esc(title)}</strong> will lose access to ${esc(space.name)}. Other connections will keep working. Previously downloaded data remains with the client.</p>
         <div class="actions">${btn("close", "", "Cancel")}${btn("confirm", "", "Revoke", "danger")}</div>`,
      );
      modal.dataset.grantId = arg;
      break;
    }
    case "confirm": {
      const result = await here("connections", { method: "DELETE", data: { id: +modal.dataset.grantId } });
      modal.close();
      await agents();
      toast(result.warning || "Connection revoked");
      break;
    }
  }
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (el) act(el.dataset.act).catch(fail);
});
document.addEventListener("keydown", (e) => {
  if (token && !modal.open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search();
  }
});
document.addEventListener("change", (e) => {
  const { side, field } = e.target.dataset;
  if (!side) return;
  if (field === "source") columns[side] = defaults(tables().find((t) => ref(t) === e.target.value));
  else columns[side][field] = Number(e.target.value);
  filter = "review";
  reconcile().catch(fail);
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target,
    obj = Object.fromEntries(new FormData(form));
  try {
    if (form.id === "unlock") {
      token = obj.token.trim().split("#").pop();
      await login();
    }
    if (form.id === "create") {
      const s = await api("spaces", { method: "POST", data: obj });
      modal.close();
      await login(s.id);
    }
    if (form.id === "note") {
      await post("notes", { ...obj, author: "You" });
      modal.close();
      await load("notes");
      toast("Shared note saved");
    }
  } catch (e) {
    fail(e);
  }
});
window.addEventListener("DOMContentLoaded", () => login().catch((e) => lock(e.message)));

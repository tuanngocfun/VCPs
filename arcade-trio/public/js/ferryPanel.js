import { IDS, JOURNEY_KEY, journey, PACES, rules, STAGES, TOTAL } from "./voyage.js";

const homecoming = "The last ferry noses up to the pier. Your father jumps ashore with two paper cups. “Told you I’d be back before the tea went cold.”";
const intro = "Your father’s ferry vanished in a storm. Restore the harbour across seven cabinets to guide him home.";
const firstOpen = log => STAGES.find(stage => !(stage.key in log.state.marks));
const RADIO = {
  tetris: "I stamped the crates this morning. Then I saw the date on your side of the dock.",
  "alien-shooter": "The stars are a day ahead of us. I can hear tomorrow’s weather on the radio.",
  chess: "Remember the game we never finished? I kept the last move in my coat pocket.",
  tidewall: "Three letters came through the mist. All in your handwriting, at three different ages.",
  "glide-hockey": "I fed my last coin to the generator. The machine gave me the very same coin back.",
  signwright: "Captain just came aboard twice. I hope you’ve bought enough fish.",
  "quarter-turn": "The lamps line up at midnight. If you keep them lit, I can cross before tomorrow starts again."
};

function harbour(count) {
  return `<svg aria-hidden="true" viewBox="0 0 420 150" class="ferry-art">
    <defs>
      <pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#131448"/></pattern>
      <linearGradient id="beam"><stop stop-color="#f7ff97" stop-opacity="0"/><stop offset="1" stop-color="#f7ff97"/></linearGradient>
    </defs>
    <circle cx="275" cy="84" r="66" fill="#ff775e"/><circle cx="275" cy="84" r="66" fill="url(#dots)"/>
    <path fill="#152675" d="M0 111L125 90 147 94 197 72 244 88 270 81 323 103 420 80V150H0Z"/>
    <path fill="#081444" d="M0 115L151 101 222 112 264 107 312 90 354 93 420 71V150H0Z"/>
    <path stroke="#6edafb" stroke-width="3" d="M18 130h54m18 0h62m-22-12h105m-13 11h60m-84 12h35m21 0h83m29-6h55m-91-16h40"/>
    <path fill="#fff1cc" d="M317 94l6-51h13l6 51zM320 41v-5h19v5z"/>
    <path fill="#f54d43" d="M318 80l2-15 18-9 2 15zM317 36l12-11 13 11z"/>
    <path fill="#081444" d="M325 94V82h8v12zm-8-52h24v4h-24z"/>
    <path fill="url(#beam)" d="M329 37L64 0H0V64L329 41z"/>
    <path fill="#eaff80" d="M324 36h10v6h-10zM162 48l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM201 10l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>
    <g transform="translate(${42 + count * 11} 96)">
      <path fill="#ff795d" d="M2 14h66L56 27H10Z"/>
      <path fill="#fff1cc" d="M9 14V3h28v-9h14v9h6v11Z"/>
      <path stroke="#0d1c45" stroke-width="4" stroke-dasharray="5 3" d="M13 9h40M41-1h8"/>
      <path fill="#d7fc64" d="M15 3v-8h7v8Z"/>
    </g>
  </svg>`;
}

export function createFerry({ games, play, pause, sound, exit, onProgress }) {
  const log = journey();
  const dialog = document.createElement("dialog");
  dialog.className = "ferry";
  dialog.setAttribute("aria-labelledby", "ferry-title");
  const content = document.createElement("div");
  const announcement = document.createElement("div");
  announcement.className = "sr-only";
  announcement.setAttribute("role", "status");
  dialog.append(content, announcement);
  dialog.addEventListener("focusin", event => {
    if (event.target.matches("button")) event.target.scrollIntoView({ block: "nearest" });
  });
  document.body.append(dialog);
  let selected;
  let active;
  let result;

  function stamps(id) {
    return STAGES.filter(s => s.id === id).map(s => log.state.marks[s.key] ?? "-").join("");
  }

  function broadcast(id) {
    if (stamps(id).includes("-")) return "";
    return `<aside class="ferry-radio"><small>Recovered transmission · ${games.find(g => g.id === id).title}</small>
      <p>“${RADIO[id]}”</p></aside>`;
  }

  function heading() {
    return `<header>${harbour(log.count)}
      <div><small>STORY  /  ${log.count} OF ${TOTAL} STAMPS</small>
      <h2 id="ferry-title">The Last Ferry</h2></div>
      <button data-dismiss aria-label="${result ? "Back to arcade" : "Close story"}">×</button></header>`;
  }

  function map(focus = "[data-dismiss]") {
    const { id, index, title, story, goal, hint, key } = selected;
    const { pace, marks } = log.state;
    const routeButtons = games.filter(game => IDS.includes(game.id)).map(game => {
      const count = STAGES.filter(s => s.id === game.id && s.key in marks).length;
      return `<button data-route="${game.id}" aria-pressed="${id === game.id}">${game.title}<span>${count}/3</span></button>`;
    }).join("");
    const stops = STAGES.filter(s => s.id === id).map(s =>
      `<button data-stop="${s.index}" aria-pressed="${s.index === index}">${s.key in marks ? "✓ " : ""}Stage ${s.index + 1}</button>`).join("");
    content.innerHTML = heading() + `
      <p class="ferry-intro">${log.count === TOTAL ? homecoming : intro}</p>
      <div class="ferry-body">
        <nav aria-label="Story cabinets">${routeButtons}</nav>
        <section>
          <div class="ferry-options">${stops}</div>
          <h3>${title}${key in marks ? `<small>✓ ${PACES[marks[key]]}</small>` : ""}</h3>
          <p>${story}</p>
          ${key in marks ? `<p class="ferry-memory">${selected.ending}</p>` : ""}
          <strong id="ferry-goal">${goal}</strong>
          <div class="ferry-options" role="group" aria-label="Difficulty">${PACES.map((label, i) =>
            `<button data-pace="${i}" aria-pressed="${pace === i}">${label}</button>`).join("")}</div>
          <p id="ferry-rule" class="ferry-rule">${rules(selected, pace)}${pace === 0 ? ". " + hint : ""}</p>
          <div class="ferry-actions">
            <button data-depart aria-describedby="ferry-goal ferry-rule">${key in marks ? "Replay" : "Start"} stage ▶</button>
            ${active ? '<button data-free="' + id + '">Free play</button>' : ""}
          </div>
        </section>
      </div>${broadcast(id)}`;
    dialog.setAttribute("aria-describedby", "ferry-goal ferry-rule");
    if (focus === "[data-dismiss]") dialog.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    const target = typeof focus === "number" ? dialog.querySelectorAll("button")[focus] : dialog.querySelector(focus);
    target.focus();
    announcement.textContent = `${title}. ${goal}. ${PACES[pace]}. ${dialog.querySelector(".ferry-rule").textContent}`;
  }

  function showResult(won, reason) {
    if (won) log.stamp(active.stage.key, active.pace);
    pause();
    sound.play(won ? "win" : "gameover");
    renderResult(won, reason);
  }

  function renderResult(won, reason) {
    const { stage, pace } = active;
    const complete = log.count === TOTAL;
    content.innerHTML = heading() + `<section data-result="${won ? "won" : "lost"}">
      <small>${stage.title} · ${PACES[pace]}</small>
      <h3 id="ferry-outcome">${won ? complete ? "Home at last" : "Passage earned" : "Another crossing?"}</h3>
      <p id="ferry-detail">${won ? stage.ending : reason}</p>
      ${won ? broadcast(stage.id) : ""}
      ${won && complete ? `<p>${homecoming}</p>` : ""}
      <div class="ferry-actions">
        ${won && !complete ? "<button data-next>Next stage ▶</button>" : ""}
        ${won && complete ? "<button data-dismiss>Return to arcade</button>" : ""}
        <button data-retry>${won ? "Replay" : "Retry"}</button><button data-map>Stage map</button>
        <button data-free="${stage.id}">Free play</button>
        ${won && complete ? "" : "<button data-dismiss>Arcade</button>"}
      </div></section>`;
    announcement.textContent = "";
    dialog.setAttribute("aria-describedby", "ferry-outcome ferry-detail");
    if (!dialog.open) dialog.showModal();
    dialog.querySelector(".ferry-actions button").focus();
  }

  function dismiss() {
    if (result) exit();
    else dialog.close();
  }
  window.addEventListener("storage", event => {
    if (!event.key?.startsWith(JOURNEY_KEY) || !log.refresh()) return;
    onProgress();
    if (!dialog.open) return;
    if (dialog.querySelector("[data-result]")) {
      renderResult(result.won, result.reason);
    } else {
      const focused = [...dialog.querySelectorAll("button")].indexOf(document.activeElement);
      map(focused < 0 ? undefined : focused);
    }
  });
  dialog.addEventListener("cancel", event => { event.preventDefault(); dismiss(); });
  window.addEventListener("keydown", event => {
    if (!dialog.open) return;
    // Holding fire as the carrier falls must not activate the next button.
    if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  dialog.addEventListener("click", event => {
    const btn = event.target.closest("button");
    if (!btn) return;
    const d = btn.dataset;
    sound.play("click");
    if ("dismiss" in d) return dismiss();
    if ("free" in d) return play(d.free);
    if ("retry" in d) return play(active.stage.id, active);
    if ("depart" in d) return play(selected.id, { stage: selected, pace: log.state.pace });
    if ("next" in d) {
      log.refresh();
      const i = STAGES.indexOf(active.stage);
      selected = STAGES.slice(i + 1).find(s => !(s.key in log.state.marks)) ?? firstOpen(log) ?? active.stage;
    }
    if ("route" in d) selected = log.next(d.route);
    if ("stop" in d) selected = STAGES.find(s => s.id === selected.id && s.index === Number(d.stop));
    if ("pace" in d) log.choose(Number(d.pace));
    map(d.route ? '[data-route="' + d.route + '"]' : d.stop ? '[data-stop="' + d.stop + '"]' :
      d.pace ? '[data-pace="' + d.pace + '"]' : undefined);
  });

  return {
    stamps,
    isOpen: () => dialog.open,
    close() {
      dialog.close();
      active = result = null;
    },
    open(id) {
      pause();
      log.refresh();
      selected = active?.stage ?? (IDS.includes(id) ? log.next(id) : firstOpen(log) ?? STAGES[0]);
      map();
    },
    start(run, host) {
      active = run;
      const { stage, pace } = run;
      host.setAttribute("role", "group");
      host.setAttribute("aria-labelledby", "mission-title");
      host.setAttribute("aria-describedby", "mission-goal mission-progress");
      host.innerHTML = `<b id="mission-title">${stage.title} · ${PACES[pace]}</b>
        <span id="mission-goal">${stage.goal}</span> <strong id="mission-progress" class="ferry-progress"></strong>
        <span class="sr-only" role="status"></span>`;
      const counter = host.querySelector("strong");
      const status = host.querySelector("[role=status]");
      return {
        ...stage, pace,
        progress(text, milestone = text) {
          if (counter.textContent !== text) counter.textContent = text;
          if (status.textContent !== milestone) status.textContent = milestone;
        },
        finish(won, reason) {
          if (result || active !== run) return;
          result = { won, reason };
          const pending = result;
          queueMicrotask(() => { if (result === pending) showResult(won, reason); });
        }
      };
    }
  };
}

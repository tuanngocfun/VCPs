import { formatStatsBadge } from "./hub.js";
import { TOKENS } from "./tokens.js";
import { hasSystemModifier, releasePointerFocus } from "./input.js";
import { approach, nearby, stepWalker, stopWalker, walkTo } from "./roomMotion.js";
import { camera } from "./roomCamera.js";
import { drawRoom } from "./roomArt.js";
import { drawPilot } from "./roomPilot.js";
import { createRush, startRush, stopRush, stepRush } from "./sparkRush.js";

const GRID = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M2 2h7v7H2zm9 0h7v7h-7zM2 11h7v7H2zm9 0h7v7h-7z"/></svg>';
const BOLT = '<svg viewBox="0 0 20 24" fill="currentColor" aria-hidden="true"><path d="M9 1h10l-7 9h6L4 24l4-11H1z"/></svg>';
const MOUSE = '<svg viewBox="0 0 20 24" stroke="currentColor" stroke-width="2" fill="none" aria-hidden="true"><rect x="3" y="1" width="14" height="22" rx="7"/><path d="M10 5v5"/></svg>';

export function renderRoom({ games, tokens, muteButton, settingsButton }) {
  return `
    <main class="arcade-room" data-room data-screen="hub" aria-labelledby="room-name">
      <h1 id="room-name" class="sr-only">After Hours Arcade</h1>
      <header class="room-tools">
        <div>
          <button type="button" class="bar-btn" data-action="games" aria-label="Games menu">${GRID}<span>Games</span></button>
          <button type="button" class="bar-btn" data-action="tokens" aria-label="View tokens, ${tokens.count()} of ${TOKENS.length} earned">
            <i class="room-token" aria-hidden="true">★</i>${tokens.count()} / ${TOKENS.length}
          </button>
        </div>
        <div>${muteButton}${settingsButton}</div>
      </header>
      <canvas class="room-scenery" aria-hidden="true"></canvas>
      ${games.map(game => `
        <button type="button" class="room-machine" data-cabinet="${game.id}" aria-label="Walk to ${game.title}">
          <span class="room-hit" aria-hidden="true"></span>
          <canvas width="320" height="240" data-attract="${game.id}" aria-hidden="true"></canvas>
        </button>`).join("")}
      <div class="room-marker" hidden></div>
      <div class="room-player" aria-hidden="true">
        <canvas width="440" height="480"></canvas>
        <b>YOU</b>
      </div>
      <button type="button" class="room-spark" data-spark hidden aria-label="Run to spark">${BOLT}</button>
      <div class="room-footer">
        <div class="room-hints">
          <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move</span>
          <span><kbd>Shift</kbd> Run</span>
          <span>${MOUSE} Click to walk</span>
          <span><kbd>E</kbd> Play</span>
        </div>
        <div class="room-touch-hint">Tap a machine to walk over, then tap Play.</div>
        <div class="room-rush-info" hidden>
          <strong><span data-rush-clock>20</span>s</strong>
          <span>Catch the sparks!</span>
          <strong>${BOLT} <span data-rush-score>0</span></strong>
        </div>
        <div class="room-near" hidden>
          <div><strong data-near-title></strong><span data-near-stats></span></div>
          <button type="button" data-action="play-nearby"><kbd>E</kbd> Play <span aria-hidden="true">▶</span></button>
        </div>
        <button type="button" class="bar-btn rush-button" data-action="rush" aria-label="Spark Rush" aria-pressed="false">
          ${BOLT}<span>Spark Rush</span>
        </button>
      </div>
      <div class="room-result" role="status"></div>
      <div class="sr-only" data-announce aria-live="polite"></div>
    </main>`;
}

export function mountRoom(root, { games, walker, stats, sound, launch, still, isPaused }) {
  const find = (query) => root.querySelector(query);
  const room = find("[data-room]");
  const scene = find(".room-scenery");
  const pilot = find(".room-player");
  const sprite = pilot.querySelector("canvas");
  const playerLabel = pilot.querySelector("b");
  const playerCanvas = sprite.getContext("2d");
  const marker = find(".room-marker");
  const prompt = find(".room-near");
  const action = find("[data-action=play-nearby]");
  const status = find("[data-announce]");
  const rushButton = find("[data-action=rush]");
  const rushInfo = find(".room-rush-info");
  const rushClock = find("[data-rush-clock]");
  const rushScore = find("[data-rush-score]");
  const spark = find("[data-spark]");
  const result = find(".room-result");
  const catalog = new Map(games.map(game => [game.id, game]));
  const buttons = new Map([...room.querySelectorAll("[data-cabinet]")].map(btn => [btn.dataset.cabinet, btn]));
  const controller = new AbortController();
  const { signal } = controller;
  const keys = new Set();
  const pressed = new Set();
  const rush = createRush();
  let view, frame, last = 0, time = 0, selected, pointer, blurred = false;
  let lastDraw = 0, pickupTime = -Infinity;

  function resize() {
    if (signal.aborted) return;
    view = camera(room.clientWidth, room.clientHeight);
    const density = Math.min(2, window.devicePixelRatio || 1, 3072 / Math.max(view.width, view.height));
    scene.width = Math.round(view.width * density);
    scene.height = Math.round(view.height * density);
    scene.getContext("2d").setTransform(density, 0, 0, density, 0, 0);
    drawRoom(scene, view, catalog, buttons);
    paint();
    room.dataset.ready = "";
  }

  function select(id) {
    if (id === selected) return;
    if (selected) {
      const previous = buttons.get(selected);
      previous.classList.remove("in-range");
      previous.ariaLabel = "Walk to " + catalog.get(selected).title;
    }
    if (id) {
      const button = buttons.get(id);
      const game = catalog.get(id);
      button.classList.add("in-range");
      button.ariaLabel = "Play " + game.title;
      find("[data-near-title]").textContent = game.title;
      find("[data-near-stats]").innerHTML = formatStatsBadge(id, stats);
      action.ariaLabel = "Play " + game.title;
      status.textContent = game.title + ". Press E to play.";
      if (selected !== undefined) sound.play("hover");
    } else {
      status.textContent = "";
    }
    selected = id;
    room.dataset.near = id;
    prompt.hidden = !id;
  }

  function place(el, point) {
    el.style.left = point[0] + "px";
    el.style.top = point[1] + "px";
  }

  function paint() {
    const { project } = view;
    if (room.dataset.x !== walker.x.toFixed(4)) room.dataset.x = walker.x.toFixed(4);
    if (room.dataset.z !== walker.z.toFixed(4)) room.dataset.z = walker.z.toFixed(4);
    select(rush.active || walker.target ? "" : nearby(walker)?.id || "");
    const feet = project(walker.x, 0, walker.z);
    const size = feet[1] - project(walker.x, 1, walker.z)[1];
    place(pilot, feet);
    pilot.style.width = 2.2 * size + "px";
    playerLabel.hidden = !!selected || rush.active;
    drawPilot(playerCanvas, walker, still ? 0 : time, still ? Infinity : time - pickupTime);
    marker.hidden = !walker.target || rush.active;
    if (walker.target) place(marker, project(walker.target.x, 0, walker.target.z));
    spark.hidden = !rush.active;
    if (rush.active) {
      place(spark, project(rush.spark.x, 0, rush.spark.z));
      const seconds = String(Math.ceil(rush.remaining));
      if (rushClock.textContent !== seconds) rushClock.textContent = seconds;
      if (rushScore.textContent !== String(rush.score)) rushScore.textContent = rush.score;
    }
  }

  function refreshRush() {
    pickupTime = -Infinity;
    room.classList.toggle("is-rushing", rush.active);
    rushButton.setAttribute("aria-pressed", String(rush.active));
    rushButton.ariaLabel = rush.active ? "End rush" : "Spark Rush";
    rushButton.querySelector("span").textContent = rush.active ? "End rush" : "Spark Rush";
    rushButton.title = "Chase sparks for 20 seconds · Best " + rush.best;
    rushInfo.hidden = !rush.active;
  }

  function stop() {
    keys.clear();
    pressed.clear();
    pointer = null;
    last = 0;
    stopWalker(walker);
    if (view && !signal.aborted) paint();
  }

  function toggleRush() {
    stop();
    result.textContent = "";
    if (rush.active) stopRush(rush);
    else startRush(rush, walker);
    sound.play(rush.active ? "powerup" : "close");
    refreshRush();
    paint();
    wake();
  }

  function direction(a, b) {
    return Number(keys.has(a) || keys.has(b) || pressed.has(a) || pressed.has(b));
  }

  function tick(now) {
    frame = null;
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    if (!document.hidden && !blurred && !isPaused()) {
      time += dt;
      const wasWalking = walker.moving || walker.target;
      const x = direction("d","arrowright") - direction("a","arrowleft");
      const z = direction("s","arrowdown") - direction("w","arrowup");
      // A quick press and release can fall between two frames.
      const elapsed = pressed.size && !keys.size ? Math.max(dt, 1/30) : dt;
      stepWalker(walker, { x, z, run: keys.has("shift") || rush.active }, elapsed);
      if (elapsed > 0) pressed.clear();
      if (rush.active) {
        const score = rush.score;
        stepRush(rush, walker, dt);
        if (!rush.active) {
          refreshRush();
          stop();
          result.textContent = `Time!  ${rush.score} sparks  ·  Best ${rush.best}`;
          sound.play("win");
        } else if (score !== rush.score) {
          sound.play("glass");
          pickupTime = time;
          if (!still) rushScore.animate?.([{ transform: "scale(1.6)" }, { transform: "scale(1)" }], 210);
        }
      }
      if (walker.moving && result.textContent) result.textContent = "";
      if (wasWalking || walker.moving || rush.active) paint();
      else if (!still && now - lastDraw >= 50) {
        // Idle animation changes the robot alone. Keep the DOM and scenery still.
        drawPilot(playerCanvas, walker, time);
        lastDraw = now;
      }
    }
    if (!still || rush.active || keys.size || pressed.size || walker.target || walker.moving) wake();
    else last = 0;
  }

  function wake() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(tick);
  }

  function onKey(event) {
    if (hasSystemModifier(event) || isPaused()) return;
    const key = event.key.toLowerCase();
    if (event.repeat && key === "enter") {
      event.preventDefault();
      return;
    }
    if (["w","a","s","d","arrowleft","arrowright","arrowup","arrowdown","shift"].includes(key)) {
      if (key !== "shift") {
        event.preventDefault();
        if (!event.repeat) pressed.add(key);
      }
      keys.add(key);
      wake();
    } else if (key === "escape") {
      if (rush.active) toggleRush();
      else stop();
    } else if (!event.repeat && selected && (key === "e" || (key === "enter" && !event.target.closest?.("button")))) {
      event.preventDefault();
      launch(selected);
    }
  }

  function aim(event) {
    const { x, z } = view.ground(event.clientX, event.clientY);
    walkTo(walker, x, z);
    select("");
    wake();
  }

  scene.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    scene.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    aim(event);
  });
  scene.addEventListener("pointermove", event => {
    if (pointer === event.pointerId) aim(event);
  });
  scene.addEventListener("lostpointercapture", () => { pointer = null; });
  scene.addEventListener("pointercancel", stop);

  for (const [id, button] of buttons) {
    button.addEventListener("click", event => {
      releasePointerFocus(event);
      if (selected === id) launch(id);
      else {
        approach(walker, id);
        select("");
        sound.play("click");
        wake();
      }
    });
  }
  action.addEventListener("click", () => { if (selected) launch(selected); });
  rushButton.addEventListener("click", event => {
    releasePointerFocus(event);
    toggleRush();
  });
  spark.addEventListener("click", () => {
    if (rush.active) walkTo(walker, rush.spark.x, rush.spark.z);
    wake();
  });
  window.addEventListener("keydown", onKey, { signal });
  window.addEventListener("keyup", event => { keys.delete(event.key.toLowerCase()); }, { signal });
  window.addEventListener("blur", () => {
    blurred = true;
    stop();
  }, { signal });
  window.addEventListener("focus", () => {
    blurred = false;
    last = 0;
  }, { signal });
  document.addEventListener("visibilitychange", stop, { signal });

  const observer = new ResizeObserver(resize);
  observer.observe(room);
  refreshRush();
  resize();
  document.fonts.load("28px Bungee").then(resize);
  if (!still) wake();

  return {
    stop,
    redraw: resize,
    setStill(value) {
      still = value;
      paint();
      wake();
    },
    unmount() {
      controller.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      stop();
    }
  };
}

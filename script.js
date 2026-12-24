/* A Winter Night — vanilla JS story logic. The 3D world lives in world.js (Three.js).
   Sections: config · utilities · audio · story (scene logic) · input */
(() => {
"use strict";

/* ===== config ===== */
const SIGNATURE = "";               // optional: your name, shown under "With warmest wishes,"
const PACE = .65;                   // raise (e.g. 1) for a slower story

/* ===== utilities ===== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ===== audio: autoplay; if the browser blocks it, start on the first touch, click or key ===== */
const Sound = (() => {
  const music = $("#music"), sfx = { open: $("#sfx-open"), sparkle: $("#sfx-sparkle") };
  const gestures = ["pointerdown", "pointerup", "touchend", "click", "keydown"];
  let level = .75, fade = 0, started = false, unlocked = false;
  const play = el => el.play().catch(() => {});
  function fadeMusic(to, ms) {
    clearInterval(fade);
    const from = music.volume, t0 = performance.now();
    fade = setInterval(() => {
      const k = clamp((performance.now() - t0) / ms);
      music.volume = from + (to - from) * k;
      if (k === 1) clearInterval(fade);
    }, 50);
  }
  function start() {
    return music.play().then(() => {
      if (!started) { started = true; fadeMusic(level, 2500); }
    });
  }
  function onGesture() {
    if (!unlocked) {                     // unlock effects for mobile browsers
      unlocked = true;
      Object.values(sfx).forEach(el => {
        el.muted = true;
        el.play().then(() => { el.pause(); el.currentTime = 0; el.muted = false; }).catch(() => { el.muted = false; unlocked = false; });
      });
    }
    start().then(() => gestures.forEach(g => removeEventListener(g, onGesture, true))).catch(() => {});
  }
  gestures.forEach(g => addEventListener(g, onGesture, true));
  music.volume = 0;
  start().catch(() => {});
  function effect(name) { const el = sfx[name]; el.muted = false; el.currentTime = 0; play(el); }
  document.addEventListener("visibilitychange", () => {
    if (!started) return;
    document.hidden ? music.pause() : play(music);
  });
  return { effect, duck: v => { level = v; if (started) fadeMusic(v, 900); } };
})();

/* ===== 3D world (world.js) ===== */
let World;

/* ===== story: scene logic ===== */
const Story = (() => {
  const ghost = $("#ghost"), flash = $("#flash"), letter = $(".letter");
  let run = 0, busy = false;

  /* A pause that is silently abandoned if the story is restarted. */
  const wait = ms => { const id = run; return new Promise(res => setTimeout(() => id === run && res(), ms * PACE)); };
  const scene = id => $(`.scene[data-id="${id}"]`);
  const line = (id, key) => $(`[data-line="${key}"]`, scene(id));
  const show = (id, key) => line(id, key).classList.add("show");

  /* cross-dissolve: freeze the old picture on top, change shot underneath, fade it away */
  function dissolve(change) {
    World.snapshot(ghost);
    ghost.classList.remove("out"); ghost.classList.add("on");
    change();
    void ghost.offsetWidth;
    requestAnimationFrame(() => requestAnimationFrame(() => ghost.classList.add("out")));
  }

  /* little photos burst out of the box, float for a moment, then drift down and fade */
  const photos = $$("#photos img");
  const spots = [[.16, .36, -12], [.33, .2, 7], [.5, .38, -4], [.67, .2, -8], [.84, .36, 11]];   // x, y, tilt
  function burstPhotos() {
    const from = World.boxScreen();
    photos.forEach((img, i) => {
      const [x, y, tilt] = spots[i], w = img.offsetWidth, h = img.offsetHeight;
      const at = (px, py, turn, size) => `translate(${px - w / 2}px, ${py - h / 2}px) rotate(${turn}deg) scale(${size})`;
      const tx = x * innerWidth, ty = y * innerHeight;
      img.animate([
        { offset: 0, opacity: 0, transform: at(from.x, from.y, 0, .15), easing: "cubic-bezier(.15,.7,.3,1)" },
        { offset: .06, opacity: 1 },
        { offset: .25, opacity: 1, transform: at(tx, ty, tilt, 1), easing: "ease-in-out" },
        { offset: .5, transform: at(tx, ty - 12, -tilt * .4, 1), easing: "ease-in-out" },
        { offset: .75, opacity: 1, transform: at(tx, ty, tilt * .6, 1), easing: "ease-in" },
        { offset: 1, opacity: 0, transform: at(tx, ty + 70, tilt, .9) }
      ], { duration: 3800, delay: i * 70, fill: "both" });
    });
  }
  const clearPhotos = () => photos.forEach(img => img.getAnimations().forEach(a => a.cancel()));

  function splitText() {
    $$(".reveal").forEach(el => {
      const text = el.textContent; let i = 0;
      el.textContent = "";
      el.setAttribute("aria-label", text); el.setAttribute("role", "text");
      text.split(" ").forEach((word, w) => {
        const span = document.createElement("span"); span.className = "w"; span.setAttribute("aria-hidden", "true");
        for (const ch of word) {
          const c = document.createElement("span"); c.className = "c"; c.textContent = ch; c.style.setProperty("--i", i++); span.append(c);
        }
        if (w) el.append(" ");
        el.append(span); i++;
      });
    });
  }

  function activate(id) {
    document.body.dataset.scene = id;
    $$(".scene").forEach(s => s.classList.toggle("active", s.dataset.id == id));
    $$("#progress li").forEach((li, i) => { li.className = i + 1 === id ? "on" : i + 1 < id ? "done" : ""; });
  }
  function offer(id) {
    const b = $(".btn", scene(id));
    b.disabled = false; b.classList.add("show");
    setTimeout(() => b.classList.contains("show") && b.focus({ preventScroll: true }), 120);
  }
  function retire(b) { b.disabled = true; b.classList.remove("show"); b.blur(); }

  function reset() {
    run++;
    $$(".show").forEach(el => el.classList.remove("show"));
    $$(".slot.hide").forEach(el => el.classList.remove("hide"));
    flash.className = ""; letter.scrollTop = 0;
    World.reset(); Sound.duck(.75);
  }

  async function intro() {
    clearPhotos(); World.reset(); activate(1);
    await wait(2200); show(1, "a");
    await wait(3600); show(1, "b");
    await wait(2800); offer(1);
  }

  async function forest() {
    activate(2); World.walk();                    // one continuous shot: the camera tilts down from the sky
    await wait(2800); show(2, "a");
    await wait(4200); show(2, "b");
    await wait(7600); christmasTree();
  }

  async function christmasTree() {
    activate(3); World.tree();
    await wait(1800); show(3, "a");
    await wait(4200); offer(3);
    busy = false;
  }

  async function surprise() {
    scene(3).classList.remove("active");
    Sound.duck(.22); World.focus();
    await wait(2600); World.shake();
    await wait(2200); World.untie();
    await wait(2800); World.open(); Sound.effect("open"); burstPhotos();
    flash.classList.add("go");
    await wait(2600); World.heart();
    await wait(2500);
    activate(4); Sound.effect("sparkle"); World.name();
    await wait(2600); show(4, "b");
    await wait(1700); show(4, "c");
    await wait(2000); Sound.duck(.65);
    await wait(2000); offer(4);
    busy = false;
  }

  async function wishes() {
    dissolve(() => { World.quiet(); activate(5); });
    await wait(2400);
    for (const p of $$("p", letter)) {
      if (!p.textContent) continue;
      p.classList.add("show");
      // keep the newest line in view on small screens
      const overflow = p.offsetTop + p.offsetHeight - letter.clientHeight;
      if (overflow > letter.scrollTop) letter.scrollTo({ top: overflow + 12, behavior: reduced ? "auto" : "smooth" });
      await wait(p.textContent.length > 60 ? 3200 : 1900);
    }
    await wait(15000); lastMagic();
  }

  async function lastMagic() {
    Sound.duck(.4);
    dissolve(() => { World.finale(); activate(6); });
    await wait(2400); World.emblem();
    await wait(4800); show(6, "a");
    await wait(5500); line(6, "a").classList.add("hide");
    await wait(1100); show(6, "b"); World.gather(); Sound.effect("sparkle"); Sound.duck(.7);
    await wait(10500); line(6, "b").classList.add("hide");
    await wait(1100); show(6, "c");
    await wait(4200); show(6, "d");
    await wait(1600); offer(6);
    busy = false;
  }

  async function restart() {
    dissolve(() => { reset(); intro(); });
    await wait(2000); busy = false;
  }

  const actions = {
    begin() { forest(); },
    discover: surprise,
    wish: wishes,
    again: restart
  };
  $("#scenes").addEventListener("click", e => {
    const b = e.target.closest("[data-action]");
    if (!b || busy || b.disabled) return;
    busy = true;                     // one click per transition
    retire(b); actions[b.dataset.action]();
  });

  splitText();
  $(".signature").textContent = SIGNATURE;
  return { intro };
})();

/* ===== input, sizing, single animation loop ===== */
const mouse = { x: 0, y: 0 };
const cursor = $("#cursor-glow");
if (matchMedia("(hover:hover) and (pointer:fine)").matches) {
  addEventListener("pointermove", e => {
    mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1;
    World?.pointer(mouse.x, mouse.y);
    cursor.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`; cursor.style.opacity = 1;
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => (cursor.style.opacity = 0));
}

function resize() {
  const stage = $("#stage");
  World.resize(stage.clientWidth, stage.clientHeight);
}
let resizeTimer;
const scheduleResize = () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(resize, 180);
};
addEventListener("resize", scheduleResize, { passive: true });
if (window.visualViewport) visualViewport.addEventListener("resize", scheduleResize, { passive: true });

let last = performance.now(), rafId = 0;
function frame(now) {
  if (document.hidden) { rafId = 0; return; }
  const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
  last = now;
  World.frame(dt);
  rafId = requestAnimationFrame(frame);
}
function startRenderLoop() {
  if (!rafId && !document.hidden) {
    last = performance.now();
    rafId = requestAnimationFrame(frame);
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  } else startRenderLoop();
});

const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
Promise.race([fontsReady, new Promise(r => setTimeout(r, 2500))]).then(() => {
  setTimeout(() => {                               // let the loading line paint first
    try { World = window.createWorld($("#world"), { reduced, onLand: () => Sound.effect("sparkle") }); }
    catch (err) { console.error(err); $("#loading").textContent = "This little world needs WebGL. Please try another browser."; return; }
    resize(); World.warmup(); World.reset();
    last = performance.now(); startRenderLoop();
    $("#loading").classList.add("done");
    Story.intro();
  }, 60);
});
})();

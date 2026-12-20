// main.js — Sky Ring Pilot: game state, input (keyboard + mouse), camera
// rig, particles, scoring and the main loop. Rendering lives in render.js,
// the aeroplane in aircraft.js, instruments in hud.js, flight model in
// physics.js, the valley in world.js, sound in audio.js.

import { COURSE, STARS, THERMALS, terrainHeight } from './world.js';
import { DEG, STALL_SPEED, newPlane, ringCrossing, stepPlane } from './physics.js';
import { Renderer } from './render.js';
import { drawChasePlane, drawCockpit } from './aircraft.js';
import { COURSES, drawEnd, drawHud, drawPaused, drawTitle, endButtons, titleButtons } from './hud.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const renderer = new Renderer(ctx);
const audio = new FlightAudio();
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const game = {
  state: 'title',            // title | flying | paused | finished | crashed
  courseIndex: 0,
  plane: newPlane(),
  camera: 'chase',           // chase | cockpit
  nextRing: 0,
  score: 0, ringPoints: 0, timeBonus: 0, landingBonus: 0,
  timer: 0, time: 0,
  best: Number(localStorage.getItem('sky-ring-pilot-best') || 0),
  newBest: false,
  message: '', messageUntil: 0,
  endLine: '',
  popups: [],
  particles: [],
  lookYaw: 0, lookPitch: 0,
  stallBeepAt: 0, combo: 0, starsTaken: new Set(),
  demo: null,
};

const course = () => COURSES[game.courseIndex];

function say(message, seconds = 2.6) {
  game.message = message;
  game.messageUntil = game.time + seconds;
}
function popup(label, colour = '#ffb020') {
  game.popups.push({ label, colour, x: 640, y: 262, born: game.time });
}

function resetFlight() {
  game.plane = newPlane();
  game.nextRing = 0;
  game.score = 0; game.ringPoints = 0; game.timeBonus = 0; game.landingBonus = 0;
  game.timer = 0; game.newBest = false; game.endLine = '';
  game.popups = []; game.particles = []; game.combo = 0; game.starsTaken = new Set();
  game.camera = 'chase';
  game.lookYaw = 0; game.lookPitch = 0;
}

function startFlight() {
  resetFlight();
  game.state = 'flying';
  audio.ensure(); audio.click();
  say('Full throttle — Shift to spool up, rotate at 60 kt', 3.6);
}

function finishRun(won, line) {
  game.state = won ? 'finished' : 'crashed';
  game.endLine = line;
  if (won) {
    game.timeBonus = Math.max(0, Math.round(320 - game.timer)) * 10;
    game.score += game.timeBonus;
    audio.fanfare();
  }
  if (game.score > game.best) {
    game.best = game.score; game.newBest = true;
    localStorage.setItem('sky-ring-pilot-best', String(game.best));
  }
}

// ---- Input ------------------------------------------------------------------

const keys = new Set();
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  audio.ensure();
  if (game.state === 'title') {
    if (k === 'arrowup' || k === 'w') game.courseIndex = (game.courseIndex + COURSES.length - 1) % COURSES.length;
    if (k === 'arrowdown' || k === 's') game.courseIndex = (game.courseIndex + 1) % COURSES.length;
    if (k === 'enter' || k === ' ') startFlight();
    return;
  }
  if (k === 'r') { startFlight(); return; }
  if (k === 'p' || k === 'escape') {
    if (game.state === 'flying') game.state = 'paused';
    else if (game.state === 'paused') game.state = 'flying';
    return;
  }
  if (game.state !== 'flying') {
    if (k === 'enter') startFlight();
    return;
  }
  if (k === 'c') { game.camera = game.camera === 'chase' ? 'cockpit' : 'chase'; audio.click(); }
  if (k === 'g') {
    game.plane.gearDown = !game.plane.gearDown;
    say(game.plane.gearDown ? 'Gear down — three greens' : 'Gear up', 1.6);
    audio.click();
  }
  if (k === 'm') say(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.4);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

function readInput() {
  const has = (...ks) => ks.some((k) => keys.has(k));
  return {
    // ArrowUp pushes the nose down (stick forward), ArrowDown pulls up.
    pitch: (has('arrowdown') ? 1 : 0) - (has('arrowup') ? 1 : 0),
    roll: (has('arrowright') ? 1 : 0) - (has('arrowleft') ? 1 : 0),
    yaw: (has('d') ? 1 : 0) - (has('a') ? 1 : 0),
    throttleDelta: (has('shift', 'w', '=') ? 0.55 : 0) - (has('control', 's', '-') ? 0.55 : 0),
    brake: has(' '),
  };
}

// Mouse: click buttons; drag in flight to look around.
let drag = null;
function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) * 1280 / rect.width, y: (e.clientY - rect.top) * 800 / rect.height };
}
canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  const pt = canvasPoint(e);
  const buttons = game.state === 'title' ? titleButtons(game.courseIndex)
    : (game.state === 'finished' || game.state === 'crashed') ? endButtons() : [];
  for (const b of buttons) {
    if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
      if (b.id.startsWith('course:')) {
        game.courseIndex = COURSES.findIndex((c) => `course:${c.id}` === b.id);
        audio.click();
      } else if (b.id === 'start' || b.id === 'restart') startFlight();
      else if (b.id === 'menu') { game.state = 'title'; resetFlight(); }
      return;
    }
  }
  drag = { x: pt.x, y: pt.y };
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || game.state !== 'flying') return;
  const pt = canvasPoint(e);
  game.lookYaw = clamp(game.lookYaw + (pt.x - drag.x) * 0.0035, -1.5, 1.5);
  game.lookPitch = clamp(game.lookPitch - (pt.y - drag.y) * 0.0028, -0.65, 0.65);
  drag = pt;
});
addEventListener('pointerup', () => { drag = null; });

// ---- Particles ---------------------------------------------------------------

function spawnParticle(p) { if (game.particles.length < 420) game.particles.push(p); }
function ringBurst(ring) {
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, sp = 7 + Math.random() * 17;
    spawnParticle({
      x: ring.x, y: ring.y, z: ring.z,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 + 4, vz: (Math.random() - 0.5) * sp,
      life: 0, ttl: 0.9 + Math.random() * 0.8, size: 1.6 + Math.random() * 2.2,
      colour: ['#ffb020', '#57d977', '#7fd4ff', '#ffffff'][i % 4], gravity: -7,
    });
  }
}
function smokeBurst(x, y, z, n, colour, spread = 9) {
  for (let i = 0; i < n; i++) {
    spawnParticle({
      x: x + (Math.random() - 0.5) * 8, y: y + Math.random() * 4, z: z + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * spread, vy: 3 + Math.random() * 8, vz: (Math.random() - 0.5) * spread,
      life: 0, ttl: 1.4 + Math.random() * 1.6, size: 3 + Math.random() * 5, colour, gravity: 2.5,
    });
  }
}
function updateParticles(dt) {
  for (const p of game.particles) {
    p.life += dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy += (p.gravity || 0) * dt;
  }
  game.particles = game.particles.filter((p) => p.life < p.ttl);
}
function drawParticles() {
  const cam = renderer.cam;
  const sorted = game.particles
    .map((p) => ({ p, s: cam.project(p.x, p.y, p.z) }))
    .filter((o) => o.s)
    .sort((a, b) => b.s.depth - a.s.depth);
  for (const { p, s } of sorted) {
    const alpha = clamp(1 - p.life / p.ttl, 0, 1);
    ctx.save(); ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(s.x, s.y, clamp(p.size * s.scale * 0.55, 1, 26), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// ---- Flight events -------------------------------------------------------------

function handleEvent(event) {
  const p = game.plane;
  if (event === 'takeoff') {
    say(game.nextRing >= COURSE.length ? 'Airborne again — bring her home' : 'Airborne! Gear up (G), chase ring 1', 3);
    audio.tone(523, 0.3, 'triangle', 0.12);
  } else if (event === 'landing' || event === 'landing-smooth') {
    audio.thump();
    smokeBurst(p.x, p.y - 2, p.z, 16, 'rgba(235,240,245,0.9)', 6);
    if (game.nextRing >= COURSE.length) {
      game.landingBonus = event === 'landing-smooth' ? 1500 : 900;
      game.score += game.landingBonus;
      p.landed = true;
      finishRun(true, event === 'landing-smooth'
        ? 'A greaser! The passengers never felt a thing.'
        : 'Firm arrival, but safely home on runway 36.');
    } else {
      say('Touchdown! Rings still remain — throttle up and go again', 3.4);
    }
  } else if (event === 'landing-field') {
    audio.thump();
    smokeBurst(p.x, p.y - 2, p.z, 22, 'rgba(210,190,150,0.95)', 10);
    p.landed = true;
    game.landingBonus = 300; game.score += 300;
    finishRun(false, 'Down in a field, walk-away landing. The rings win this time.');
  } else if (event === 'crash') {
    audio.thump(); audio.tone(90, 0.9, 'sawtooth', 0.18);
    smokeBurst(p.x, p.y, p.z, 46, 'rgba(70,70,78,0.95)', 15);
    smokeBurst(p.x, p.y, p.z, 26, 'rgba(255,130,50,0.95)', 11);
    finishRun(false, p.y < 6 ? 'You bent the aeroplane. The valley keeps the trophy.' : 'Terrain 1 — Sky Ring Pilot 0.');
  }
}

function updateFlight(dt) {
  const p = game.plane;
  const prev = { x: p.x, y: p.y, z: p.z };
  const gust = Math.sin(game.time * 0.7) * course().wind * 0.45;
  const wind = { x: course().wind + gust, z: course().wind * 0.35 };
  const event = stepPlane(p, readInput(), dt, wind);
  game.timer += dt;
  if (event) handleEvent(event);

  // Ring detection against the next hoop only — order matters.
  if (game.state === 'flying' && game.nextRing < COURSE.length && p.airborne) {
    const off = ringCrossing(p, prev, game.nextRing, course().ringRadius);
    if (off >= 0) {
      const centreBonus = Math.round((1 - off) * 500 / 50) * 50;
      game.combo = off < 0.45 ? game.combo + 1 : 0;
      const points = 1000 + centreBonus + Math.max(0, game.combo - 1) * 250;
      game.score += points; game.ringPoints += points;
      const ring = COURSE[game.nextRing];
      ringBurst(ring);
      popup(off < 0.3 ? `+${points}  CENTRE!${game.combo >= 2 ? `  COMBO x${game.combo}` : ''}` : `+${points}`);
      audio.ring(off < 0.3);
      game.nextRing += 1;
      if (game.nextRing >= COURSE.length) say('All rings clear! Land on runway 36 to finish', 3.6);
      else say(`Ring ${game.nextRing} cleared — next: ${COURSE[game.nextRing].label}`, 2.4);
    }
  }

  // Golden stars: +750 for threading the detour line between rings.
  if (p.airborne) STARS.forEach((st, i) => {
    if (game.starsTaken.has(i)) return;
    if (Math.hypot(st.x - p.x, st.y - p.y, st.z - p.z) < 42) {
      game.starsTaken.add(i); game.score += 750;
      popup(`★ +750  (${game.starsTaken.size}/7)`, '#ffd23e');
      say('Golden star! +750', 1.8); audio.ring(true);
      ringBurst(st);
    }
  });
  // Thermals: free lift inside the rising-air columns.
  if (p.airborne) for (const th of THERMALS) {
    if (Math.hypot(th.x - p.x, th.z - p.z) < th.r && p.y < 640) {
      p.vspeed += 26 * dt; p.y += 7.5 * dt;
      if (Math.random() < 0.3) spawnParticle({
        x: p.x + (Math.random() - 0.5) * 30, y: p.y - 8, z: p.z + (Math.random() - 0.5) * 30,
        vx: 0, vy: 13, vz: 0, life: 0, ttl: 0.9, size: 2.6, colour: 'rgba(255,238,200,0.85)', gravity: 0,
      });
    }
  }
  // Wingtip vapour in hard turns, exhaust puffs at full power.
  if (p.airborne && p.speed > 38 && Math.random() < (Math.abs(p.roll) > 0.5 ? 0.95 : 0.45)) {
    const side = Math.sign(p.roll);
    spawnParticle({
      x: p.x + Math.cos(p.heading) * side * 11, y: p.y + 1, z: p.z + Math.sin(p.heading) * side * 11,
      vx: 0, vy: -0.6, vz: 0, life: 0, ttl: 0.85, size: 2.4, colour: 'rgba(255,255,255,0.85)', gravity: 0,
    });
  }
  const stalled = p.airborne && p.speed < STALL_SPEED + 1.5;
  if (stalled && game.time > game.stallBeepAt) { audio.stall(); game.stallBeepAt = game.time + 0.55; }
  audio.update(p.throttle, p.speed, p.airborne);
  if (!drag) { game.lookYaw *= Math.pow(0.25, dt); game.lookPitch *= Math.pow(0.25, dt); }
}

// ---- Camera --------------------------------------------------------------------

function updateCamera(dt) {
  const cam = renderer.cam, p = game.plane;
  let tx, ty, tz, th, tp, tr;
  if (game.state === 'title') {
    // Slow scenic pan beside the runway, mountains and ring beacon beyond.
    const sway = Math.sin(game.time * 0.11) * 0.10;
    tx = 150; ty = 62; tz = 800; th = -0.16 + sway; tp = -0.055; tr = 0;
  } else if (game.camera === 'cockpit') {
    const f = { x: Math.sin(p.heading), z: -Math.cos(p.heading) };
    tx = p.x + f.x * 3.4; ty = p.y + 2.6; tz = p.z + f.z * 3.4;
    th = p.heading + game.lookYaw; tp = p.pitch + 0.012 + game.lookPitch; tr = p.roll;
  } else {
    const back = 26, up = 8.2;
    const ch = p.heading, cp = p.pitch * 0.55;
    tx = p.x - Math.sin(ch) * Math.cos(cp) * back;
    ty = p.y - Math.sin(cp) * back + up;
    tz = p.z + Math.cos(ch) * Math.cos(cp) * back;
    const groundY = Math.max(terrainHeight(tx, tz), 0) + 3.4;
    ty = Math.max(ty, groundY);
    th = p.heading + game.lookYaw * 0.7;
    tp = p.pitch * 0.72 - 0.055 + game.lookPitch;
    tr = p.roll * 0.58;
  }
  const k = game.demo ? 1 : Math.min(1, dt * (game.camera === 'cockpit' ? 22 : 7.5));
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (tz - cam.z) * k;
  cam.heading += wrapAngle(th - cam.heading) * k;
  cam.pitch += (tp - cam.pitch) * k;
  cam.roll += (tr - cam.roll) * k;
}

// ---- View model for the HUD -------------------------------------------------------

function hudView() {
  const p = game.plane;
  let ringDist = 0, ringRelBearing = 0, ringRelAlt = 0;
  if (game.nextRing < COURSE.length) {
    const r = COURSE[game.nextRing];
    ringDist = Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z);
    ringRelBearing = wrapAngle(Math.atan2(r.x - p.x, -(r.z - p.z)) - p.heading);
    ringRelAlt = r.y - p.y;
  }
  const groundClearance = p.y - Math.max(terrainHeight(p.x, p.z), 0);
  return {
    plane: p, state: game.state, time: game.time,
    score: game.score, best: game.best, timer: game.timer,
    nextRing: game.nextRing, ringDist, ringRelBearing, ringRelAlt,
    courseName: course().name, camera: game.camera, muted: audio.muted,
    message: game.message, messageUntil: game.messageUntil, popups: game.popups,
    stalled: p.airborne && p.speed < STALL_SPEED + 1.5,
    pullUp: p.airborne && groundClearance < 42 && p.vspeed < -9,
    overspeed: p.speed > 88,
    gearWarning: p.airborne && !p.gearDown && groundClearance < 85 && p.speed < 52,
    ringPoints: game.ringPoints, timeBonus: game.timeBonus,
    landingBonus: game.landingBonus, endLine: game.endLine, newBest: game.newBest,
    courseIndex: game.courseIndex, combo: game.combo, stars: game.starsTaken.size,
  };
}

// ---- Demo / screenshot states (?demo=cover|cockpit|ring|landing|title) --------
// Deterministic, photogenic poses of the real game for screenshots and
// play-testing. The simulation is frozen; rendering, HUD and effects are live.

function applyDemo(name) {
  game.demo = name;
  const p = game.plane;
  const pose = (o) => Object.assign(p, o);
  if (name === 'cover') {
    game.courseIndex = 2; game.combo = 2; game.starsTaken = new Set([0]);
    game.state = 'flying'; game.nextRing = 1; game.score = 2200; game.ringPoints = 1450; game.timer = 74;
    pose({ x: 520, y: 282, z: -2220, heading: 0.715, pitch: 0.03, roll: -0.30, speed: 57, throttle: 0.82, vspeed: 2.1, airborne: true, gearDown: false });
    say('Ring 1 cleared — next: River bend', 99);
    popup('+1,450', '#57d977');
  } else if (name === 'cockpit') {
    game.state = 'flying'; game.camera = 'cockpit'; game.nextRing = 0; game.timer = 9;
    pose({ x: 0, y: 10.2, z: 190, heading: 0, pitch: 0.05, roll: 0.01, speed: 31, throttle: 1, vspeed: 0, airborne: false, gearDown: true, elevator: 0.45 });
    say('Rotate! Ease back on ↓ — ring 1 ahead', 99);
  } else if (name === 'ring') {
    game.courseIndex = 2; game.combo = 3; game.starsTaken = new Set([0, 1]);
    game.state = 'flying'; game.nextRing = 2; game.score = 4250; game.ringPoints = 2750; game.timer = 118;
    pose({ x: 1240, y: 290, z: -2300, heading: 1.98, pitch: 0.01, roll: 0.34, speed: 61, throttle: 0.88, vspeed: 0.8, airborne: true, gearDown: false });
    popup('+1,300  CENTRE!');
    say('Ring 2 cleared — next: Over the town', 99);
  } else if (name === 'landing') {
    game.courseIndex = 2; game.combo = 4; game.starsTaken = new Set([0, 1, 2, 3, 4, 5]);
    game.state = 'flying'; game.nextRing = COURSE.length; game.score = 13150; game.ringPoints = 8650; game.timer = 246;
    pose({ x: 10, y: 54, z: 780, heading: 0.01, pitch: -0.055, roll: -0.03, speed: 36, throttle: 0.34, vspeed: -2.4, airborne: true, gearDown: true, elevator: 0.2 });
    say('All rings clear! Land on runway 36 to finish', 99);
  } else if (name === 'title') {
    game.state = 'title';
  }
  // Freeze a celebration burst around the plane so stills show the effects.
  if (name === 'cover' || name === 'ring') {
    for (let i = 0; i < 60; i++) {
      const a = i * 2.399, r = 10 + (i % 9) * 5;
      game.particles.push({
        x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a * 1.3) * 8, z: p.z + Math.sin(a) * r,
        vx: 0, vy: 0, vz: 0, life: 50, ttl: 99, size: 0.55 + (i % 3) * 0.3,
        colour: ['#ffb020', '#57d977', '#7fd4ff', '#ffffff'][i % 4], gravity: 0,
      });
    }
  }
  updateCamera(1);
}

// ---- Main loop ----------------------------------------------------------------------

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  game.time += dt;

  if (game.state === 'flying' && !game.demo) updateFlight(dt);
  if (game.state !== 'paused') updateParticles(dt);
  updateCamera(dt);

  renderer.drawWorld({
    plane: game.plane, nextRing: game.nextRing,
    ringRadius: course().ringRadius, time: game.time, palette: course().palette, starsTaken: game.starsTaken,
  });
  drawParticles();

  const view = hudView();
  if (game.state === 'title') {
    drawTitle(ctx, view);
  } else {
    if (game.camera === 'cockpit') drawCockpit(ctx, game.plane, game.time, view.stalled);
    else drawChasePlane(ctx, game.plane, game.time);
    drawHud(ctx, view);
    if (game.state === 'paused') drawPaused(ctx);
    if (game.state === 'finished' || game.state === 'crashed') drawEnd(ctx, view);
  }
}

const demoParam = new URLSearchParams(location.search).get('demo');
if (demoParam) applyDemo(demoParam);
requestAnimationFrame(frame);

// Exposed for automated play-tests (state inspection only).
window.__skyRing = { game, startFlight, resetFlight, COURSE };

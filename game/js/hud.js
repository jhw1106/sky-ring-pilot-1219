// hud.js — flight instruments overlay: compass tape, speed/altitude tapes,
// pitch ladder, next-ring guidance, minimap, score panel, warnings, and the
// title / finish / crash screens with their mouse buttons.

import { COURSE, LAKE, TOWN, riverX } from './world.js';
import { headingDeg, knots, feet } from './physics.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const PANEL = 'rgba(10,22,38,0.72)', EDGE = 'rgba(150,200,245,0.45)';
const INK = '#eef6ff', DIM = '#a9c4e2', GOLD = '#ffb020', GREEN = '#57d977', REDC = '#ff5040';

function panel(ctx, x, y, w, h, r = 12) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(26,52,86,0.78)'); g.addColorStop(0.5, PANEL); g.addColorStop(1, 'rgba(6,16,32,0.80)');
  ctx.fillStyle = g; ctx.strokeStyle = EDGE; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,220,160,0.35)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + r, y + 1.2); ctx.lineTo(x + w - r, y + 1.2); ctx.stroke();
}
function text(ctx, s, x, y, size, colour = INK, align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px Arial`; ctx.textAlign = align; ctx.fillStyle = colour;
  ctx.fillText(s, x, y);
}
export function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Compass tape across the top centre.
function compassTape(ctx, hdg) {
  const cx = 640, y = 16, w = 460;
  panel(ctx, cx - w / 2, y, w, 44, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - w / 2 + 4, y + 3, w - 8, 38, 8); ctx.clip();
  for (let d = -70; d <= 70; d += 5) {
    const heading = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (d - (hdg - Math.round(hdg / 5) * 5)) * 3.1;
    const major = heading % 30 === 0;
    ctx.strokeStyle = major ? INK : DIM; ctx.lineWidth = major ? 2.4 : 1.3;
    ctx.beginPath(); ctx.moveTo(x, y + 30); ctx.lineTo(x, y + (major ? 16 : 22)); ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[heading] || String(heading / 10);
      text(ctx, label, x, y + 15, 15, 'NSEW'.includes(label) ? GOLD : INK, 'center', 900);
    }
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(cx - 8, y + 44); ctx.lineTo(cx + 8, y + 44); ctx.lineTo(cx, y + 56); ctx.closePath(); ctx.fill();
  panel(ctx, cx - 34, y + 56, 68, 30, 8);
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, cx, y + 78, 19, INK, 'center', 900);
}

// Vertical tape (speed left, altitude right) with a boxed current value.
function tape(ctx, x, cy, value, unit, step, fmt, dangerBelow = null) {
  const h = 330, w = 86;
  panel(ctx, x, cy - h / 2, w, h, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, cy - h / 2 + 3, w - 6, h - 6, 9); ctx.clip();
  const pxPerUnit = 2.6;
  const base = Math.round(value / step) * step;
  for (let v = base - step * 8; v <= base + step * 8; v += step) {
    if (v < 0) continue;
    const y = cy - (v - value) * pxPerUnit * (step >= 100 ? 0.1 : 1);
    if (y < cy - h / 2 + 8 || y > cy + h / 2 - 8) continue;
    const danger = dangerBelow !== null && v < dangerBelow;
    ctx.strokeStyle = danger ? REDC : DIM; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + w - 22, y); ctx.lineTo(x + w - 8, y); ctx.stroke();
    text(ctx, fmt(v), x + w - 27, y + 5, 15, danger ? REDC : INK, 'right', 800);
  }
  if (dangerBelow !== null) {
    const y = cy - (dangerBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,80,64,0.28)';
    ctx.fillRect(x + w - 12, Math.max(cy - h / 2, y), 7, cy + h / 2 - Math.max(cy - h / 2, y));
  }
  ctx.restore();
  // Current value box with pointer.
  const bx = x + 6;
  ctx.fillStyle = '#0d2c4a'; ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(bx, cy - 21, w - 12, 42, 8); ctx.fill(); ctx.stroke();
  text(ctx, fmt(Math.round(value)), x + w / 2, cy + 2, 23, '#ffffff', 'center', 900);
  text(ctx, unit, x + w / 2, cy + 17, 11, DIM, 'center', 800);
}

// Centre reticle, pitch ladder, flight-path marker and ring guidance arrow.
function centreSight(ctx, view) {
  const cx = 640, cy = 372, p = view.plane;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(-p.roll * 0.55);
  ctx.strokeStyle = 'rgba(220,245,255,0.75)'; ctx.lineWidth = 2;
  for (const deg of [-20, -10, 10, 20]) {
    const y = (deg - p.pitch * 57.3) * 5.2;
    if (Math.abs(y) > 190) continue;
    const wdt = Math.abs(deg) === 10 ? 92 : 62;
    ctx.beginPath();
    ctx.moveTo(-wdt, y); ctx.lineTo(-34, y); ctx.lineTo(-34, y + (deg > 0 ? 9 : -9));
    ctx.moveTo(wdt, y); ctx.lineTo(34, y); ctx.lineTo(34, y + (deg > 0 ? 9 : -9));
    ctx.stroke();
    text(ctx, String(Math.abs(deg)), -wdt - 8, y + 5, 13, 'rgba(220,245,255,0.85)', 'right', 800);
    text(ctx, String(Math.abs(deg)), wdt + 8, y + 5, 13, 'rgba(220,245,255,0.85)', 'left', 800);
  }
  ctx.restore();
  // Waterline symbol.
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 52, cy); ctx.lineTo(cx - 18, cy); ctx.lineTo(cx - 18, cy + 11);
  ctx.moveTo(cx + 52, cy); ctx.lineTo(cx + 18, cy); ctx.lineTo(cx + 18, cy + 11);
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, Math.PI * 2); ctx.fill();
  // Flight-path marker: where the velocity vector actually points.
  const fpmY = cy + clamp((p.pitch * 57.3) - Math.atan2(p.vspeed, Math.max(p.speed, 1)) * 57.3, -26, 26) * 5.2;
  ctx.strokeStyle = GREEN; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(cx, fpmY, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 26, fpmY); ctx.lineTo(cx - 13, fpmY);
  ctx.moveTo(cx + 13, fpmY); ctx.lineTo(cx + 26, fpmY);
  ctx.moveTo(cx, fpmY - 13); ctx.lineTo(cx, fpmY - 22);
  ctx.stroke();
  // Guidance arrow toward the next ring (relative bearing + climb cue).
  if (view.nextRing < COURSE.length && view.state === 'flying') {
    const rel = view.ringRelBearing;               // radians, + = ring to the right
    const ax = cx + clamp(Math.sin(rel), -1, 1) * 250;
    const ay = cy - clamp(view.ringRelAlt / 260, -1, 1) * 150 - 96;
    const ang = Math.atan2(ay - (cy - 96), ax - cx);
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang + Math.PI / 2);
    ctx.fillStyle = GOLD; ctx.strokeStyle = 'rgba(90,55,0,0.7)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -19); ctx.lineTo(13, 10); ctx.lineTo(0, 3); ctx.lineTo(-13, 10);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    panel(ctx, ax - 62, ay + 20, 124, 34, 9);
    text(ctx, `RING ${view.nextRing + 1} · ${view.ringDist >= 1000 ? (view.ringDist / 1000).toFixed(1) + ' km' : Math.round(view.ringDist) + ' m'}`,
      ax, ay + 43, 16, GOLD, 'center', 900);
  }
}

function minimap(ctx, view) {
  const x = 22, y = 556, w = 232, h = 222;
  panel(ctx, x, y, w, h, 14);
  text(ctx, 'VALLEY CHART', x + 14, y + 24, 13, DIM, 'left', 900);
  const mx = (wx) => x + 14 + ((wx + 3700) / 7400) * (w - 28);
  const mz = (wz) => y + 36 + ((wz + 4300) / 7600) * (h - 50);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 8, y + 30, w - 16, h - 40, 9); ctx.clip();
  ctx.fillStyle = '#7fae5e'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#5d8a4c'; ctx.fillRect(x, y, 52, h);                       // west mountains
  ctx.fillStyle = '#6d9a58'; ctx.fillRect(x, y, w, 40);                       // north range
  ctx.fillStyle = '#3f7fb8';
  ctx.beginPath(); ctx.ellipse(mx(LAKE.x), mz(LAKE.z), 26, 22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3f7fb8'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let z = -4200; z <= 3200; z += 300) {
    const px = mx(riverX(z)), py = mz(z);
    if (z === -4200) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = '#d8c9a8';
  ctx.beginPath(); ctx.ellipse(mx(TOWN.x), mz(TOWN.z), 24, 19, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a6f4d';
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399, r = 4 + (i % 7) * 2.6;
    ctx.fillRect(mx(TOWN.x) + Math.cos(a) * r - 1.6, mz(TOWN.z) + Math.sin(a) * r * 0.8 - 1.6, 3.2, 3.2);
  }
  // Course line + rings.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.8; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(mx(0), mz(430));
  for (const r of COURSE) ctx.lineTo(mx(r.x), mz(r.z));
  ctx.stroke(); ctx.setLineDash([]);
  COURSE.forEach((r, i) => {
    ctx.fillStyle = i < view.nextRing ? GREEN : i === view.nextRing ? GOLD : '#bfe9ff';
    ctx.strokeStyle = 'rgba(10,30,50,0.7)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(mx(r.x), mz(r.z), i === view.nextRing ? 7 : 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    text(ctx, String(i + 1), mx(r.x), mz(r.z) + 3.5, 9, '#10233a', 'center', 900);
  });
  // Runway.
  ctx.fillStyle = '#39424e';
  ctx.fillRect(mx(0) - 3.4, mz(-520), 6.8, mz(520) - mz(-520));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mx(0) - 0.8, mz(-520), 1.6, mz(520) - mz(-520));
  text(ctx, '36', mx(0) + 12, mz(520), 11, '#ffffff', 'left', 900);
  // Aircraft arrow.
  const px = mx(view.plane.x), py = mz(view.plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(view.plane.heading);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#10233a'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N ↑', x + w - 16, y + 24, 13, GOLD, 'right', 900);
}

function scorePanel(ctx, view) {
  const x = 1010, y = 16, w = 248, h = 122;
  panel(ctx, x, y, w, h, 14);
  text(ctx, 'SCORE', x + 16, y + 27, 13, DIM, 'left', 900);
  text(ctx, view.score.toLocaleString('en-US'), x + w - 16, y + 38, 31, '#ffffff', 'right', 900);
  text(ctx, 'RINGS', x + 16, y + 62, 13, DIM, 'left', 900);
  for (let i = 0; i < COURSE.length; i++) {
    ctx.fillStyle = i < view.nextRing ? GREEN : i === view.nextRing ? GOLD : 'rgba(170,200,235,0.35)';
    ctx.beginPath(); ctx.arc(x + 92 + i * 18, y + 57, 6.4, 0, Math.PI * 2); ctx.fill();
  }
  text(ctx, 'TIME', x + 16, y + 92, 13, DIM, 'left', 900);
  text(ctx, fmtTime(view.timer), x + 92, y + 93, 19, INK, 'left', 900);
  text(ctx, `BEST ${view.best.toLocaleString('en-US')}`, x + w - 16, y + 93, 14, DIM, 'right', 800);
  if (view.combo >= 2) text(ctx, `COMBO x${view.combo}`, x + 16, y + 112, 14, '#ff9d3e', 'left', 900);
  if (view.stars) text(ctx, `★ ${view.stars}/7`, x + w - 16, y + 112, 14, GOLD, 'right', 900);
  // Throttle bar under the panel.
  panel(ctx, x, y + h + 10, w, 40, 10);
  text(ctx, 'THR', x + 14, y + h + 36, 13, DIM, 'left', 900);
  ctx.fillStyle = 'rgba(120,160,205,0.35)';
  ctx.beginPath(); ctx.roundRect(x + 58, y + h + 22, w - 116, 16, 8); ctx.fill();
  const tw = (w - 116) * view.plane.throttle;
  const grad = ctx.createLinearGradient(x + 58, 0, x + w - 58, 0);
  grad.addColorStop(0, '#57d977'); grad.addColorStop(0.75, '#ffd23e'); grad.addColorStop(1, '#ff7040');
  ctx.fillStyle = grad;
  if (tw > 4) { ctx.beginPath(); ctx.roundRect(x + 58, y + h + 22, tw, 16, 8); ctx.fill(); }
  text(ctx, `${Math.round(view.plane.throttle * 100)}%`, x + w - 14, y + h + 36, 15, INK, 'right', 900);
}

function missionPanel(ctx, view) {
  panel(ctx, 22, 16, 300, 92, 14);
  text(ctx, 'SKY RING PILOT', 40, 46, 21, '#ffffff', 'left', 900);
  text(ctx, view.courseName, 40, 68, 14, GOLD, 'left', 800);
  const objective = view.nextRing < COURSE.length
    ? `Fly through ring ${view.nextRing + 1} — ${COURSE[view.nextRing].label}`
    : 'All rings clear — land on runway 36';
  text(ctx, objective, 40, 92, 14.5, INK, 'left', 700);
}

export function drawHud(ctx, view) {
  const p = view.plane;
  const cockpit = view.camera === 'cockpit';
  compassTape(ctx, headingDeg(p));
  if (!cockpit) {
    // In the cockpit the panel gauges carry speed/altitude; tapes would
    // only fight the dashboard, so chase view gets the full HUD.
    tape(ctx, 22, 372, knots(p), 'KNOTS', 10, (v) => String(v), 47);
    tape(ctx, 1172, 372, feet(Math.max(0, p.y)), 'FEET', 200, (v) => String(v));
    minimap(ctx, view);
    panel(ctx, 1086, 556, 78, 62, 11);
    text(ctx, 'V/S', 1125, 578, 12, DIM, 'center', 900);
    const vsFpm = Math.round(p.vspeed * 196.85 / 50) * 50;
    text(ctx, `${vsFpm > 0 ? '+' : ''}${vsFpm}`, 1125, 602, 17, vsFpm < -700 ? REDC : INK, 'center', 900);
    const chips = [
      [`GEAR ${p.gearDown ? 'DOWN' : 'UP'}`, p.gearDown ? GREEN : DIM],
      ['CHASE CAM', INK],
      [view.muted ? 'SOUND OFF' : 'SOUND ON', DIM],
    ];
    chips.forEach(([label, colour], i) => {
      const x = 1182, y = 640 + i * 44;
      panel(ctx, x - 92, y, 168, 36, 10);
      text(ctx, label, x - 8, y + 24, 14, colour, 'center', 900);
    });
  }
  centreSight(ctx, view);
  missionPanel(ctx, view);
  scorePanel(ctx, view);
  // Centre warnings.
  const warnings = [];
  if (view.stalled) warnings.push(['STALL — NOSE DOWN, ADD POWER', REDC]);
  else if (view.pullUp) warnings.push(['PULL UP — TERRAIN', REDC]);
  else if (view.overspeed) warnings.push(['OVERSPEED — THROTTLE BACK', GOLD]);
  else if (view.gearWarning) warnings.push(['GEAR UP — PRESS G TO LOWER', GOLD]);
  warnings.forEach(([label, colour], i) => {
    const w = 430, x = 640 - w / 2, y = 196 + i * 46;
    if (Math.floor(view.time * 2.4) % 2 === 0 || colour === GOLD) {
      ctx.fillStyle = 'rgba(60,10,8,0.78)'; ctx.strokeStyle = colour; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x, y, w, 38, 10); ctx.fill(); ctx.stroke();
      text(ctx, label, 640, y + 26, 18, colour, 'center', 900);
    }
  });
  // Transient centre message (takeoff, ring cleared, ...).
  if (view.message && view.time < view.messageUntil) {
    const alpha = clamp((view.messageUntil - view.time) / 0.5, 0, 1);
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.font = '900 23px Arial';
    const w = Math.min(760, ctx.measureText(view.message).width + 56);
    panel(ctx, 640 - w / 2, 118, w, 52, 13);
    text(ctx, view.message, 640, 152, 23, GOLD, 'center', 900);
    ctx.restore();
  }
  // Floating score popups.
  for (const pop of view.popups) {
    const age = view.time - pop.born;
    if (age > 1.6) continue;
    ctx.save(); ctx.globalAlpha = clamp(1.6 - age, 0, 1);
    text(ctx, pop.label, pop.x, pop.y - age * 46, 27, pop.colour || GOLD, 'center', 900);
    ctx.restore();
  }
  // Controls reminder, bottom centre (chase view only; the cockpit panel
  // already fills the bottom of the frame).
  if (!cockpit) {
    panel(ctx, 372, 752, 536, 36, 10);
    text(ctx, '↑↓ pitch · ←→ roll · A/D rudder · Shift/Ctrl throttle · G gear · C camera · R restart',
      640, 776, 14.5, DIM, 'center', 700);
  }
}

// ---- Title / end screens ----------------------------------------------------

export const COURSES = [
  { id: 'tour', name: 'Valley Tour', detail: '8 rings · calm air · big hoops', ringRadius: 46, wind: 0, palette: 'day' },
  { id: 'breeze', name: 'River Breeze', detail: '8 rings · crosswind · tighter', ringRadius: 38, wind: 4.5, palette: 'day' },
  { id: 'sunset', name: 'Sunset Run', detail: '8 rings · golden hour · tightest', ringRadius: 33, wind: 2.5, palette: 'sunset' },
];

export function titleButtons(selected) {
  const buttons = COURSES.map((c, i) => ({
    id: `course:${c.id}`, x: 64, y: 404 + i * 62, w: 400, h: 52, label: c.name, detail: c.detail, active: i === selected,
  }));
  buttons.push({ id: 'start', x: 64, y: 606, w: 400, h: 64, label: '▶  TAKE OFF', detail: '', primary: true });
  return buttons;
}

export function drawTitle(ctx, view) {
  const grad = ctx.createLinearGradient(0, 0, 760, 0);
  grad.addColorStop(0, 'rgba(8,20,38,0.88)');
  grad.addColorStop(0.72, 'rgba(8,20,38,0.72)');
  grad.addColorStop(1, 'rgba(8,20,38,0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 820, 800);
  text(ctx, 'SKY RING', 64, 128, 76, '#ffffff', 'left', 900);
  text(ctx, 'PILOT', 64, 202, 76, GOLD, 'left', 900);
  text(ctx, 'Thread eight glowing rings over the valley,', 66, 244, 20, INK, 'left', 700);
  text(ctx, 'then grease the landing back on runway 36.', 66, 272, 20, INK, 'left', 700);
  const chips = ['COCKPIT + CHASE CAM', 'FULL HUD', 'RING COURSE', 'LANDING BONUS', 'ENGINE SOUND'];
  let chipX = 64;
  ctx.font = '800 12.5px Arial';
  for (const chip of chips) {
    const w = ctx.measureText(chip).width + 24;
    if (chipX + w > 560) break;
    ctx.fillStyle = 'rgba(64,140,220,0.28)'; ctx.strokeStyle = EDGE; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(chipX, 296, w, 28, 14); ctx.fill(); ctx.stroke();
    text(ctx, chip, chipX + w / 2, 315, 12.5, '#cfe8ff', 'center', 800);
    chipX += w + 9;
  }
  text(ctx, 'CHOOSE YOUR COURSE', 66, 388, 14, DIM, 'left', 900);
  for (const b of titleButtons(view.courseIndex)) {
    ctx.fillStyle = b.primary ? GOLD : b.active ? 'rgba(255,176,32,0.24)' : 'rgba(20,42,70,0.82)';
    ctx.strokeStyle = b.active || b.primary ? GOLD : EDGE; ctx.lineWidth = b.active ? 2.6 : 1.6;
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 13); ctx.fill(); ctx.stroke();
    if (b.primary) {
      text(ctx, b.label, b.x + b.w / 2, b.y + 42, 27, '#231600', 'center', 900);
    } else {
      text(ctx, b.label, b.x + 20, b.y + 33, 21, b.active ? GOLD : INK, 'left', 900);
      text(ctx, b.detail, b.x + b.w - 18, b.y + 33, 14, DIM, 'right', 700);
    }
  }
  text(ctx, '↑↓ pitch · ←→ roll · A/D rudder · Shift/Ctrl throttle · Space brake', 66, 706, 15, DIM, 'left', 700);
  text(ctx, 'G gear · C camera · P pause · M mute · drag mouse to look', 66, 730, 15, DIM, 'left', 700);
  if (view.best > 0) text(ctx, `BEST SCORE  ${view.best.toLocaleString('en-US')}`, 66, 764, 16, GOLD, 'left', 900);
}

export function endButtons() {
  return [
    { id: 'restart', x: 470, y: 560, w: 340, h: 60, label: '↻  FLY AGAIN  (R)', primary: true },
    { id: 'menu', x: 470, y: 634, w: 340, h: 48, label: 'CHANGE COURSE', primary: false },
  ];
}

export function drawEnd(ctx, view) {
  ctx.fillStyle = 'rgba(6,14,26,0.45)'; ctx.fillRect(0, 0, 1280, 800);
  panel(ctx, 380, 128, 520, 566, 20);
  const won = view.state === 'finished';
  text(ctx, won ? '🏆 COURSE COMPLETE' : '💥 CRASHED', 640, 196, 38, won ? GOLD : REDC, 'center', 900);
  text(ctx, view.endLine, 640, 232, 17, INK, 'center', 700);
  const rows = [
    ['Rings cleared', `${view.nextRing} / ${COURSE.length}`],
    ['Ring points', view.ringPoints.toLocaleString('en-US')],
    ['Time', fmtTime(view.timer)],
    ['Time bonus', view.timeBonus.toLocaleString('en-US')],
    ['Landing bonus', view.landingBonus.toLocaleString('en-US')],
  ];
  rows.forEach(([label, value], i) => {
    const y = 292 + i * 44;
    text(ctx, label, 440, y, 18, DIM, 'left', 700);
    text(ctx, value, 840, y, 20, INK, 'right', 900);
    ctx.strokeStyle = 'rgba(150,200,245,0.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(440, y + 14); ctx.lineTo(840, y + 14); ctx.stroke();
  });
  text(ctx, 'FINAL SCORE', 440, 536, 16, DIM, 'left', 900);
  text(ctx, view.score.toLocaleString('en-US'), 840, 542, 36, GOLD, 'right', 900);
  if (view.newBest) text(ctx, '★ NEW BEST SCORE ★', 640, 576 - 44, 17, GREEN, 'center', 900);
  for (const b of endButtons()) {
    ctx.fillStyle = b.primary ? GOLD : 'rgba(20,42,70,0.9)';
    ctx.strokeStyle = b.primary ? GOLD : EDGE; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 13); ctx.fill(); ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 8, b.primary ? 22 : 17,
      b.primary ? '#231600' : INK, 'center', 900);
  }
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(6,14,26,0.5)'; ctx.fillRect(0, 0, 1280, 800);
  panel(ctx, 440, 300, 400, 200, 18);
  text(ctx, '⏸ PAUSED', 640, 372, 38, '#ffffff', 'center', 900);
  text(ctx, 'Press P or Esc to resume · R to restart', 640, 420, 16, DIM, 'center', 700);
  text(ctx, '↑↓ pitch · ←→ roll · Shift/Ctrl throttle · C camera', 640, 452, 15, DIM, 'center', 700);
}

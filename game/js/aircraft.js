// aircraft.js — the aeroplane itself: a big, detailed chase-view model drawn
// with canvas paths (control surfaces move, prop blurs, lights blink), and
// the cockpit with a lit six-pack instrument panel and moving yoke.

import { headingDeg, knots, feet } from './physics.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const BODY = '#f4f6f8', SHADE = '#c9d4de', RED = '#d63a2f', DARKRED = '#a8261d',
  GLASS = '#1d3a52', GLASS_HI = '#7fc4e8', TYRE = '#22262b';

// Chase view: camera behind and above, so we see the top of the wing, the
// cabin roof, the tail closest to us and the prop disc around the nose.
export function drawChasePlane(ctx, plane, time, scale = 1) {
  const cx = 640, cy = 566;
  ctx.save();
  ctx.translate(cx, cy + Math.sin(time * 1.7) * 3 - plane.pitch * 46);
  ctx.rotate(-plane.roll * 0.92);
  ctx.scale(scale, scale * (1 - Math.abs(plane.pitch) * 0.10));

  const gear = plane.gearDown;
  const ail = plane.aileron, ele = plane.elevator, rud = plane.rudder;

  // Landing gear first (behind wing/fuselage), wheels + fairings + struts.
  if (gear) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#8d99a6'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(side * 34, 26); ctx.lineTo(side * 88, 96); ctx.stroke();
      ctx.fillStyle = RED;
      ctx.beginPath(); ctx.ellipse(side * 92, 104, 17, 30, side * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = TYRE;
      ctx.beginPath(); ctx.ellipse(side * 92, 122, 13, 17, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#dfe6ec';
      ctx.beginPath(); ctx.arc(side * 92, 122, 5.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#8d99a6'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(0, -96); ctx.lineTo(0, -52); ctx.stroke();
    ctx.fillStyle = TYRE;
    ctx.beginPath(); ctx.ellipse(0, -44, 10, 15, 0, 0, Math.PI * 2); ctx.fill();
  }

  // Main wing: long high wing, red tips, ailerons that deflect, flap tracks.
  const wingY = -34, halfSpan = 262;
  const wingPath = (side) => {
    ctx.beginPath();
    ctx.moveTo(side * 26, wingY - 34);
    ctx.lineTo(side * (halfSpan - 26), wingY - 20);
    ctx.quadraticCurveTo(side * halfSpan, wingY - 8, side * halfSpan, wingY + 8);
    ctx.quadraticCurveTo(side * halfSpan, wingY + 24, side * (halfSpan - 34), wingY + 26);
    ctx.lineTo(side * 26, wingY + 34);
    ctx.closePath();
  };
  for (const side of [-1, 1]) {
    wingPath(side);
    const g = ctx.createLinearGradient(0, wingY - 36, 0, wingY + 38);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, BODY); g.addColorStop(1, SHADE);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(90,110,130,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    // Red tip cap.
    ctx.save(); wingPath(side); ctx.clip();
    ctx.fillStyle = RED;
    ctx.fillRect(side > 0 ? halfSpan - 52 : -halfSpan, wingY - 40, 52, 80);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(side > 0 ? halfSpan - 58 : -halfSpan + 52, wingY - 40, 6, 80);
    // Panel lines + fuel cap + walkway.
    ctx.strokeStyle = 'rgba(110,130,150,0.5)'; ctx.lineWidth = 1.6;
    for (const fx of [70, 122, 176]) {
      ctx.beginPath(); ctx.moveTo(side * fx, wingY - 30 + fx * 0.05); ctx.lineTo(side * fx, wingY + 30 - fx * 0.03); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40,50,60,0.75)';
    ctx.fillRect(side > 0 ? 30 : -76, wingY + 12, 46, 15);
    ctx.restore();
    // Aileron on the outer trailing edge, deflecting with roll input.
    const droop = side * ail * 13;
    ctx.fillStyle = '#e8eef4';
    ctx.strokeStyle = 'rgba(90,110,130,0.6)'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(side * 168, wingY + 27);
    ctx.lineTo(side * 238, wingY + 24 + droop);
    ctx.lineTo(side * 238, wingY + 36 + droop);
    ctx.lineTo(side * 168, wingY + 38);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Flap inboard, drops when slow with gear down.
    const flap = gear && plane.speed < 46 ? 11 : 0;
    ctx.beginPath();
    ctx.moveTo(side * 34, wingY + 33); ctx.lineTo(side * 162, wingY + 29);
    ctx.lineTo(side * 162, wingY + 40 + flap); ctx.lineTo(side * 34, wingY + 44 + flap);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Wing strut down to the fuselage.
    ctx.strokeStyle = '#aebbc8'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(side * 138, wingY + 16); ctx.lineTo(side * 30, 52); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  // Registration on the right wing.
  ctx.save();
  ctx.translate(150, wingY + 2); ctx.rotate(-0.035);
  ctx.font = '900 25px Arial'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(38,58,84,0.88)';
  ctx.fillText('SR-1219', 0, 8);
  ctx.restore();

  // Fuselage: tapered body from spinner (top) to tail cone (bottom).
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, SHADE); body.addColorStop(0.32, '#ffffff');
  body.addColorStop(0.62, BODY); body.addColorStop(1, '#aebccb');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -168);
  ctx.bezierCurveTo(30, -166, 42, -138, 44, -104);
  ctx.bezierCurveTo(46, -60, 44, 6, 36, 62);
  ctx.bezierCurveTo(28, 112, 16, 150, 7, 176);
  ctx.lineTo(-7, 176);
  ctx.bezierCurveTo(-16, 150, -28, 112, -36, 62);
  ctx.bezierCurveTo(-44, 6, -46, -60, -44, -104);
  ctx.bezierCurveTo(-42, -138, -30, -166, 0, -168);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,110,130,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  // Cheatline stripes sweeping to the tail.
  for (const side of [-1, 1]) {
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.moveTo(side * 43, -96);
    ctx.bezierCurveTo(side * 45, -20, side * 38, 60, side * 14, 168);
    ctx.lineTo(side * 6, 168);
    ctx.bezierCurveTo(side * 28, 60, side * 34, -20, side * 33, -96);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#274b73';
    ctx.beginPath();
    ctx.moveTo(side * 33, -96);
    ctx.bezierCurveTo(side * 34, -20, side * 28, 60, side * 6, 168);
    ctx.lineTo(side * 1, 168);
    ctx.bezierCurveTo(side * 20, 60, side * 25, -20, side * 24, -96);
    ctx.closePath(); ctx.fill();
  }
  // Cabin glasshouse with sky reflection and window pillars.
  const glass = ctx.createLinearGradient(0, -118, 0, -18);
  glass.addColorStop(0, GLASS_HI); glass.addColorStop(0.45, GLASS); glass.addColorStop(1, '#12283e');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(-35, -104);
  ctx.bezierCurveTo(-36, -72, -35, -44, -31, -22);
  ctx.lineTo(31, -22);
  ctx.bezierCurveTo(35, -44, 36, -72, 35, -104);
  ctx.bezierCurveTo(20, -120, -20, -120, -35, -104);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(240,248,255,0.75)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = 'rgba(230,242,252,0.9)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, -118); ctx.lineTo(0, -24); ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-33, -62); ctx.lineTo(33, -62); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(-28, -108); ctx.lineTo(-6, -112); ctx.lineTo(-20, -30); ctx.lineTo(-30, -34);
  ctx.closePath(); ctx.fill();
  // Roof skylight + antenna + GPS puck.
  ctx.fillStyle = '#eef3f8';
  ctx.beginPath(); ctx.ellipse(0, -8, 17, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#33404e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -16); ctx.stroke();

  // Engine cowling, air intakes, exhaust, spinner and blurred prop disc.
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-40, -108);
  ctx.bezierCurveTo(-42, -142, -28, -166, 0, -168);
  ctx.bezierCurveTo(28, -166, 42, -142, 40, -108);
  ctx.bezierCurveTo(22, -118, -22, -118, -40, -108);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5c1712';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(side * 21, -148, 11, 7, side * 0.3, 0, Math.PI * 2); ctx.fill();
  }
  const rpm = 0.25 + plane.throttle * 1.6 + plane.speed * 0.006;
  ctx.save();
  ctx.translate(0, -170);
  ctx.fillStyle = 'rgba(30,36,44,0.16)';
  ctx.beginPath(); ctx.ellipse(0, 0, 96, 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(30,36,44,0.30)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 0, 96, 30, 0, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const a = time * 34 * rpm + i * (Math.PI * 2 / 3);
    ctx.strokeStyle = 'rgba(24,28,34,0.55)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 4);
    ctx.lineTo(Math.cos(a) * 92, Math.sin(a) * 28);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#f2f5f8';
  ctx.beginPath(); ctx.ellipse(0, 0, 13, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = RED;
  ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Tailplane + elevator (deflects), fin + rudder (deflects), trim tab.
  const tailY = 158;
  for (const side of [-1, 1]) {
    ctx.fillStyle = BODY; ctx.strokeStyle = 'rgba(90,110,130,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 8, tailY - 20);
    ctx.lineTo(side * 104, tailY - 12);
    ctx.quadraticCurveTo(side * 116, tailY - 6, side * 112, tailY + 6);
    ctx.lineTo(side * 8, tailY + 16);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = RED;
    ctx.fillRect(side > 0 ? 88 : -112, tailY - 13, 24, 20);
    const ed = ele * 10;
    ctx.fillStyle = '#e8eef4';
    ctx.beginPath();
    ctx.moveTo(side * 10, tailY + 16); ctx.lineTo(side * 108, tailY + 8 + ed);
    ctx.lineTo(side * 108, tailY + 19 + ed); ctx.lineTo(side * 10, tailY + 26);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // Fin rises toward the camera: drawn as a tall swept shape at the tail.
  const rudOff = rud * 16;
  ctx.fillStyle = RED; ctx.strokeStyle = 'rgba(120,30,24,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, 96);
  ctx.bezierCurveTo(-4, 140, -3, 168, -2, 196);
  ctx.lineTo(14 + rudOff, 200);
  ctx.bezierCurveTo(16 + rudOff, 160, 12, 122, 4, 96);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-2, 118); ctx.lineTo(9, 118); ctx.lineTo(12 + rudOff * 0.7, 150); ctx.lineTo(-1, 150);
  ctx.closePath(); ctx.fill();
  ctx.save();
  ctx.translate(4, 172); ctx.rotate(Math.PI / 2);
  ctx.font = '900 15px Arial'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
  ctx.fillText('SR-1219', 0, 5);
  ctx.restore();

  // Navigation lights: red left, green right, white strobe at the tail,
  // pulsing red beacon on the fin.
  const blink = (time % 1.4) < 0.09;
  const glowDot = (x, y, colour, r) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
    g.addColorStop(0, colour); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, Math.PI * 2); ctx.fill();
  };
  glowDot(-halfSpan + 4, wingY + 4, 'rgba(255,60,50,0.95)', 7);
  glowDot(halfSpan - 4, wingY + 4, 'rgba(60,255,130,0.95)', 7);
  if (blink) glowDot(6 + rudOff, 198, 'rgba(255,255,255,1)', 8);
  const beacon = 0.35 + 0.65 * Math.max(0, Math.sin(time * 4.6));
  glowDot(4, 100, `rgba(255,50,40,${beacon})`, 6);
  ctx.restore();
}

// ---- Cockpit ---------------------------------------------------------------

function gauge(ctx, x, y, r, label) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.2, x, y, r);
  g.addColorStop(0, '#2b3644'); g.addColorStop(1, '#10161f');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#57687c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(190,215,240,0.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(x, y, r - 4, 0, Math.PI * 2); ctx.stroke();
  ctx.font = `700 ${Math.max(9, r * 0.24)}px Arial`;
  ctx.textAlign = 'center'; ctx.fillStyle = '#b9cee4';
  ctx.fillText(label, x, y + r * 0.62);
}

function needle(ctx, x, y, r, angle, colour = '#ffb020') {
  ctx.strokeStyle = colour; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(angle) * r * 0.18, y - Math.sin(angle) * r * 0.18);
  ctx.lineTo(x + Math.cos(angle) * r * 0.78, y + Math.sin(angle) * r * 0.78);
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = '#e8eef4'; ctx.beginPath(); ctx.arc(x, y, 4.4, 0, Math.PI * 2); ctx.fill();
}

function dialTicks(ctx, x, y, r, count, sweep = Math.PI * 1.5, start = Math.PI * 0.75) {
  ctx.strokeStyle = '#d7e4f2';
  for (let i = 0; i <= count; i++) {
    const a = start + (i / count) * sweep;
    const long = i % 2 === 0;
    ctx.lineWidth = long ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * (long ? 0.72 : 0.8), y + Math.sin(a) * r * (long ? 0.72 : 0.8));
    ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
}

export function drawCockpit(ctx, plane, time, stalled) {
  // Nose cowling + prop arc ahead of the windshield.
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(430, 800); ctx.quadraticCurveTo(478, 566, 640, 552);
  ctx.quadraticCurveTo(802, 566, 850, 800); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(520, 800); ctx.quadraticCurveTo(552, 592, 640, 580);
  ctx.quadraticCurveTo(696, 588, 716, 800); ctx.closePath(); ctx.fill();
  ctx.save();
  ctx.translate(640, 556);
  ctx.fillStyle = 'rgba(24,30,38,0.14)';
  ctx.beginPath(); ctx.ellipse(0, 0, 330, 118, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = time * 30 * (0.3 + plane.throttle * 1.5) + i * 2.09;
    ctx.strokeStyle = 'rgba(24,28,34,0.4)'; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 322, Math.sin(a) * 112); ctx.stroke();
  }
  ctx.restore();

  // Windshield pillars.
  ctx.fillStyle = '#1b2634';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side < 0 ? 0 : 1280, 800);
    ctx.lineTo(side < 0 ? 0 : 1280, 300);
    ctx.lineTo(side < 0 ? 104 : 1176, 580);
    ctx.lineTo(side < 0 ? 190 : 1090, 800);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#27374a';
    ctx.beginPath();
    ctx.moveTo(side < 0 ? 0 : 1280, 300);
    ctx.lineTo(side < 0 ? 104 : 1176, 580);
    ctx.lineTo(side < 0 ? 124 : 1156, 568);
    ctx.lineTo(side < 0 ? 22 : 1258, 288);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1b2634';
  }
  const hdg = headingDeg(plane);

  // Instrument panel.
  const panel = ctx.createLinearGradient(0, 588, 0, 800);
  panel.addColorStop(0, '#2c3a4c'); panel.addColorStop(0.12, '#1d2938'); panel.addColorStop(1, '#121b27');
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(120, 800); ctx.lineTo(150, 612);
  ctx.quadraticCurveTo(640, 566, 1130, 612);
  ctx.lineTo(1160, 800); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(150,185,225,0.35)'; ctx.lineWidth = 2; ctx.stroke();

  // Compass on the glareshield centre, above the panel.
  ctx.fillStyle = '#10161f';
  ctx.beginPath(); ctx.arc(640, 602, 24, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#57687c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save(); ctx.translate(640, 602); ctx.rotate(-hdg * Math.PI / 180);
  ctx.font = '900 14px Arial'; ctx.textAlign = 'center';
  for (const [t, a] of [['N', -Math.PI / 2], ['E', 0], ['S', Math.PI / 2], ['W', Math.PI]]) {
    ctx.fillStyle = t === 'N' ? '#ff6a5e' : '#e8eef4';
    ctx.fillText(t, Math.cos(a) * 14, Math.sin(a) * 14 + 5);
  }
  ctx.restore();
  ctx.fillStyle = '#ffb020';
  ctx.beginPath(); ctx.moveTo(640, 572); ctx.lineTo(634, 584); ctx.lineTo(646, 584); ctx.closePath(); ctx.fill();

  const gy = 688, gr = 52;
  // Airspeed indicator (knots) with colour arcs.
  gauge(ctx, 300, gy, gr, 'KNOTS'); dialTicks(ctx, 300, gy, gr, 16);
  ctx.strokeStyle = '#57d977'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(300, gy, gr * 0.83, Math.PI * 0.75 + 0.42, Math.PI * 0.75 + 2.5); ctx.stroke();
  ctx.strokeStyle = '#ffd23e';
  ctx.beginPath(); ctx.arc(300, gy, gr * 0.83, Math.PI * 0.75 + 2.5, Math.PI * 0.75 + 3.6); ctx.stroke();
  ctx.strokeStyle = '#ff5040';
  ctx.beginPath(); ctx.arc(300, gy, gr * 0.83, Math.PI * 0.75 + 3.6, Math.PI * 0.75 + 3.85); ctx.stroke();
  needle(ctx, 300, gy, gr, Math.PI * 0.75 + clamp(knots(plane) / 190, 0, 1) * Math.PI * 1.5);
  ctx.font = '900 19px Arial'; ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(knots(plane))), 300, gy - 14);

  // Artificial horizon.
  gauge(ctx, 430, gy, gr, 'ATTITUDE');
  ctx.save();
  ctx.beginPath(); ctx.arc(430, gy, gr - 5, 0, Math.PI * 2); ctx.clip();
  ctx.translate(430, gy); ctx.rotate(plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * 74;
  ctx.fillStyle = '#3d84c6'; ctx.fillRect(-gr, -gr + pitchPx, gr * 2, gr);
  ctx.fillStyle = '#8a6238'; ctx.fillRect(-gr, pitchPx, gr * 2, gr);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-gr, pitchPx - 1.6, gr * 2, 3.2);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
  for (const off of [-30, -15, 15, 30]) {
    const wdt = Math.abs(off) === 15 ? 16 : 26;
    ctx.beginPath(); ctx.moveTo(-wdt, pitchPx + off); ctx.lineTo(wdt, pitchPx + off); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(430 - 30, gy); ctx.lineTo(430 - 10, gy); ctx.lineTo(430 - 10, gy + 7);
  ctx.moveTo(430 + 30, gy); ctx.lineTo(430 + 10, gy); ctx.lineTo(430 + 10, gy + 7);
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = '#ffd23e'; ctx.beginPath(); ctx.arc(430, gy, 3.6, 0, Math.PI * 2); ctx.fill();

  // Altimeter (feet).
  gauge(ctx, 560, gy, gr, ''); dialTicks(ctx, 560, gy, gr, 10, Math.PI * 2, -Math.PI / 2);
  const altFt = feet(Math.max(0, plane.y));
  needle(ctx, 560, gy, gr, -Math.PI / 2 + ((altFt % 1000) / 1000) * Math.PI * 2);
  needle(ctx, 560, gy, gr * 0.62, -Math.PI / 2 + ((altFt % 10000) / 10000) * Math.PI * 2, '#e8eef4');
  ctx.font = '800 11px Arial'; ctx.fillStyle = '#b9cee4'; ctx.textAlign = 'center';
  ctx.fillText('ALT FT', 560, gy - 24);
  ctx.font = '900 17px Arial'; ctx.fillStyle = '#ffffff';
  ctx.fillText(String(Math.round(altFt)).padStart(4, '0'), 560, gy + 34);

  // Heading gyro.
  gauge(ctx, 690, gy, gr, '');
  ctx.save(); ctx.translate(690, gy); ctx.rotate(-hdg * Math.PI / 180);
  ctx.font = '900 16px Arial'; ctx.textAlign = 'center';
  const points = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'];
  points.forEach((t, i) => {
    const a = -Math.PI / 2 + i * Math.PI / 6;
    ctx.fillStyle = 'NSEW'.includes(t) ? '#ffd23e' : '#d7e4f2';
    ctx.fillText(t, Math.cos(a) * gr * 0.68, Math.sin(a) * gr * 0.68 + 6);
  });
  ctx.restore();
  ctx.fillStyle = '#ffb020';
  ctx.beginPath(); ctx.moveTo(690, gy - gr + 3); ctx.lineTo(683, gy - gr + 15); ctx.lineTo(697, gy - gr + 15); ctx.closePath(); ctx.fill();
  ctx.font = '900 18px Arial'; ctx.fillStyle = '#ffffff';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, 690, gy + 8);

  // Vertical speed + RPM.
  gauge(ctx, 812, gy, 44, 'VSI');
  dialTicks(ctx, 812, gy, 44, 8, Math.PI * 1.5, Math.PI * 0.75);
  needle(ctx, 812, gy, 44, Math.PI * 1.5 + clamp(plane.vspeed / 14, -1, 1) * Math.PI * 0.72);
  gauge(ctx, 922, gy, 44, 'RPM x100');
  dialTicks(ctx, 922, gy, 44, 10);
  needle(ctx, 922, gy, 44, Math.PI * 0.75 + (0.18 + plane.throttle * 0.78) * Math.PI * 1.5);
  ctx.font = '900 16px Arial'; ctx.fillStyle = '#ffffff';
  ctx.fillText(String(Math.round(6 + plane.throttle * 19)), 922, gy - 10);

  // Annunciators: STALL / GEAR / FLAPS.
  const lamp = (x, label, on, colour) => {
    ctx.fillStyle = on ? colour : '#232f3e';
    ctx.strokeStyle = 'rgba(170,200,235,0.4)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.roundRect(x - 34, 606, 68, 24, 5); ctx.fill(); ctx.stroke();
    ctx.font = '900 13px Arial'; ctx.textAlign = 'center';
    ctx.fillStyle = on ? '#10161f' : '#5d7189';
    ctx.fillText(label, x, 622);
  };
  lamp(300, 'STALL', stalled, '#ff5040');
  lamp(380, 'GEAR', plane.gearDown, '#57d977');
  lamp(460, 'FLAPS', plane.gearDown && plane.speed < 46, '#ffd23e');

  // Throttle quadrant with lever.
  ctx.fillStyle = '#141e2a';
  ctx.beginPath(); ctx.roundRect(992, 622, 92, 132, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(150,185,225,0.35)'; ctx.stroke();
  ctx.font = '800 12px Arial'; ctx.fillStyle = '#b9cee4'; ctx.textAlign = 'center';
  ctx.fillText('THROTTLE', 1038, 642);
  ctx.strokeStyle = '#43566e'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(1038, 732); ctx.lineTo(1038, 656); ctx.stroke(); ctx.lineCap = 'butt';
  const leverY = 732 - plane.throttle * 76;
  ctx.fillStyle = '#e8eef4';
  ctx.beginPath(); ctx.roundRect(1014, leverY - 11, 48, 22, 8); ctx.fill();
  ctx.fillStyle = RED; ctx.fillRect(1014, leverY - 3, 48, 6);
  ctx.font = '900 16px Arial'; ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, 1038, 752);

  // Yoke: rotates with aileron, pushes/pulls with elevator.
  const yokeX = 640, yokeY = 788 + plane.elevator * -16;
  ctx.save(); ctx.translate(yokeX, yokeY); ctx.rotate(plane.aileron * 0.85);
  ctx.strokeStyle = '#0e141d'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-104, -34); ctx.quadraticCurveTo(-108, 8, -58, 16);
  ctx.lineTo(58, 16); ctx.quadraticCurveTo(108, 8, 104, -34);
  ctx.stroke();
  ctx.strokeStyle = '#2c3c50'; ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-104, -34); ctx.quadraticCurveTo(-108, 8, -58, 16);
  ctx.lineTo(58, 16); ctx.quadraticCurveTo(108, 8, 104, -34);
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = '#1d2938';
  ctx.beginPath(); ctx.roundRect(-40, -6, 80, 34, 9); ctx.fill();
  ctx.font = '900 13px Arial'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23e';
  ctx.fillText('SKY RING', 0, 15);
  ctx.restore();
  void DARKRED;
}

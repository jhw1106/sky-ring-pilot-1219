// render.js — software 3D on a 2D canvas: perspective projection, painter's
// algorithm terrain mesh, runway, town, trees, rings, clouds and balloons.
// No libraries, no images: every pixel is drawn from the world model.

import { BALLOONS, BUILDINGS, CLOUDS, COURSE, HANGARS, RUNWAY, TREES, TOWN, riverX, terrainColor, terrainHeight } from './world.js';

export const W = 1280, H = 800;
const FOCAL = 680;                       // ~61 degree vertical field of view
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

export const PALETTES = {
  day: {
    skyTop: '#2e6fc4', skyMid: '#6fb1e8', skyLow: '#cfe7f7', horizon: [188, 216, 240],
    sun: '#fff3c4', sunGlow: 'rgba(255,236,170,0.55)', fog: 5600,
  },
  sunset: {
    skyTop: '#3a4a8f', skyMid: '#c96a7a', skyLow: '#ffd9a0', horizon: [246, 196, 150],
    sun: '#ffe9b0', sunGlow: 'rgba(255,170,90,0.6)', fog: 4800,
  },
};

export class Camera {
  constructor() { this.x = 0; this.y = 10; this.z = 480; this.heading = 0; this.pitch = 0; this.roll = 0; }
  basis() {
    const ch = Math.cos(this.heading), sh = Math.sin(this.heading);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    // forward / right / up before roll, then roll right+up around forward.
    const f = { x: sh * cp, y: sp, z: -ch * cp };
    let r = { x: ch, y: 0, z: sh };
    let u = { x: -sh * sp, y: cp, z: ch * sp };
    const cr = Math.cos(this.roll), sr = Math.sin(this.roll);
    const r2 = { x: r.x * cr + u.x * sr, y: r.y * cr + u.y * sr, z: r.z * cr + u.z * sr };
    const u2 = { x: u.x * cr - r.x * sr, y: u.y * cr - r.y * sr, z: u.z * cr - r.z * sr };
    this.f = f; this.r = r2; this.u = u2;
    return this;
  }
  // World point in camera space: cx right, cy up, depth forward.
  toCam(x, y, z) {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z;
    return {
      cx: dx * this.r.x + dy * this.r.y + dz * this.r.z,
      cy: dx * this.u.x + dy * this.u.y + dz * this.u.z,
      depth: dx * this.f.x + dy * this.f.y + dz * this.f.z,
    };
  }
  screen(c) {
    return { x: W / 2 + (c.cx / c.depth) * FOCAL, y: H / 2 - (c.cy / c.depth) * FOCAL, depth: c.depth, scale: FOCAL / c.depth };
  }
  // Project a world point; returns {x, y, depth, scale} or null behind camera.
  project(x, y, z) {
    const c = this.toCam(x, y, z);
    return c.depth < 1.2 ? null : this.screen(c);
  }
  // Project a polygon with near-plane clipping, so ground the camera skims
  // over fills the frame instead of leaving holes. Null if fully behind.
  projectPoly(points) {
    let poly = points.map(([x, y, z]) => this.toCam(x, y, z));
    const NEAR = 2.2, clipped = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if (a.depth >= NEAR) clipped.push(a);
      if ((a.depth >= NEAR) !== (b.depth >= NEAR)) {
        const t = (NEAR - a.depth) / (b.depth - a.depth);
        clipped.push({
          cx: a.cx + (b.cx - a.cx) * t,
          cy: a.cy + (b.cy - a.cy) * t,
          depth: NEAR,
        });
      }
    }
    poly = clipped;
    return poly.length >= 3 ? poly.map((c) => this.screen(c)) : null;
  }
}

function fogged(rgb, depth, pal, shade = 1) {
  const t = 1 - Math.exp(-depth / pal.fog);
  const r = clamp((rgb[0] * shade) * (1 - t) + pal.horizon[0] * t, 0, 255);
  const g = clamp((rgb[1] * shade) * (1 - t) + pal.horizon[1] * t, 0, 255);
  const b = clamp((rgb[2] * shade) * (1 - t) + pal.horizon[2] * t, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export class Renderer {
  constructor(ctx) { this.ctx = ctx; this.cam = new Camera(); }

  drawSky(pal, time) {
    const { ctx, cam } = this;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, pal.skyTop); g.addColorStop(0.52, pal.skyMid); g.addColorStop(0.78, pal.skyLow);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Sun disc + glow, fixed in the north-west sky.
    const sunDir = { x: -0.55, y: 0.52, z: -0.65 };
    const sp = cam.project(cam.x + sunDir.x * 9000, cam.y + sunDir.y * 9000, cam.z + sunDir.z * 9000);
    if (sp) {
      const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 190);
      glow.addColorStop(0, pal.sunGlow); glow.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = glow; ctx.fillRect(sp.x - 200, sp.y - 200, 400, 400);
      ctx.fillStyle = pal.sun;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 34, 0, Math.PI * 2); ctx.fill();
    }
    void time;
  }

  // Terrain mesh centred (snapped) on the camera focus so it never swims.
  drawTerrain(pal, focusX, focusZ) {
    const { ctx, cam } = this;
    const STEP = 175, N = 44, half = (N * STEP) / 2;
    const ox = Math.round(focusX / STEP) * STEP - half;
    const oz = Math.round(focusZ / STEP) * STEP - half;
    const heights = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      heights[j * (N + 1) + i] = terrainHeight(ox + i * STEP, oz + j * STEP);
    }
    const quads = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x0 = ox + i * STEP, z0 = oz + j * STEP, x1 = x0 + STEP, z1 = z0 + STEP;
      const h00 = heights[j * (N + 1) + i], h10 = heights[j * (N + 1) + i + 1];
      const h01 = heights[(j + 1) * (N + 1) + i], h11 = heights[(j + 1) * (N + 1) + i + 1];
      const cx = x0 + STEP / 2, cz = z0 + STEP / 2, ch = (h00 + h10 + h01 + h11) / 4;
      const dx = cx - cam.x, dy = ch - cam.y, dz = cz - cam.z;
      const depth = dx * cam.f.x + dy * cam.f.y + dz * cam.f.z;
      if (depth < -STEP) continue;
      quads.push({ x0, z0, x1, z1, h00, h10, h01, h11, cx, cz, ch, depth });
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const q of quads) {
      const corners = [
        [q.x0, Math.max(q.h00, -1.5), q.z0], [q.x1, Math.max(q.h10, -1.5), q.z0],
        [q.x1, Math.max(q.h11, -1.5), q.z1], [q.x0, Math.max(q.h01, -1.5), q.z1],
      ];
      const pts = cam.projectPoly(corners);
      if (!pts) continue;
      if (pts.every((p) => p.x < -80 || p.x > W + 80 || p.y < -80 || p.y > H + 80)) continue;
      const slope = Math.max(Math.abs(q.h10 - q.h00), Math.abs(q.h01 - q.h00)) / STEP;
      const base = terrainColor(q.cx, q.cz, q.ch, slope);
      // Sun shading from the east-west height gradient.
      const shade = clamp(1 + ((q.h00 - q.h10) / STEP) * 0.55 + ((q.h01 - q.h11) / STEP) * 0.18, 0.62, 1.22);
      ctx.fillStyle = fogged(base, Math.max(q.depth, 0), pal, shade);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.closePath(); ctx.fill();
      // Water sparkle: a lighter streak on some water cells.
      if (q.ch < 0.6 && pts.length === 4 && ((Math.floor(q.cx / STEP) * 31 + Math.floor(q.cz / STEP) * 17) % 5 === 0)) {
        ctx.fillStyle = 'rgba(210,238,255,0.35)';
        ctx.beginPath();
        ctx.moveTo(lerp(pts[0].x, pts[3].x, 0.35), lerp(pts[0].y, pts[3].y, 0.35));
        ctx.lineTo(lerp(pts[1].x, pts[2].x, 0.35), lerp(pts[1].y, pts[2].y, 0.35));
        ctx.lineTo(lerp(pts[1].x, pts[2].x, 0.55), lerp(pts[1].y, pts[2].y, 0.55));
        ctx.lineTo(lerp(pts[0].x, pts[3].x, 0.55), lerp(pts[0].y, pts[3].y, 0.55));
        ctx.closePath(); ctx.fill();
      }
    }
  }

  poly(points, fill) {
    const { ctx, cam } = this;
    const pts = cam.projectPoly(points);
    if (!pts) return null;
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath(); ctx.fill();
    return pts;
  }

  // Axis-aligned box (buildings, hangars) with shaded faces + lit windows.
  drawBox(pal, x, z, w, d, h, base, roof, windows) {
    const { ctx, cam } = this;
    const y0 = terrainHeight(x, z) - 2, y1 = y0 + h;
    const c = [
      [x - w / 2, y0, z - d / 2], [x + w / 2, y0, z - d / 2], [x + w / 2, y0, z + d / 2], [x - w / 2, y0, z + d / 2],
      [x - w / 2, y1, z - d / 2], [x + w / 2, y1, z - d / 2], [x + w / 2, y1, z + d / 2], [x - w / 2, y1, z + d / 2],
    ];
    const faces = [
      { idx: [0, 1, 5, 4], shade: 0.78, win: true }, { idx: [1, 2, 6, 5], shade: 1.0, win: true },
      { idx: [2, 3, 7, 6], shade: 0.88, win: true }, { idx: [3, 0, 4, 7], shade: 0.66, win: true },
      { idx: [4, 5, 6, 7], shade: 1.08, roof: true },
    ];
    const depth = Math.hypot(x - cam.x, z - cam.z);
    const drawn = [];
    for (const face of faces) {
      const pts = face.idx.map((i) => cam.project(c[i][0], c[i][1], c[i][2]));
      if (pts.some((p) => !p)) continue;
      // Back-face cull by signed area (roof always drawn, painter order fixes the rest).
      const area = (pts[1].x - pts[0].x) * (pts[3].y - pts[0].y) - (pts[3].x - pts[0].x) * (pts[1].y - pts[0].y);
      if (!face.roof && area > 0) continue;
      drawn.push({ face, pts });
    }
    drawn.sort((a, b) => (a.face.roof ? 1 : 0) - (b.face.roof ? 1 : 0));
    for (const { face, pts } of drawn) {
      ctx.fillStyle = fogged(face.roof ? roof : base, depth, pal, face.shade);
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath(); ctx.fill();
      if (windows && face.win && depth < 2600) {
        const cols = Math.max(2, Math.floor(w / 11)), rows = Math.max(2, Math.floor(h / 13));
        if (cols * rows <= 90) {
          ctx.fillStyle = 'rgba(255,238,180,0.85)';
          for (let rI = 0; rI < rows; rI++) for (let cI = 0; cI < cols; cI++) {
            if (((rI * 7 + cI * 13 + ((x + z) | 0)) % 3) === 0) continue;
            const u = (cI + 0.5) / cols, v = (rI + 0.5) / rows;
            const px = lerp(lerp(pts[0].x, pts[1].x, u), lerp(pts[3].x, pts[2].x, u), v);
            const py = lerp(lerp(pts[0].y, pts[1].y, u), lerp(pts[3].y, pts[2].y, u), v);
            const s = clamp(FOCAL * 3.4 / depth, 1, 7);
            ctx.fillRect(px - s / 2, py - s / 2, s, s * 1.25);
          }
        }
      }
    }
  }

  drawRunway(pal, time) {
    const { ctx, cam } = this;
    const y = 7.6, hw = RUNWAY.halfWidth;
    // Apron + taxiway first, then the strip itself.
    this.poly([[-210, y - 0.4, -340], [-hw - 8, y - 0.4, -340], [-hw - 8, y - 0.4, 300], [-210, y - 0.4, 300]], fogged([148, 150, 152], 900, pal));
    this.poly([[-hw, y, RUNWAY.zMin], [hw, y, RUNWAY.zMin], [hw, y, RUNWAY.zMax], [-hw, y, RUNWAY.zMax]], fogged([74, 78, 86], 700, pal));
    // Edge stripes and centreline dashes.
    for (const side of [-1, 1]) {
      this.poly([[side * (hw - 2.2), y + 0.15, RUNWAY.zMin], [side * (hw - 0.6), y + 0.15, RUNWAY.zMin],
        [side * (hw - 0.6), y + 0.15, RUNWAY.zMax], [side * (hw - 2.2), y + 0.15, RUNWAY.zMax]], 'rgba(245,248,250,0.9)');
    }
    for (let z = RUNWAY.zMin + 60; z < RUNWAY.zMax - 40; z += 62) {
      this.poly([[-1.1, y + 0.15, z], [1.1, y + 0.15, z], [1.1, y + 0.15, z + 34], [-1.1, y + 0.15, z + 34]], 'rgba(245,248,250,0.92)');
    }
    // Threshold piano keys at both ends.
    for (const zEnd of [RUNWAY.zMin + 14, RUNWAY.zMax - 46]) {
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        this.poly([[i * 6.4 - 1.6, y + 0.15, zEnd], [i * 6.4 + 1.6, y + 0.15, zEnd],
          [i * 6.4 + 1.6, y + 0.15, zEnd + 32], [i * 6.4 - 1.6, y + 0.15, zEnd + 32]], 'rgba(245,248,250,0.95)');
      }
    }
    // Touchdown zone marks + aiming point bars.
    for (const zA of [RUNWAY.zMax - 190, RUNWAY.zMin + 150]) {
      for (const side of [-1, 1]) {
        this.poly([[side * 9 - 2.4, y + 0.15, zA], [side * 9 + 2.4, y + 0.15, zA],
          [side * 9 + 2.4, y + 0.15, zA + 42], [side * 9 - 2.4, y + 0.15, zA + 42]], 'rgba(255,255,255,0.95)');
      }
    }
    // Runway numbers, laid flat-ish at each threshold.
    for (const [label, zN, flip] of [['36', RUNWAY.zMax - 120, 0], ['18', RUNWAY.zMin + 96, 1]]) {
      const p = cam.project(0, y + 0.4, zN);
      if (p && p.depth < 2200) {
        ctx.save(); ctx.translate(p.x, p.y);
        ctx.rotate(flip ? Math.PI : 0);
        ctx.scale(1, clamp(140 / p.depth, 0.25, 1));
        ctx.font = `900 ${clamp(FOCAL * 17 / p.depth, 6, 64)}px Arial`;
        ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(250,252,255,0.92)';
        ctx.fillText(label, 0, 0); ctx.restore();
      }
    }
    // Edge lights (amber) + PAPI glidepath lights beside the south threshold.
    for (let z = RUNWAY.zMin; z <= RUNWAY.zMax; z += 80) {
      for (const side of [-1, 1]) {
        const p = cam.project(side * (hw + 3), y + 1.2, z);
        if (!p) continue;
        const s = clamp(p.scale * 1.6, 1.2, 6);
        ctx.fillStyle = '#ffd98a'; ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, Math.PI * 2); ctx.fill();
      }
    }
    for (let i = 0; i < 4; i++) {
      const p = cam.project(-hw - 14 - i * 7, y + 1.6, RUNWAY.zMax - 210);
      if (!p) continue;
      ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4b3e';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 2.2, 1.6, 8), 0, Math.PI * 2); ctx.fill();
    }
    // Hangars, control tower, windsock.
    for (const hg of HANGARS) this.drawBox(pal, hg.x, hg.z, hg.w, hg.d, hg.h, [196, 200, 206], [120, 66, 54], false);
    this.drawBox(pal, 168, -40, 22, 22, 34, [222, 226, 232], [70, 90, 110], true);
    this.drawBox(pal, 168, -40, 30, 30, 43, [90, 140, 170], [50, 70, 92], false);
    const sockBase = cam.project(64, 7, 330), sockTop = cam.project(64, 25, 330);
    if (sockBase && sockTop) {
      ctx.strokeStyle = '#e8edf2'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      const wave = Math.sin(time * 3.2) * 0.16;
      const tip = cam.project(64 + Math.cos(wave) * 13, 24 - Math.abs(Math.sin(wave)) * 2, 330 + Math.sin(wave) * 13);
      if (tip) {
        ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = clamp(sockTop.scale * 1.7, 2, 9); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(sockTop.x, sockTop.y); ctx.lineTo(tip.x, tip.y); ctx.stroke(); ctx.lineCap = 'butt';
      }
    }
  }

  drawRing(pal, ring, state, radius, time) {
    const { ctx, cam } = this;
    // Ring plane basis from its normal.
    const n = { x: ring.nx, y: ring.ny, z: ring.nz };
    let a = { x: -n.z, y: 0, z: n.x };
    const al = Math.hypot(a.x, a.z) || 1; a = { x: a.x / al, y: 0, z: a.z / al };
    const b = { x: n.y * a.z - n.z * a.y, y: n.z * a.x - n.x * a.z, z: n.x * a.y - n.y * a.x };
    const centre = cam.project(ring.x, ring.y, ring.z);
    if (!centre) return;
    const pulse = state === 'next' ? 1 + Math.sin(time * 4.4) * 0.035 : 1;
    const pts = [];
    for (let i = 0; i <= 44; i++) {
      const t = (i / 44) * Math.PI * 2;
      const px = ring.x + (a.x * Math.cos(t) + b.x * Math.sin(t)) * radius * pulse;
      const py = ring.y + (a.y * Math.cos(t) + b.y * Math.sin(t)) * radius * pulse;
      const pz = ring.z + (a.z * Math.cos(t) + b.z * Math.sin(t)) * radius * pulse;
      pts.push(cam.project(px, py, pz));
    }
    if (pts.some((p) => !p)) return;
    const colours = {
      next: ['rgba(255,176,32,0.34)', '#ffb020', '#fff1c9'],
      todo: ['rgba(64,200,255,0.20)', '#3fc6f5', '#d8f6ff'],
      done: ['rgba(80,230,140,0.14)', 'rgba(90,220,150,0.55)', 'rgba(190,255,220,0.6)'],
    }[state];
    const tube = clamp(FOCAL * 3.1 / centre.depth, 1.6, 15);
    const trace = (width, style) => {
      ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    };
    trace(tube * 3.1, colours[0]);
    trace(tube, colours[1]);
    trace(Math.max(1, tube * 0.34), colours[2]);
    // Segment lights around the hoop.
    for (let i = 0; i < 12; i++) {
      const p = pts[Math.floor(i * 44 / 12)];
      ctx.fillStyle = state === 'next' && (i + Math.floor(time * 6)) % 2 ? '#ffffff' : colours[1];
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(tube * 0.52, 1.2, 7), 0, Math.PI * 2); ctx.fill();
    }
    if (state === 'next') {
      // Beacon column of light so the target reads from kilometres away.
      const top = cam.project(ring.x, ring.y + 620, ring.z);
      const ground = cam.project(ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z);
      if (top && ground) {
        const wBeam = clamp(FOCAL * 7 / centre.depth, 2, 26);
        const grad = ctx.createLinearGradient(0, top.y, 0, ground.y);
        grad.addColorStop(0, 'rgba(255,190,60,0)');
        grad.addColorStop(0.55, 'rgba(255,190,60,0.20)');
        grad.addColorStop(1, 'rgba(255,190,60,0.05)');
        ctx.fillStyle = grad;
        ctx.fillRect(centre.x - wBeam / 2, top.y, wBeam, ground.y - top.y);
      }
      // Bouncing chevron above the hoop.
      const bob = Math.sin(time * 3.4) * 7;
      const cy = centre.y - clamp(FOCAL * radius / centre.depth, 8, 320) - 26 + bob;
      ctx.fillStyle = '#ffb020';
      ctx.beginPath();
      ctx.moveTo(centre.x - 15, cy); ctx.lineTo(centre.x + 15, cy); ctx.lineTo(centre.x, cy + 17);
      ctx.closePath(); ctx.fill();
    }
    void pal;
  }

  drawProps(pal, time, plane) {
    const { ctx, cam } = this;
    const items = [];
    const push = (x, y, z, maxDist, fn) => {
      const d = Math.hypot(x - cam.x, y - cam.y, z - cam.z);
      if (d < maxDist) items.push({ d, fn });
    };
    for (const t of TREES) push(t.x, t.y, t.z, 3000, () => {
      const base = cam.project(t.x, t.y, t.z);
      const top = cam.project(t.x, t.y + 17 * t.s, t.z);
      if (!base || !top) return;
      const wdt = clamp(FOCAL * 6.4 * t.s / base.depth, 1, 44);
      const green = fogged(t.hue > 0.6 ? [46, 110, 58] : [34, 92, 52], base.depth, pal);
      ctx.fillStyle = green;
      for (let tier = 0; tier < 3; tier++) {
        const ty = lerp(base.y, top.y, tier / 3), tw = wdt * (1 - tier * 0.27);
        const th = (base.y - top.y) / 2.1;
        ctx.beginPath();
        ctx.moveTo(base.x - tw / 2, ty); ctx.lineTo(base.x + tw / 2, ty); ctx.lineTo(base.x, ty - th);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = fogged([96, 66, 42], base.depth, pal);
      ctx.fillRect(base.x - wdt * 0.05, base.y - (base.y - top.y) * 0.16, wdt * 0.1, (base.y - top.y) * 0.16);
    });
    const wallTones = [[226, 214, 196], [206, 188, 168], [188, 198, 210], [232, 204, 178], [198, 210, 198]];
    const roofTones = [[150, 74, 58], [110, 82, 70], [84, 96, 116], [166, 96, 66]];
    for (const bd of BUILDINGS) push(bd.x, TOWN.baseY + bd.h / 2, bd.z, 5200, () => {
      const wall = wallTones[Math.floor(bd.hue * wallTones.length) % wallTones.length];
      const roof = roofTones[Math.floor(bd.roof * roofTones.length) % roofTones.length];
      this.drawBox(pal, bd.x, bd.z, bd.w, bd.d, bd.h, wall, roof, true);
      if (bd.spire) {
        const apex = cam.project(bd.x, TOWN.baseY + bd.h + 42, bd.z);
        const l = cam.project(bd.x - bd.w / 2, TOWN.baseY + bd.h, bd.z);
        const r = cam.project(bd.x + bd.w / 2, TOWN.baseY + bd.h, bd.z);
        if (apex && l && r) {
          ctx.fillStyle = fogged([70, 96, 128], apex.depth, pal);
          ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(r.x, r.y); ctx.lineTo(apex.x, apex.y);
          ctx.closePath(); ctx.fill();
        }
      }
    });
    for (const bl of BALLOONS) push(bl.x, bl.y, bl.z, 7000, () => {
      const bobY = bl.y + Math.sin(time * 0.24 + bl.hue * 9) * 9;
      const c = cam.project(bl.x, bobY, bl.z);
      if (!c) return;
      const r = clamp(FOCAL * 26 / c.depth, 2, 90);
      const stripes = ['#e84a4a', '#f5f0e6', '#2f7fd0', '#f5f0e6', '#f2a81d'];
      for (let i = 0; i < stripes.length; i++) {
        ctx.fillStyle = stripes[(i + Math.floor(bl.hue * 5)) % stripes.length];
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, r * (1 - Math.abs(i - 2) * 0.24), r * 1.12, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(60,45,30,0.8)'; ctx.lineWidth = Math.max(1, r * 0.03);
      ctx.beginPath();
      ctx.moveTo(c.x - r * 0.4, c.y + r * 0.95); ctx.lineTo(c.x - r * 0.16, c.y + r * 1.5);
      ctx.moveTo(c.x + r * 0.4, c.y + r * 0.95); ctx.lineTo(c.x + r * 0.16, c.y + r * 1.5);
      ctx.stroke();
      ctx.fillStyle = '#8a5a33';
      ctx.fillRect(c.x - r * 0.2, c.y + r * 1.48, r * 0.4, r * 0.3);
    });
    items.sort((a, b) => b.d - a.d);
    for (const it of items) it.fn();
    void plane;
  }

  drawClouds(pal, time) {
    const { ctx, cam } = this;
    const sorted = CLOUDS
      .map((c) => ({ c, d: Math.hypot(c.x - cam.x, c.z - cam.z) }))
      .filter((o) => o.d < 9000)
      .sort((a, b) => b.d - a.d);
    for (const { c } of sorted) {
      const drift = ((time * 7 + c.seed * 40) % 1200) - 600;
      const p = cam.project(c.x + drift, c.y, c.z);
      if (!p) continue;
      const s = clamp(FOCAL * c.s / p.depth, 4, 430);
      if (p.x < -s * 1.6 || p.x > W + s * 1.6 || p.y < -s || p.y > H + s) continue;
      const alpha = clamp(1.15 - p.depth / 9000, 0.35, 0.92);
      for (let i = 0; i < c.puffs; i++) {
        const off = (i - (c.puffs - 1) / 2) * s * 0.34;
        const lift = Math.sin(c.seed + i * 1.7) * s * 0.07;
        const r = s * (0.30 - Math.abs(i - (c.puffs - 1) / 2) * 0.035);
        ctx.fillStyle = `rgba(226,236,248,${alpha * 0.75})`;
        ctx.beginPath(); ctx.ellipse(p.x + off, p.y - lift + r * 0.24, r, r * 0.52, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.beginPath(); ctx.ellipse(p.x + off, p.y - lift, r, r * 0.56, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    void pal;
  }

  // Soft blob shadow of the aircraft on the ground below it.
  drawPlaneShadow(plane) {
    const { ctx, cam } = this;
    const gy = Math.max(terrainHeight(plane.x, plane.z), 0) + 0.6;
    const p = cam.project(plane.x, gy, plane.z);
    if (!p) return;
    const alt = Math.max(0, plane.y - gy);
    const r = clamp(FOCAL * (11 + alt * 0.05) / p.depth, 2, 130);
    ctx.fillStyle = `rgba(18,30,24,${clamp(0.34 - alt * 0.0006, 0.05, 0.34)})`;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  }

  // Full world pass. `view` = {plane, nextRing, ringRadius, time, palette}
  drawWorld(view) {
    const pal = PALETTES[view.palette] || PALETTES.day;
    this.cam.basis();
    this.drawSky(pal, view.time);
    this.drawTerrain(pal, view.plane.x, view.plane.z);
    this.drawRunway(pal, view.time);
    this.drawProps(pal, view.time, view.plane);
    this.drawPlaneShadow(view.plane);
    // Rings far-to-near so nearer hoops overlap correctly.
    const order = COURSE.map((r, i) => ({ r, i, d: Math.hypot(r.x - this.cam.x, r.z - this.cam.z) }))
      .sort((a, b) => b.d - a.d);
    for (const { r, i } of order) {
      const state = i < view.nextRing ? 'done' : i === view.nextRing ? 'next' : 'todo';
      this.drawRing(pal, r, state, view.ringRadius, view.time);
    }
    this.drawClouds(pal, view.time);
    return pal;
  }
}

export { riverX };

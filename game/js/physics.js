// physics.js — arcade flight model: throttle, pitch/roll/yaw, lift and stall,
// ground roll, ring detection, landing judgement. Units: metres, m/s, radians.

import { COURSE, RUNWAY, terrainHeight } from './world.js';

export const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function newPlane() {
  return {
    x: 0, y: 10.2, z: 430,         // on the runway, facing north (-z)
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, vspeed: 0,
    airborne: false, gearDown: true, crashed: false, landed: false,
    elevator: 0, aileron: 0, rudder: 0, brake: false,
  };
}

// Forward unit vector from heading/pitch (heading 0 = north = -z).
export function forward(p) {
  const cp = Math.cos(p.pitch);
  return { x: Math.sin(p.heading) * cp, y: Math.sin(p.pitch), z: -Math.cos(p.heading) * cp };
}

export const STALL_SPEED = 24;      // m/s, about 47 knots
export const ROTATE_SPEED = 30;
export const MAX_SPEED = 92;        // about 179 knots, flat out

// input: {pitch:-1..1 (pull +), roll:-1..1 (right +), yaw, throttleDelta, brake}
export function stepPlane(p, input, dt, wind) {
  if (p.crashed || p.landed) { p.speed = Math.max(0, p.speed - 14 * dt); return null; }
  p.elevator += (input.pitch - p.elevator) * Math.min(1, dt * 7);
  p.aileron += (input.roll - p.aileron) * Math.min(1, dt * 7);
  p.rudder += (input.yaw - p.rudder) * Math.min(1, dt * 7);
  p.brake = !!input.brake;
  p.throttle = clamp(p.throttle + input.throttleDelta * dt, 0, 1);

  const groundY = Math.max(terrainHeight(p.x, p.z), 0) + 3.2;
  const onRunway = Math.abs(p.x - RUNWAY.x) < RUNWAY.halfWidth + 6 &&
    p.z > RUNWAY.zMin - 40 && p.z < RUNWAY.zMax + 40;

  // --- attitude ------------------------------------------------------------
  const authority = clamp(p.speed / 46, 0.12, 1);           // controls bite with speed
  if (p.airborne) {
    p.roll = clamp(p.roll + p.aileron * 1.9 * authority * dt, -1.25, 1.25);
    if (Math.abs(p.aileron) < 0.05) p.roll -= p.roll * 0.55 * dt;   // gentle self-level
    p.heading += (Math.tan(p.roll) * 9.81 / Math.max(p.speed, 18)) * dt
      + p.rudder * 0.22 * authority * dt;
    p.pitch = clamp(p.pitch + p.elevator * 0.85 * authority * dt, -0.62, 0.55);
    if (Math.abs(p.elevator) < 0.05) p.pitch -= p.pitch * 0.35 * dt;
    // Stall: below flying speed the nose drops and the plane mushes down.
    if (p.speed < STALL_SPEED) p.pitch = clamp(p.pitch - 0.55 * dt, -0.62, 0.55);
  } else {
    p.roll -= p.roll * 6 * dt;
    p.heading += p.rudder * clamp(p.speed / 22, 0, 1) * 0.5 * dt;
    // Rotate only with speed; nose-wheel steering keeps pitch on the ground.
    const target = p.speed > ROTATE_SPEED ? Math.max(0, p.elevator) * 0.30 : 0;
    p.pitch += (target - p.pitch) * Math.min(1, dt * 3.2);
  }

  // --- speed: engine thrust vs drag and gravity along the flight path -----
  const thrust = p.throttle * 15.5;
  const drag = 0.00165 * p.speed * p.speed + (p.gearDown ? 0.35 : 0);
  const gravity = p.airborne ? 9.81 * Math.sin(p.pitch) : 0;
  const rolling = p.airborne ? 0 : 0.55 + (p.brake ? 7.5 : 0);
  p.speed = clamp(p.speed + (thrust - drag - gravity - rolling) * dt, 0, MAX_SPEED + 26);

  // --- move -----------------------------------------------------------------
  const f = forward(p);
  const prevY = p.y;
  p.x += (f.x * p.speed + wind.x) * dt;
  p.z += (f.z * p.speed + wind.z) * dt;
  let climb = f.y * p.speed;
  if (p.airborne && p.speed < STALL_SPEED) climb -= (STALL_SPEED - p.speed) * 0.85;  // sink
  if (p.airborne) climb += Math.max(0, 1 - Math.abs(p.roll)) * 1.1;                 // wing lift trim
  p.y += climb * dt;
  p.vspeed = dt > 0 ? (p.y - prevY) / dt : 0;

  // --- ground contact --------------------------------------------------------
  let event = null;
  if (!p.airborne && p.y > groundY + 1.2 && p.speed > ROTATE_SPEED - 4 && p.pitch > 0.05) {
    p.airborne = true; event = 'takeoff';
  }
  if (p.y <= groundY) {
    const sink = -p.vspeed;
    p.y = groundY;
    if (p.airborne) {
      const gentle = sink < 4.2 && Math.abs(p.roll) < 0.32 && p.pitch > -0.16;
      const aligned = Math.abs(Math.sin(p.heading)) < 0.42;   // roughly along the strip
      if (gentle && onRunway && aligned && p.speed < 62) {
        p.airborne = false; p.pitch = Math.max(0, p.pitch);
        event = sink < 1.6 ? 'landing-smooth' : 'landing';
      } else if (gentle && !onRunway && sink < 2.6 && p.speed < 40) {
        p.airborne = false; event = 'landing-field';
      } else {
        p.crashed = true; event = 'crash';
      }
    } else if (p.speed > 4 && !onRunway && terrainHeight(p.x, p.z) > 26) {
      p.crashed = true; event = 'crash';                      // ran into a hillside
    }
  }
  if (p.airborne && p.y < groundY + 0.4 && p.vspeed <= 0 && p.speed < ROTATE_SPEED) {
    p.y = groundY;                                            // settle back on
  }
  return event;
}

// Did the plane just cross ring `i`'s disc? Returns centre-offset 0..1 or -1.
export function ringCrossing(p, prev, i, radius) {
  const r = COURSE[i];
  const side = (q) => (q.x - r.x) * r.nx + (q.y - r.y) * r.ny + (q.z - r.z) * r.nz;
  const a = side(prev), b = side(p);
  if (a === 0 || Math.sign(a) === Math.sign(b)) return -1;
  const t = a / (a - b);
  const cx = prev.x + (p.x - prev.x) * t, cy = prev.y + (p.y - prev.y) * t, cz = prev.z + (p.z - prev.z) * t;
  const off = Math.hypot(cx - r.x, cy - r.y, cz - r.z);
  return off <= radius ? off / radius : -1;
}

export function headingDeg(p) {
  return ((p.heading / DEG) % 360 + 360) % 360;
}
export function knots(p) { return p.speed * 1.94384; }
export function feet(m) { return m * 3.28084; }

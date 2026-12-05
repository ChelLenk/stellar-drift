// ship.js — the survey ship: thrust, drift, fuel, hull and the nav autopilot.
//
// Flight is Newtonian with a little drag: thrust changes velocity, the ship keeps
// drifting when the engines cut, and turning takes time. Fuel only burns while
// thrusting. The autopilot flies a velocity controller toward a nav target —
// steer the ship so its velocity matches "toward the target, slower as it nears"
// — so a clicked planet is a real route, not a teleport.

import { WORLD_WIDTH, WORLD_HEIGHT } from './galaxy.js';

export const SHIP_THRUST = 150; // px per second squared
export const SHIP_TURN = 3.6; // radians per second
export const SHIP_MAX_SPEED = 290;
export const SHIP_DRAG = 0.22; // per second
export const FUEL_MAX = 100;
export const FUEL_DRAIN = 5; // per second of thrust
export const HULL_MAX = 100;
export const ASTEROID_DAMAGE = 12;
export const INVULNERABLE_SECONDS = 1.5;

/** A fresh ship, parked at the home station, nose up. */
export function createShip(x, y) {
  return {
    x, y, vx: 0, vy: 0,
    angle: -Math.PI / 2,
    fuel: FUEL_MAX,
    hull: HULL_MAX,
    thrusting: false,
    invulnerableUntil: 0,
  };
}

/** Wrap an angle difference to (-PI, PI]. */
export function angleDifference(from, to) {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  return diff;
}

/** Turn `ship` toward `targetAngle` at the turn rate, then report how far off it is. */
function turnToward(ship, targetAngle, dt) {
  const diff = angleDifference(ship.angle, targetAngle);
  const step = Math.max(-SHIP_TURN * dt, Math.min(SHIP_TURN * dt, diff));
  ship.angle += step;
  return angleDifference(ship.angle, targetAngle);
}

/**
 * Autopilot controls for a nav `target` ({x, y}): aim the ship so its velocity
 * chases a desired velocity — toward the target, capped, and shrinking as the
 * target nears — then thrust only while the nose is roughly on that aim.
 */
export function autopilotControls(ship, target, dt) {
  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const dist = Math.hypot(dx, dy);
  const approachSpeed = Math.max(0, Math.min(150, dist * 0.55));
  const wantVx = dist > 1 ? (dx / dist) * approachSpeed : 0;
  const wantVy = dist > 1 ? (dy / dist) * approachSpeed : 0;
  const steerX = wantVx - ship.vx;
  const steerY = wantVy - ship.vy;
  if (Math.hypot(steerX, steerY) < 8) return { left: false, right: false, thrust: false };
  const aim = Math.atan2(steerY, steerX);
  const remaining = turnToward(ship, aim, dt);
  return {
    left: false,
    right: false,
    thrust: Math.abs(remaining) < 0.7 && ship.fuel > 0,
    turned: true,
  };
}

/**
 * Step the ship one frame. `controls` is {left, right, thrust}; when the pilot
 * steers by hand the autopilot has already folded its turning into these.
 * Returns true while the engines burn.
 */
export function updateShip(ship, dt, controls) {
  if (controls.left) ship.angle -= SHIP_TURN * dt;
  if (controls.right) ship.angle += SHIP_TURN * dt;
  ship.thrusting = false;
  if (controls.thrust && ship.fuel > 0) {
    ship.vx += Math.cos(ship.angle) * SHIP_THRUST * dt;
    ship.vy += Math.sin(ship.angle) * SHIP_THRUST * dt;
    ship.fuel = Math.max(0, ship.fuel - FUEL_DRAIN * dt);
    ship.thrusting = true;
  }
  const drag = Math.exp(-SHIP_DRAG * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP_MAX_SPEED) {
    ship.vx = (ship.vx / speed) * SHIP_MAX_SPEED;
    ship.vy = (ship.vy / speed) * SHIP_MAX_SPEED;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  // Soft bounce off the sector edge: the map ends, the ship does not.
  const margin = 30;
  if (ship.x < margin) { ship.x = margin; ship.vx = Math.abs(ship.vx) * 0.5; }
  if (ship.x > WORLD_WIDTH - margin) { ship.x = WORLD_WIDTH - margin; ship.vx = -Math.abs(ship.vx) * 0.5; }
  if (ship.y < margin) { ship.y = margin; ship.vy = Math.abs(ship.vy) * 0.5; }
  if (ship.y > WORLD_HEIGHT - margin) { ship.y = WORLD_HEIGHT - margin; ship.vy = -Math.abs(ship.vy) * 0.5; }
  return ship.thrusting;
}

/** The ship's speed in world units per second. */
export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

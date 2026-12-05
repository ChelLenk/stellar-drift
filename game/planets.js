// planets.js — surveying, resources and refuelling.
//
// A planet is surveyed by holding a slow orbit inside its survey ring: the scan
// fills a progress bar, and a finished survey pays out minerals and survey data
// and writes a discovery to the log. Gas giants and the home station refill fuel;
// the station also patches hull. Signal anomalies scan the same way, faster,
// for bonus data.

import { shipSpeed } from './ship.js';

export const SURVEY_RING = 80; // extra reach past a planet's edge
export const SURVEY_SECONDS = 5; // of slow, in-range scanning to finish a survey
export const SURVEY_MAX_SPEED = 80; // too fast to hold a scan lock
export const ANOMALY_SECONDS = 2.5;
export const ANOMALY_RANGE = 70;
export const STATION_RANGE = 150;
export const STATION_REFUEL = 14; // fuel per second docked at home
export const STATION_REPAIR = 2; // hull per second docked at home
export const GAS_GIANT_REFUEL = 9; // fuel per second scooping a gas giant

/** How far out a planet's survey ring reaches. */
export function surveyRangeOf(planet) {
  return planet.radius + SURVEY_RING;
}

/** The nearest unsurveyed planet whose survey ring the ship is inside, or null. */
export function planetInSurveyRange(ship, planets) {
  let best = null;
  let bestDist = Infinity;
  for (const planet of planets) {
    if (planet.surveyed) continue;
    const dist = Math.hypot(ship.x - planet.x, ship.y - planet.y);
    if (dist < surveyRangeOf(planet) && dist < bestDist) {
      best = planet;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Advance one planet's survey by `dt` seconds while `scanning` is held. When the
 * scan completes, pays out into `resources`, logs the discovery and returns
 * 'done'; while it runs returns 'scanning'; otherwise null. Progress holds when
 * the ship drifts out of range or too fast — it never resets.
 */
export function updateSurvey(planet, dt, scanning, ship, resources, addLog) {
  if (planet.surveyed) return null;
  const speed = shipSpeed(ship);
  if (!scanning || speed > SURVEY_MAX_SPEED) return null;
  planet.surveyProgress += dt / SURVEY_SECONDS;
  if (planet.surveyProgress >= 1) {
    planet.surveyProgress = 1;
    planet.surveyed = true;
    resources.minerals += planet.minerals;
    resources.data += planet.data;
    addLog(`Surveyed ${planet.name} — ${planet.kind}. +${planet.minerals} minerals, +${planet.data} data.`);
    addLog(`${planet.name}: ${planet.note}`);
    return 'done';
  }
  return 'scanning';
}

/** Scan one signal anomaly the same way, for bonus data. Returns 'done' on a find. */
export function updateAnomalyScan(anomaly, dt, scanning, ship, resources, addLog, scanState) {
  if (anomaly.scanned) return null;
  if (!scanning) return null;
  scanState.progress += dt / ANOMALY_SECONDS;
  if (scanState.progress >= 1) {
    anomaly.scanned = true;
    resources.data += anomaly.data;
    addLog(`Signal anomaly resolved. +${anomaly.data} survey data.`);
    addLog(anomaly.note);
    return 'done';
  }
  return 'scanning';
}

/** The nearest unscanned anomaly within scan range of the ship, or null. */
export function anomalyInRange(ship, anomalies) {
  for (const anomaly of anomalies) {
    if (!anomaly.scanned && Math.hypot(ship.x - anomaly.x, ship.y - anomaly.y) < ANOMALY_RANGE) {
      return anomaly;
    }
  }
  return null;
}

/**
 * Fuel (and hull) the ship takes on this frame: docked at the home station, or
 * scooping a fuel-rich planet's clouds while inside its survey ring.
 */
export function refuelTick(ship, sector, dt) {
  let fuel = 0;
  let hull = 0;
  const station = sector.station;
  if (Math.hypot(ship.x - station.x, ship.y - station.y) < STATION_RANGE) {
    fuel += STATION_REFUEL * dt;
    hull += STATION_REPAIR * dt;
  }
  for (const planet of sector.planets) {
    if (!planet.fuelRich) continue;
    if (Math.hypot(ship.x - planet.x, ship.y - planet.y) < surveyRangeOf(planet)) {
      fuel += GAS_GIANT_REFUEL * dt;
    }
  }
  if (fuel > 0) ship.fuel = Math.min(100, ship.fuel + fuel);
  if (hull > 0) ship.hull = Math.min(100, ship.hull + hull);
  return { fuel, hull };
}

/** How many of the sector's planets are surveyed. */
export function surveyedCount(planets) {
  return planets.filter((p) => p.surveyed).length;
}

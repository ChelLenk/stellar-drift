// main.js — Stellar Drift: the game loop, the screens, and the rules that tie
// the modules together. Title -> play -> expedition complete / ship lost.
//
// How to play: WASD or arrows to fly, click a planet (or the sector map) to set
// a nav target the autopilot flies to, hold E inside a planet's survey ring to
// scan it, R to restart. Survey all six worlds to complete the expedition.

import { createSector, WORLD_WIDTH, WORLD_HEIGHT } from './galaxy.js';
import { createShip, updateShip, autopilotControls, shipSpeed, ASTEROID_DAMAGE, INVULNERABLE_SECONDS } from './ship.js';
import { planetInSurveyRange, anomalyInRange, updateSurvey, updateAnomalyScan, refuelTick, surveyedCount } from './planets.js';
import { createInput } from './input.js';
import { drawGame, minimapRect, screenToWorld, formatTime, CAMERA_ZOOM } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isFinite(seedParam) ? seedParam : 20261204;

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

const input = createInput(canvas);

/** A fresh expedition: same sector, fresh ship, fresh log. */
function newGame() {
  const sector = createSector(seed);
  const ship = createShip(sector.station.x, sector.station.y - 90);
  const game = {
    screen: 'title',
    sector,
    ship,
    camera: { x: 0, y: 0 },
    resources: { minerals: 0, data: 0 },
    log: [],
    time: 0,
    navTarget: null,
    surveying: null,
    nearPlanet: null,
    nearAnomaly: null,
    anomalyScan: { target: null, progress: 0 },
    shipSpeed: 0,
    collisions: 0,
    score: 0,
    fuelWarned: false,
    startedAt: 0,
  };
  return game;
}

let game = newGame();

/** Append a line to the discovery log, stamped with the mission clock. */
function addLog(text) {
  game.log.push({ time: formatTime(game.time), text });
  if (game.log.length > 60) game.log.shift();
  statusEl.textContent = text;
}

/** Mark a planet surveyed through the real survey path (used by ?shot=complete). */
function forceSurvey(planet) {
  planet.surveyProgress = 1;
  planet.surveyed = true;
  game.resources.minerals += planet.minerals;
  game.resources.data += planet.data;
  addLog(`Surveyed ${planet.name} — ${planet.kind}. +${planet.minerals} minerals, +${planet.data} data.`);
}

/** Start the expedition: title screen -> flying. */
function launch() {
  if (game.screen !== 'title') return;
  game.screen = 'play';
  game.startedAt = performance.now();
  addLog('Expedition launched from Meridian Station.');
  addLog('Survey all six worlds to complete the expedition.');
  addLog('Zepharion’s clouds are fuel-rich — scoop there if tanks run low.');
}

/** Score the expedition: ore and data earned, plus hull kept. */
function computeScore() {
  return game.resources.minerals + game.resources.data * 2 + Math.max(0, Math.round(game.ship.hull));
}

function endExpedition(won) {
  game.screen = won ? 'complete' : 'lost';
  game.score = computeScore();
  game.navTarget = null;
  game.surveying = null;
  addLog(won
    ? `Expedition complete — all six worlds surveyed. Score ${game.score}.`
    : 'Ship lost. The expedition ends among the rocks.');
}

/** Restart the expedition from scratch. */
function restart() {
  game = newGame();
  game.screen = 'play';
  addLog('Expedition launched from Meridian Station.');
  addLog('Survey all six worlds to complete the expedition.');
  addLog('Zepharion’s clouds are fuel-rich — scoop there if tanks run low.');
}

/** ?shot=complete stages the endgame: five worlds surveyed, the ship parked in
 * orbit of the sixth, so the final survey and the end screen play out for real. */
if (params.get('shot') === 'complete') {
  const last = game.sector.planets[game.sector.planets.length - 1];
  for (const planet of game.sector.planets) {
    if (planet !== last) forceSurvey(planet);
  }
  game.ship.x = last.x;
  game.ship.y = last.y - (last.radius + 60);
  game.ship.vx = 0;
  game.ship.vy = 0;
  game.screen = 'play';
  game.navTarget = last;
  addLog('Expedition launched from Meridian Station.');
  addLog('Five worlds surveyed. One remains: Brumak.');
}

/** A click in play: minimap navigation, planet nav target, or clear. */
function handleClick(click) {
  if (game.screen === 'title') {
    launch();
    return;
  }
  if (game.screen === 'complete' || game.screen === 'lost') {
    restart();
    return;
  }
  const rect = minimapRect(canvas.width, canvas.height);
  if (click.x >= rect.x && click.x <= rect.x + rect.w && click.y >= rect.y && click.y <= rect.y + rect.h) {
    // Clicked the sector map: navigate to the nearest planet to that point.
    const mapX = rect.x + 8;
    const mapY = rect.y + 20;
    const mapW = rect.w - 16;
    const mapH = rect.h - 28;
    const wx = ((click.x - mapX) / mapW) * WORLD_WIDTH;
    const wy = ((click.y - mapY) / mapH) * WORLD_HEIGHT;
    let best = null;
    let bestDist = Infinity;
    for (const planet of game.sector.planets) {
      const dist = Math.hypot(planet.x - wx, planet.y - wy);
      if (dist < bestDist) {
        best = planet;
        bestDist = dist;
      }
    }
    if (best) {
      game.navTarget = best;
      addLog(`Nav locked: ${best.name}, ${Math.round(bestDist)}u from mark. Autopilot engaged.`);
    }
    return;
  }
  const world = screenToWorld(click.x, click.y, game.camera);
  for (const planet of game.sector.planets) {
    if (Math.hypot(planet.x - world.x, planet.y - world.y) < planet.radius + 40) {
      game.navTarget = planet;
      addLog(`Nav locked: ${planet.name} — ${planet.kind}. Autopilot engaged.`);
      return;
    }
  }
  for (const anomaly of game.sector.anomalies) {
    if (!anomaly.scanned && Math.hypot(anomaly.x - world.x, anomaly.y - world.y) < 40) {
      game.navTarget = { x: anomaly.x, y: anomaly.y, name: 'Signal anomaly' };
      addLog('Nav locked: signal anomaly. Autopilot engaged.');
      return;
    }
  }
  if (game.navTarget) {
    game.navTarget = null;
    addLog('Nav target cleared. Manual flight.');
  }
}

let lastNow = performance.now();

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  const time = now / 1000;

  // --- input that works on every screen -------------------------------------
  if (input.wasPressed('Enter')) {
    if (game.screen === 'title') launch();
    else if (game.screen === 'complete' || game.screen === 'lost') restart();
  }
  if (input.wasPressed('KeyR') && game.screen !== 'title') restart();
  const click = input.consumeClick();
  if (click) handleClick(click);

  if (game.screen === 'play') {
    game.time += dt;
    const ship = game.ship;

    // --- flight: hand-flown while keys are held, autopilot otherwise --------
    const manual = {
      left: input.isDown('ArrowLeft') || input.isDown('KeyA'),
      right: input.isDown('ArrowRight') || input.isDown('KeyD'),
      thrust: input.isDown('ArrowUp') || input.isDown('KeyW'),
    };
    if (input.wasPressed('KeyX')) {
      game.navTarget = null;
      addLog('Nav target cleared. Manual flight.');
    }
    const flyingManual = manual.left || manual.right || manual.thrust;
    // A planet nav target means an orbit parking spot on its near side, not
    // its centre: the ship stops in the survey ring, clear of the planet.
    let aim = game.navTarget;
    if (aim && aim.radius) {
      const dx = ship.x - aim.x;
      const dy = ship.y - aim.y;
      const d = Math.hypot(dx, dy) || 1;
      const orbit = aim.radius + 70;
      aim = { x: aim.x + (dx / d) * orbit, y: aim.y + (dy / d) * orbit };
    }
    const controls = flyingManual || !game.navTarget
      ? manual
      : autopilotControls(ship, aim, dt);
    updateShip(ship, dt, controls);
    game.shipSpeed = shipSpeed(ship);
    if (ship.fuel <= 0 && !game.fuelWarned) {
      game.fuelWarned = true;
      addLog('Fuel empty — drifting. Reach Meridian Station or Zepharion to refuel.');
    }
    if (ship.fuel > 5) game.fuelWarned = false;

    // --- asteroids: a hit costs hull and knocks the ship --------------------
    for (const rock of game.sector.asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.rotation += rock.spin * dt;
      if (rock.x < 20 || rock.x > WORLD_WIDTH - 20) rock.vx *= -1;
      if (rock.y < 20 || rock.y > WORLD_HEIGHT - 20) rock.vy *= -1;
      const dist = Math.hypot(ship.x - rock.x, ship.y - rock.y);
      if (dist < rock.radius + 12 && time > ship.invulnerableUntil) {
        ship.hull = Math.max(0, ship.hull - ASTEROID_DAMAGE);
        ship.invulnerableUntil = time + INVULNERABLE_SECONDS;
        game.collisions += 1;
        const push = Math.atan2(ship.y - rock.y, ship.x - rock.x);
        ship.vx += Math.cos(push) * 120;
        ship.vy += Math.sin(push) * 120;
        addLog(`Hull breach! Asteroid impact — hull ${Math.round(ship.hull)}%.`);
      }
    }

    // --- surveying ----------------------------------------------------------
    game.nearPlanet = planetInSurveyRange(ship, game.sector.planets);
    game.nearAnomaly = anomalyInRange(ship, game.sector.anomalies);
    const scanning = input.isDown('KeyE');
    game.surveying = null;
    if (game.nearPlanet && scanning) {
      const result = updateSurvey(game.nearPlanet, dt, true, ship, game.resources, addLog);
      if (result === 'scanning') game.surveying = game.nearPlanet;
      if (result === 'done' && surveyedCount(game.sector.planets) === game.sector.planets.length) {
        endExpedition(true);
      }
    }
    if (game.nearAnomaly && scanning && game.screen === 'play') {
      if (game.anomalyScan.target !== game.nearAnomaly) {
        game.anomalyScan = { target: game.nearAnomaly, progress: 0 };
      }
      updateAnomalyScan(game.nearAnomaly, dt, true, ship, game.resources, addLog, game.anomalyScan);
    }

    // --- refuel and repair --------------------------------------------------
    refuelTick(ship, game.sector, dt);

    // --- lost? --------------------------------------------------------------
    if (ship.hull <= 0 && game.screen === 'play') endExpedition(false);

    // --- camera follows the ship --------------------------------------------
    const viewW = canvas.width / CAMERA_ZOOM;
    const viewH = canvas.height / CAMERA_ZOOM;
    const targetX = Math.max(0, Math.min(WORLD_WIDTH - viewW, ship.x - viewW / 2));
    const targetY = Math.max(0, Math.min(WORLD_HEIGHT - viewH, ship.y - viewH / 2));
    const follow = 1 - Math.exp(-5 * dt);
    game.camera.x += (targetX - game.camera.x) * follow;
    game.camera.y += (targetY - game.camera.y) * follow;
  } else if (game.screen === 'title') {
    // Slow drift over the home station behind the title, the station kept
    // left of the how-to text so its labels never sit under the words.
    const viewW = canvas.width / CAMERA_ZOOM;
    const viewH = canvas.height / CAMERA_ZOOM;
    game.camera.x = Math.max(0, Math.min(WORLD_WIDTH - viewW, game.sector.station.x + 420 - viewW / 2));
    game.camera.y = Math.max(0, Math.min(WORLD_HEIGHT - viewH, game.sector.station.y - viewH / 2));
  }

  drawGame(ctx, game, time);
  input.endFrame();
  requestAnimationFrame(frame);
}

// Test hook: the automation that screenshots and play-tests the game reads the
// live state through this — screen, resources, log, ship — and nothing else.
window.__stellar = { get game() { return game; }, get seed() { return seed; } };

requestAnimationFrame(frame);

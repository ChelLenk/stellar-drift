// render.js — everything the player sees: the star map, the ship, the HUD,
// the discovery log, and the title and end screens. All drawing is plain
// canvas 2D, no images; planets get their surfaces from their own seeds.

import { WORLD_WIDTH, WORLD_HEIGHT, mulberry32 } from './galaxy.js';
import { surveyRangeOf } from './planets.js';
import { FUEL_MAX, HULL_MAX } from './ship.js';

export const CAMERA_ZOOM = 0.85;

const FONT = 'ui-monospace, Menlo, Consolas, monospace';
const INK = '#cfefff';
const DIM = '#8fb8cc';
const CYAN = '#35d0ff';
const GOLD = '#ffd166';
const RED = '#ff5d5d';
const PANEL = 'rgba(6, 18, 34, 0.95)';
const PANEL_LINE = 'rgba(53, 208, 255, 0.45)';

/** The minimap's rectangle for a canvas of `width` x `height`. Shared with main.js. */
export function minimapRect(width, height) {
  return { x: width - 244, y: 16, w: 228, h: 158 };
}

/** Canvas pixels -> world units, through the camera. */
export function screenToWorld(px, py, camera) {
  return {
    x: camera.x + px / CAMERA_ZOOM,
    y: camera.y + py / CAMERA_ZOOM,
  };
}

/** World units -> canvas pixels, through the camera. */
export function worldToScreen(wx, wy, camera) {
  return {
    x: (wx - camera.x) * CAMERA_ZOOM,
    y: (wy - camera.y) * CAMERA_ZOOM,
  };
}

/** MM:SS for the mission clock. */
export function formatTime(seconds) {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
}

function bar(ctx, x, y, w, h, fraction, fill, label) {
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, fraction)) * w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  if (label) {
    ctx.fillStyle = '#06121f';
    ctx.font = `bold 10px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 5, y + h / 2 + 0.5);
  }
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line === '' ? word : `${line} ${word}`;
    if (ctx.measureText(trial).width > maxWidth && line !== '') {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

// ---------------------------------------------------------------- the world

function drawNebula(ctx, camera, time) {
  const blobs = [
    { x: 500, y: 400, r: 620, color: 'rgba(88, 60, 180, 0.20)' },
    { x: 2100, y: 1300, r: 700, color: 'rgba(20, 120, 140, 0.18)' },
    { x: 1300, y: 900, r: 500, color: 'rgba(180, 60, 120, 0.10)' },
    { x: 2200, y: 300, r: 420, color: 'rgba(40, 80, 200, 0.14)' },
  ];
  for (const blob of blobs) {
    const s = worldToScreen(blob.x, blob.y, camera);
    const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, blob.r * CAMERA_ZOOM);
    grad.addColorStop(0, blob.color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(s.x - blob.r * CAMERA_ZOOM, s.y - blob.r * CAMERA_ZOOM, blob.r * 2 * CAMERA_ZOOM, blob.r * 2 * CAMERA_ZOOM);
  }
}

function drawStars(ctx, camera, stars, time) {
  for (const star of stars) {
    const sx = (star.x - camera.x * star.parallax) * CAMERA_ZOOM;
    const sy = (star.y - camera.y * star.parallax) * CAMERA_ZOOM;
    if (sx < -4 || sy < -4 || sx > ctx.canvas.width + 4 || sy > ctx.canvas.height + 4) continue;
    const twinkle = 0.75 + 0.25 * Math.sin(time * 1.5 + star.twinkle);
    ctx.globalAlpha = star.alpha * twinkle;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, star.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlanet(ctx, camera, planet, time, isTarget, shipNear) {
  const s = worldToScreen(planet.x, planet.y, camera);
  const r = planet.radius * CAMERA_ZOOM;
  // Atmosphere glow.
  const glow = ctx.createRadialGradient(s.x, s.y, r * 0.8, s.x, s.y, r * 1.45);
  glow.addColorStop(0, planet.colors[0] + '44');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 1.45, 0, Math.PI * 2);
  ctx.fill();
  // Body, lit from the top-left.
  const body = ctx.createRadialGradient(s.x - r * 0.35, s.y - r * 0.35, r * 0.1, s.x, s.y, r);
  body.addColorStop(0, planet.colors[2]);
  body.addColorStop(0.55, planet.colors[0]);
  body.addColorStop(1, planet.colors[1]);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
  ctx.fill();
  // Surface detail from the planet's own seed: bands for gas giants, craters else.
  ctx.save();
  ctx.beginPath();
  ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
  ctx.clip();
  const rng = mulberry32(planet.surfaceSeed);
  if (planet.kind === 'Gas giant') {
    for (let i = 0; i < 7; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.16)';
      const bandY = s.y - r + (i * 2 * r) / 7 + rng() * 4;
      ctx.fillRect(s.x - r, bandY, r * 2, r / 5);
    }
  } else {
    for (let i = 0; i < 9; i += 1) {
      const cx = s.x + (rng() - 0.5) * r * 1.5;
      const cy = s.y + (rng() - 0.5) * r * 1.5;
      const cr = r * (0.08 + rng() * 0.14);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Night side.
  const night = ctx.createLinearGradient(s.x - r, s.y - r, s.x + r, s.y + r);
  night.addColorStop(0, 'rgba(0,0,0,0)');
  night.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = night;
  ctx.fillRect(s.x - r, s.y - r, r * 2, r * 2);
  ctx.restore();
  // Survey ring while the ship is in range, and a gold ring once surveyed.
  if (shipNear || isTarget) {
    ctx.strokeStyle = planet.surveyed ? GOLD : CYAN;
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(s.x, s.y, surveyRangeOf(planet) * CAMERA_ZOOM, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (planet.surveyed) {
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r + 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Name and kind.
  ctx.font = `bold 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = planet.surveyed ? GOLD : INK;
  ctx.fillText(planet.name.toUpperCase(), s.x, s.y - r - 8);
  ctx.font = `10px ${FONT}`;
  ctx.fillStyle = DIM;
  const tag = planet.surveyed ? 'SURVEYED ✓' : planet.kind;
  ctx.fillText(tag, s.x, s.y - r - 26);
  return { x: s.x, y: s.y, r };
}

function drawStation(ctx, camera, station, time) {
  const s = worldToScreen(station.x, station.y, camera);
  const r = station.radius * CAMERA_ZOOM;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(time * 0.15);
  ctx.strokeStyle = '#9fd8ef';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i += 1) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#d9f2ff';
  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  // Blinking dock light.
  if (Math.sin(time * 4) > 0) {
    ctx.fillStyle = '#7dff9a';
    ctx.beginPath();
    ctx.arc(s.x + r * 0.8, s.y - r * 0.8, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = `bold 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = INK;
  ctx.fillText('MERIDIAN STATION', s.x, s.y - r - 8);
  ctx.font = `10px ${FONT}`;
  ctx.fillStyle = DIM;
  ctx.fillText('HOME · REFUEL · REPAIR', s.x, s.y + r + 16);
}

function drawAsteroid(ctx, camera, rock, time) {
  const s = worldToScreen(rock.x, rock.y, camera);
  const r = rock.radius * CAMERA_ZOOM;
  if (s.x < -r - 10 || s.y < -r - 10 || s.x > ctx.canvas.width + r + 10 || s.y > ctx.canvas.height + r + 10) return;
  const rng = mulberry32(rock.shapeSeed);
  const points = [];
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * Math.PI * 2;
    const rr = r * (0.72 + rng() * 0.5);
    points.push([Math.cos(angle) * rr, Math.sin(angle) * rr]);
  }
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(rock.rotation + time * rock.spin);
  ctx.fillStyle = '#6b6258';
  ctx.strokeStyle = '#3d3831';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.arc(-r * 0.2, -r * 0.25, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAnomaly(ctx, camera, anomaly, time, showLabel) {
  const s = worldToScreen(anomaly.x, anomaly.y, camera);
  if (anomaly.scanned) return;
  const pulse = (time % 2) / 2;
  ctx.strokeStyle = `rgba(190, 130, 255, ${1 - pulse})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(s.x, s.y, 8 + pulse * 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(time * 0.8);
  ctx.strokeStyle = '#be82ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(7, 0);
  ctx.lineTo(0, 9);
  ctx.lineTo(-7, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
  if (showLabel) {
    ctx.font = `10px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#d9b8ff';
    ctx.fillText('SIGNAL', s.x, s.y - 14);
  }
}

function drawShip(ctx, camera, ship, time) {
  const s = worldToScreen(ship.x, ship.y, camera);
  // Brief blink while invulnerable after a hit.
  if (time < ship.invulnerableUntil && Math.floor(time * 12) % 2 === 0) return;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(ship.angle);
  if (ship.thrusting) {
    const flicker = 12 + Math.random() * 8;
    ctx.fillStyle = '#ff9a3c';
    ctx.beginPath();
    ctx.moveTo(-10, 5);
    ctx.lineTo(-10 - flicker, 0);
    ctx.lineTo(-10, -5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#e8f6ff';
  ctx.strokeStyle = '#35d0ff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-10, 8);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-10, -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#35d0ff';
  ctx.beginPath();
  ctx.arc(4, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawNavLine(ctx, camera, ship, target) {
  const from = worldToScreen(ship.x, ship.y, camera);
  const to = worldToScreen(target.x, target.y, camera);
  ctx.strokeStyle = 'rgba(53, 208, 255, 0.6)';
  ctx.setLineDash([8, 8]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.setLineDash([]);
  const dist = Math.hypot(target.x - ship.x, target.y - ship.y);
  ctx.font = `11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = CYAN;
  ctx.fillText(`${Math.round(dist)}u`, (from.x + to.x) / 2, (from.y + to.y) / 2 - 6);
  // Rotating brackets on the target.
  ctx.save();
  ctx.translate(to.x, to.y);
  ctx.rotate(performance.now() / 900);
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i += 1) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(8, -26);
    ctx.lineTo(8, -18);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEdgeIndicators(ctx, camera, planets, ship) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const margin = 46;
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const planet of planets) {
    const s = worldToScreen(planet.x, planet.y, camera);
    if (s.x > -20 && s.x < w + 20 && s.y > -20 && s.y < h + 20) continue;
    const cx = w / 2;
    const cy = h / 2;
    const dx = s.x - cx;
    const dy = s.y - cy;
    const scale = Math.min(
      (cx - margin) / Math.abs(dx || 1),
      (cy - margin) / Math.abs(dy || 1),
    );
    const ex = cx + dx * Math.min(1, scale);
    let ey = cy + dy * Math.min(1, scale);
    // Keep bottom-centre indicators clear of the survey bar.
    if (ey > h - 100 && ex > w / 2 - 260 && ex < w / 2 + 260) ey = h - 100;
    const angle = Math.atan2(dy, dx);
    const dist = Math.hypot(planet.x - ship.x, planet.y - ship.y);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(angle);
    ctx.fillStyle = planet.surveyed ? GOLD : CYAN;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-6, 7);
    ctx.lineTo(-6, -7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = planet.surveyed ? GOLD : INK;
    ctx.fillText(`${planet.name} ${Math.round(dist)}u`, ex + 14, ey);
  }
}

// ---------------------------------------------------------------- the HUD

function drawResourcePanel(ctx, game) {
  const w = ctx.canvas.width;
  const x = 16;
  const y = 16;
  const pw = 308;
  const ph = 186;
  panel(ctx, x, y, pw, ph);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillText('STELLAR DRIFT', x + 12, y + 22);
  ctx.fillStyle = DIM;
  ctx.font = `10px ${FONT}`;
  ctx.fillText('SECTOR KESTREL · SURVEY EXPEDITION', x + 12, y + 38);
  const lx = x + 12;
  let rowY = y + 56;
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = game.ship.fuel < 20 ? RED : INK;
  ctx.fillText('FUEL', lx, rowY);
  bar(ctx, lx + 52, rowY - 10, 150, 12, game.ship.fuel / FUEL_MAX, game.ship.fuel < 20 ? RED : '#ffb347', `${Math.round(game.ship.fuel)}`);
  ctx.fillStyle = DIM;
  ctx.font = `10px ${FONT}`;
  ctx.fillText(game.ship.fuel <= 0 ? 'EMPTY' : game.ship.fuel < 20 ? 'LOW!' : '', lx + 210, rowY);
  rowY += 24;
  ctx.fillStyle = INK;
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillText('HULL', lx, rowY);
  bar(ctx, lx + 52, rowY - 10, 150, 12, game.ship.hull / HULL_MAX, game.ship.hull < 30 ? RED : '#7dff9a', `${Math.round(game.ship.hull)}`);
  rowY += 26;
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = INK;
  ctx.fillText(`MINERALS  ${game.resources.minerals}`, lx, rowY);
  ctx.fillText(`DATA       ${game.resources.data}`, lx + 150, rowY);
  rowY += 24;
  const surveyed = game.sector.planets.filter((p) => p.surveyed).length;
  const total = game.sector.planets.length;
  const pct = Math.round((surveyed / total) * 100);
  ctx.fillStyle = INK;
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText(`SURVEYED ${surveyed}/${total}  ·  ${pct}%`, lx, rowY);
  bar(ctx, lx, rowY + 8, pw - 24, 8, surveyed / total, GOLD, '');
  ctx.fillStyle = DIM;
  ctx.font = `10px ${FONT}`;
  ctx.fillText(`MISSION TIME ${formatTime(game.time)}`, lx, rowY + 32);
  if (w > 900) {
    ctx.fillText('CLICK A PLANET TO SET NAV · E TO SURVEY', x + 12, y + ph - 10);
  }
}

function drawMinimap(ctx, game) {
  const rect = minimapRect(ctx.canvas.width, ctx.canvas.height);
  panel(ctx, rect.x, rect.y, rect.w, rect.h);
  ctx.fillStyle = INK;
  ctx.font = `bold 10px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('SECTOR MAP — CLICK TO NAVIGATE', rect.x + 8, rect.y + 14);
  const mapX = rect.x + 8;
  const mapY = rect.y + 20;
  const mapW = rect.w - 16;
  const mapH = rect.h - 28;
  const sx = mapW / WORLD_WIDTH;
  const sy = mapH / WORLD_HEIGHT;
  ctx.fillStyle = 'rgba(10, 24, 48, 0.9)';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = 'rgba(53, 208, 255, 0.25)';
  ctx.strokeRect(mapX + 0.5, mapY + 0.5, mapW - 1, mapH - 1);
  const dot = (wx, wy) => ({ x: mapX + wx * sx, y: mapY + wy * sy });
  // Camera viewport.
  const vw = (ctx.canvas.width / CAMERA_ZOOM) * sx;
  const vh = (ctx.canvas.height / CAMERA_ZOOM) * sy;
  ctx.strokeStyle = 'rgba(207, 239, 255, 0.5)';
  ctx.strokeRect(mapX + game.camera.x * sx, mapY + game.camera.y * sy, vw, vh);
  // Station.
  const st = dot(game.sector.station.x, game.sector.station.y);
  ctx.fillStyle = '#9fd8ef';
  ctx.fillRect(st.x - 3, st.y - 3, 6, 6);
  // Planets.
  for (const planet of game.sector.planets) {
    const p = dot(planet.x, planet.y);
    ctx.fillStyle = planet.colors[0];
    ctx.beginPath();
    ctx.arc(p.x, p.y, planet.surveyed ? 4 : 5, 0, Math.PI * 2);
    ctx.fill();
    if (planet.surveyed) {
      ctx.strokeStyle = GOLD;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (game.navTarget === planet) {
      ctx.strokeStyle = CYAN;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // Anomalies.
  for (const anomaly of game.sector.anomalies) {
    if (anomaly.scanned) continue;
    const p = dot(anomaly.x, anomaly.y);
    ctx.fillStyle = '#be82ff';
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  // The ship.
  const ship = dot(game.ship.x, game.ship.y);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(ship.x, ship.y - 5);
  ctx.lineTo(ship.x + 4, ship.y + 4);
  ctx.lineTo(ship.x - 4, ship.y + 4);
  ctx.closePath();
  ctx.fill();
}

function drawLogPanel(ctx, game) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const rect = minimapRect(w, h);
  const x = rect.x;
  const y = rect.y + rect.h + 12;
  const pw = rect.w;
  const ph = Math.min(300, h - y - 16);
  if (ph < 90) return;
  panel(ctx, x, y, pw, ph);
  ctx.fillStyle = INK;
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('DISCOVERY LOG', x + 10, y + 18);
  ctx.strokeStyle = PANEL_LINE;
  ctx.beginPath();
  ctx.moveTo(x + 10, y + 24);
  ctx.lineTo(x + pw - 10, y + 24);
  ctx.stroke();
  ctx.font = `11px ${FONT}`;
  const maxWidth = pw - 20;
  const lineHeight = 15;
  const lines = [];
  for (const entry of game.log) {
    // Lines start after the timestamp column, so wrap to what is left.
    const wrapped = wrapText(ctx, entry.text, maxWidth - 52);
    lines.push({ time: entry.time, text: wrapped[0], first: true, last: entry === game.log[game.log.length - 1] });
    for (const extra of wrapped.slice(1)) lines.push({ time: '', text: extra, first: false, last: false });
  }
  const visible = lines.slice(Math.max(0, lines.length - Math.floor((ph - 34) / lineHeight)));
  let ly = y + 42;
  for (const line of visible) {
    ctx.fillStyle = line.last ? GOLD : DIM;
    if (line.first && line.time) {
      ctx.fillText(line.time, x + 10, ly);
      ctx.fillStyle = line.last ? INK : '#a9c6d4';
      ctx.fillText(line.text, x + 52, ly);
    } else {
      ctx.fillStyle = line.last ? INK : '#a9c6d4';
      ctx.fillText(line.text, x + 52, ly);
    }
    ly += lineHeight;
  }
}

function drawSurveyBar(ctx, game) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const bw = 420;
  const bx = (w - bw) / 2;
  const by = h - 64;
  if (game.surveying) {
    const planet = game.surveying;
    panel(ctx, bx, by - 8, bw, 46);
    ctx.fillStyle = INK;
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`SURVEYING ${planet.name.toUpperCase()} — HOLD POSITION`, bx + 12, by + 12);
    bar(ctx, bx + 12, by + 20, bw - 24, 10, planet.surveyProgress, CYAN, `${Math.round(planet.surveyProgress * 100)}%`);
    return;
  }
  if (game.nearPlanet && !game.nearPlanet.surveyed) {
    const planet = game.nearPlanet;
    const tooFast = game.shipSpeed > 80;
    panel(ctx, bx, by - 8, bw, 46);
    ctx.fillStyle = tooFast ? RED : GOLD;
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(
      tooFast ? 'TOO FAST — CUT THRUST TO HOLD A SCAN LOCK' : `IN ORBIT OF ${planet.name.toUpperCase()} — PRESS E TO SURVEY`,
      bx + bw / 2, by + 12,
    );
    ctx.fillStyle = DIM;
    ctx.font = `11px ${FONT}`;
    ctx.fillText(`${planet.kind} · +${planet.minerals} minerals · +${planet.data} data${planet.fuelRich ? ' · FUEL-RICH' : ''}`, bx + bw / 2, by + 30);
  } else if (game.nearAnomaly) {
    panel(ctx, bx, by - 8, bw, 46);
    ctx.fillStyle = '#d9b8ff';
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('SIGNAL ANOMALY IN RANGE — PRESS E TO SCAN', bx + bw / 2, by + 12);
    ctx.fillStyle = DIM;
    ctx.font = `11px ${FONT}`;
    ctx.fillText('Unknown transmission · +15 survey data', bx + bw / 2, by + 30);
  }
}

function drawTargetBanner(ctx, game) {
  if (!game.navTarget || game.screen !== 'play') return;
  const w = ctx.canvas.width;
  const dist = Math.hypot(game.navTarget.x - game.ship.x, game.navTarget.y - game.ship.y);
  const text = `NAV → ${game.navTarget.name.toUpperCase()} · ${Math.round(dist)}u · AUTOPILOT ENGAGED`;
  ctx.font = `bold 12px ${FONT}`;
  const tw = ctx.measureText(text).width + 24;
  panel(ctx, (w - tw) / 2, 16, tw, 28);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, 31);
}

// ---------------------------------------------------------------- screens

function drawTitle(ctx, game, time) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(3, 8, 18, 0.82)';
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GOLD;
  ctx.font = `10px ${FONT}`;
  ctx.fillText('A SURVEY EXPEDITION IN SECTOR KESTREL', cx, h * 0.16);
  ctx.fillStyle = INK;
  ctx.font = `bold ${Math.min(72, w / 14)}px ${FONT}`;
  ctx.fillText('STELLAR DRIFT', cx, h * 0.16 + 78);
  ctx.fillStyle = DIM;
  ctx.font = `14px ${FONT}`;
  ctx.fillText('Six worlds. One small ship. A hold full of questions.', cx, h * 0.16 + 108);
  const lines = [
    'Survey all six planets to complete the expedition.',
    'Fly with WASD or the arrow keys — thrust, turn, drift.',
    'Click a planet (or the sector map) to set it as your nav target;',
    'the autopilot flies the route while you watch the stars.',
    'Hold E inside a planet’s survey ring to scan it. Slow down first:',
    'a scan lock needs you under 80 u/s.',
    'Fuel burns when you thrust. Refuel at Meridian Station,',
    'or scoop Zepharion’s clouds. Dodge the asteroids — hull is precious.',
  ];
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = '#d7ecf7';
  let y = h * 0.16 + 150;
  for (const line of lines) {
    ctx.fillText(line, cx, y);
    y += 22;
  }
  const blink = Math.sin(time * 3) > -0.2;
  if (blink) {
    ctx.fillStyle = CYAN;
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText('— CLICK OR PRESS ENTER TO LAUNCH —', cx, y + 34);
  }
  ctx.fillStyle = DIM;
  ctx.font = `11px ${FONT}`;
  ctx.fillText('R restarts an expedition · E surveys · X clears the nav target', cx, h - 28);
}

function drawEnd(ctx, game) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(3, 8, 18, 0.78)';
  ctx.fillRect(0, 0, w, h);
  const pw = 520;
  const ph = 380;
  const px = (w - pw) / 2;
  const py = (h - ph) / 2;
  panel(ctx, px, py, pw, ph);
  const complete = game.screen === 'complete';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = complete ? GOLD : RED;
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(complete ? 'EXPEDITION COMPLETE' : 'SHIP LOST', w / 2, py + 58);
  ctx.fillStyle = INK;
  ctx.font = `14px ${FONT}`;
  ctx.fillText(
    complete
      ? 'All six worlds surveyed. Sector Kestrel is on the charts.'
      : 'The hull gave out among the rocks. The survey data is gone with her.',
    w / 2, py + 86,
  );
  const rows = [
    ['MISSION TIME', formatTime(game.time)],
    ['WORLDS SURVEYED', `${game.sector.planets.filter((p) => p.surveyed).length} / ${game.sector.planets.length}`],
    ['MINERALS', String(game.resources.minerals)],
    ['SURVEY DATA', String(game.resources.data)],
    ['HULL REMAINING', `${Math.round(game.ship.hull)}%`],
    ['ASTEROID HITS', String(game.collisions)],
    ['EXPEDITION SCORE', String(game.score)],
  ];
  ctx.font = `13px ${FONT}`;
  let y = py + 128;
  for (const [label, value] of rows) {
    ctx.fillStyle = DIM;
    ctx.textAlign = 'left';
    ctx.fillText(label, px + 60, y);
    ctx.fillStyle = INK;
    ctx.textAlign = 'right';
    ctx.fillText(value, px + pw - 60, y);
    y += 26;
  }
  ctx.fillStyle = CYAN;
  ctx.font = `bold 14px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('— PRESS R OR CLICK TO FLY AGAIN —', w / 2, py + ph - 24);
}

// ---------------------------------------------------------------- entry point

/**
 * Draw one frame. `game` carries the sector, ship, resources, log, camera,
 * screen and survey state; `time` is seconds since the page loaded.
 */
export function drawGame(ctx, game, time) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.fillStyle = '#040814';
  ctx.fillRect(0, 0, w, h);
  drawNebula(ctx, game.camera, time);
  drawStars(ctx, game.camera, game.sector.stars, time);
  for (const anomaly of game.sector.anomalies) drawAnomaly(ctx, game.camera, anomaly, time, game.screen === 'play');
  drawStation(ctx, game.camera, game.sector.station, time);
  for (const planet of game.sector.planets) {
    const near = game.nearPlanet === planet;
    drawPlanet(ctx, game.camera, planet, time, game.navTarget === planet, near);
  }
  for (const rock of game.sector.asteroids) drawAsteroid(ctx, game.camera, rock, time);
  if (game.navTarget && game.screen === 'play') drawNavLine(ctx, game.camera, game.ship, game.navTarget);
  if (game.screen !== 'title') drawShip(ctx, game.camera, game.ship, time);
  if (game.screen === 'play') {
    drawEdgeIndicators(ctx, game.camera, game.sector.planets, game.ship);
    drawResourcePanel(ctx, game);
    drawMinimap(ctx, game);
    drawLogPanel(ctx, game);
    drawSurveyBar(ctx, game);
    drawTargetBanner(ctx, game);
  }
  if (game.screen === 'title') drawTitle(ctx, game, time);
  if (game.screen === 'complete' || game.screen === 'lost') drawEnd(ctx, game);
}

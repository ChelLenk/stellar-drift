// input.js — keyboard and mouse, as one small state object.
//
// Keys are read by code (ArrowUp, KeyW, ...); mouse clicks are queued and
// consumed once by the game loop so a click never fires twice. The canvas
// reports clicks in screen pixels; the game translates them to world space.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, inside: false };
  let click = null;

  function onKeyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) pressed.add(event.code);
    keys.add(event.code);
  }
  function onKeyUp(event) {
    keys.delete(event.code);
  }
  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.inside = true;
  }
  function onClick(event) {
    const rect = canvas.getBoundingClientRect();
    click = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function onBlur() {
    keys.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('click', onClick);

  return {
    /** True while the key is held. */
    isDown(code) {
      return keys.has(code);
    },
    /** True only on the frame the key went down. */
    wasPressed(code) {
      return pressed.has(code);
    },
    /** The mouse position in canvas pixels. */
    mouse,
    /** The queued click, if any — take it and it is gone. */
    consumeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    /** Call at the end of each frame: edge-triggered presses clear. */
    endFrame() {
      pressed.clear();
    },
  };
}

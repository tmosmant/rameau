const threshold = 6;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function bindTouchNavigation(viewport, { pan, zoom }) {
  const pointers = new Map();
  let dragged = false;

  function beginDrag() {
    dragged = true;
    viewport.classList.add('dragging');
    for (const id of pointers.keys()) viewport.setPointerCapture(id);
  }

  viewport.addEventListener('pointerdown', event => {
    if (!pointers.size) dragged = false;
    if (event.pointerType !== 'touch' ||
        event.target.closest('.profile-content, .profile-actions, .zoom, .legend, .ancestor-bar, .search-wrap')) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) beginDrag();
  });

  viewport.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const point = { x: event.clientX, y: event.clientY };
    if (pointers.size === 1) {
      if (!dragged && distance(previous, point) < threshold) return;
      if (!dragged) beginDrag();
      pan(point.x - previous.x, point.y - previous.y);
    } else {
      const pair = [...pointers].slice(0, 2);
      const other = pair.find(([id]) => id !== event.pointerId)?.[1];
      if (other && pair.some(([id]) => id === event.pointerId)) {
        const before = midpoint(previous, other);
        const after = midpoint(point, other);
        const scale = Math.max(1, distance(point, other)) / Math.max(1, distance(previous, other));
        zoom(scale, before.x, before.y);
        pan(after.x - before.x, after.y - before.y);
      }
    }
    pointers.set(event.pointerId, point);
  });

  function end(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (!pointers.size) viewport.classList.remove('dragging');
  }

  viewport.addEventListener('pointerup', end);
  viewport.addEventListener('pointercancel', end);
  viewport.addEventListener('lostpointercapture', event => {
    if (event.target === viewport) end(event);
  });
  viewport.addEventListener('click', event => {
    if (dragged && event.detail > 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, { capture: true });

  return { get active() { return pointers.size > 0; } };
}

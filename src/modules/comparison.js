export function initComparison() {
  const frame = document.querySelector('.comparison__frame');
  const range = frame.querySelector('input[type="range"]');
  let gesture;

  function update() {
    const value = Number(range.value);
    frame.style.setProperty('--split', `${value}%`);
    frame.style.setProperty('--split-inverse', `${100 - value}%`);
    range.setAttribute('aria-valuetext', `${value}% antes, ${100 - value}% depois`);
  }

  function updateFromPointer(clientX) {
    const { left, width } = frame.getBoundingClientRect();
    range.value = Math.round((clientX - left) / width * 100);
    update();
  }

  range.addEventListener('input', update);
  frame.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    const immediate = event.pointerType !== 'touch';
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: immediate };
    frame.setPointerCapture(event.pointerId);
    if (immediate) {
      range.focus({ preventScroll: true });
      updateFromPointer(event.clientX);
    }
  });

  frame.addEventListener('pointermove', (event) => {
    if (gesture?.id !== event.pointerId) return;
    if (!gesture.dragging) {
      const dx = Math.abs(event.clientX - gesture.x);
      const dy = Math.abs(event.clientY - gesture.y);
      gesture.dragging = dx > 6 && dx > dy;
    }
    if (gesture.dragging) updateFromPointer(event.clientX);
  });

  frame.addEventListener('pointerup', (event) => {
    if (gesture?.id !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
    if (gesture.dragging || distance < 8) updateFromPointer(event.clientX);
    gesture = undefined;
  });
  frame.addEventListener('lostpointercapture', () => { gesture = undefined; });
  update();
}

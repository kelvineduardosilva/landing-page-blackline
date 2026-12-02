export function setupDialog(dialog, { onClose, isOutside } = {}) {
  let opener;
  let pressedOutside = false;
  const outside = (target) => target === dialog || isOutside?.(target);

  dialog.addEventListener('pointerdown', (event) => {
    pressedOutside = Boolean(outside(event.target));
  });
  dialog.addEventListener('pointercancel', () => { pressedOutside = false; });
  dialog.addEventListener('click', (event) => {
    if (pressedOutside && outside(event.target)) dialog.close();
    pressedOutside = false;
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (!document.querySelector('dialog[open]')) {
      document.documentElement.classList.remove('is-locked');
    }
    onClose?.();
    opener?.focus({ preventScroll: true });
    opener = undefined;
  });

  return {
    open(trigger) {
      if (dialog.open) return;
      opener = trigger;
      dialog.showModal();
      document.documentElement.classList.add('is-locked');
    },
    close({ restoreFocus = true } = {}) {
      if (!restoreFocus) opener = undefined;
      dialog.close();
    },
  };
}

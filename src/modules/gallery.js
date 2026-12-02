import { setupDialog } from './dialog.js';
import { reducedMotion } from './navigation.js';

export function initGallery() {
  const strip = document.querySelector('.gallery__strip');
  const items = [...strip.querySelectorAll('[data-gallery]')];
  const dots = [...document.querySelectorAll('[data-slide]')];
  const dialog = document.querySelector('#gallery-dialog');
  const photoFrame = dialog.querySelector('.lightbox__image');
  const photo = photoFrame.querySelector('img');
  const label = dialog.querySelector('.lightbox__label');
  const position = dialog.querySelector('.lightbox__position');
  const lightbox = setupDialog(dialog, {
    isOutside: (target) => target === photoFrame,
  });
  let index = 0;
  let currentDot = 0;

  function show(nextIndex) {
    index = (nextIndex + items.length) % items.length;
    const item = items[index];
    const image = item.querySelector('img');
    photo.src = image.src;
    photo.alt = image.alt;
    label.textContent = item.querySelector('strong').textContent;
    position.textContent = `Foto ${index + 1} de ${items.length}`;
  }

  items.forEach((item, i) => item.addEventListener('click', () => {
    show(i);
    lightbox.open(item);
  }));
  dialog.querySelector('[data-previous]').addEventListener('click', () => show(index - 1));
  dialog.querySelector('[data-next]').addEventListener('click', () => show(index + 1));
  dialog.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    show(index + (event.key === 'ArrowLeft' ? -1 : 1));
  });

  const offset = (i) => items[i].offsetLeft - items[0].offsetLeft;
  dots.forEach((dot, i) => dot.addEventListener('click', () => {
    strip.scrollTo({ left: offset(i), behavior: reducedMotion.matches ? 'instant' : 'smooth' });
  }));
  strip.addEventListener('scroll', () => {
    const step = offset(1);
    if (step <= 0) return;
    const next = Math.min(items.length - 1, Math.max(0, Math.round(strip.scrollLeft / step)));
    if (next === currentDot) return;
    dots[currentDot].removeAttribute('aria-current');
    dots[next].setAttribute('aria-current', 'true');
    currentDot = next;
  }, { passive: true });
}

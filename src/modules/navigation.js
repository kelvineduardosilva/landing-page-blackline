import { setupDialog } from './dialog.js';

export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
export const mobileLayout = window.matchMedia('(max-width: 767px)');

let smoothScroller;

export function setSmoothScroller(scroller) {
  smoothScroller = scroller;
}

function goTo(target, { instant = false, focus = true } = {}) {
  const header = document.querySelector('.site-header');
  const top = target.id === 'inicio' || target.id === 'conteudo'
    ? 0
    : Math.max(0, window.scrollY + target.getBoundingClientRect().top - header.offsetHeight);

  if (focus) target.focus({ preventScroll: true });
  if (smoothScroller) {
    smoothScroller.scrollTo(top, { immediate: instant, force: instant });
  } else {
    window.scrollTo({ top, behavior: instant || reducedMotion.matches ? 'instant' : 'smooth' });
  }
}

export function initNavigation() {
  const header = document.querySelector('.site-header');
  const toggle = header.querySelector('.menu-toggle');
  const menu = document.querySelector('#mobile-menu');
  const mobileMenu = setupDialog(menu, {
    onClose: () => toggle.setAttribute('aria-expanded', 'false'),
  });

  toggle.addEventListener('click', () => {
    mobileMenu.open(toggle);
    toggle.setAttribute('aria-expanded', 'true');
  });
  mobileLayout.addEventListener('change', () => {
    if (!mobileLayout.matches && menu.open) mobileMenu.close();
  });

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey
      || event.shiftKey || event.altKey) return;
    const hash = link.hash;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    event.preventDefault();
    if (window.location.hash !== hash) history.pushState(null, '', hash);

    if (menu.open) {
      menu.addEventListener('close', () => goTo(target), { once: true });
      mobileMenu.close({ restoreFocus: false });
    } else {
      goTo(target);
    }
  });

  const trackHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 18);
  trackHeader();
  window.addEventListener('scroll', trackHeader, { passive: true });

  const sectionLinks = [...document.querySelectorAll('.desktop-nav a, .menu-panel nav a')];
  const sections = [...document.querySelectorAll('main > section')];
  const updateCurrent = () => {
    const boundary = innerHeight * .36;
    const current = sections.findLast((section) => section.getBoundingClientRect().top <= boundary);
    for (const link of sectionLinks) {
      if (link.hash === `#${current?.id}`) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };
  const observer = new IntersectionObserver(updateCurrent, { rootMargin: '0px 0px -64% 0px' });
  sections.forEach((section) => observer.observe(section));
  updateCurrent();

  window.addEventListener('hashchange', () => {
    requestAnimationFrame(() => {
      const target = document.getElementById(location.hash.slice(1));
      if (target) goTo(target, { instant: true, focus: false });
    });
  });

  // Align direct visits after ScrollTrigger has inserted the desktop pin spacer.
  const initialHash = location.hash;
  return {
    alignInitialHash() {
      const target = document.getElementById(initialHash.slice(1));
      if (target && initialHash === location.hash) goTo(target, { instant: true, focus: false });
    },
  };
}

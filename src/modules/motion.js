import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { setSmoothScroller } from './navigation.js';

gsap.registerPlugin(ScrollTrigger);

const motionAllowed = '(prefers-reduced-motion: no-preference)';
const smoothWheel = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';

function startSmoothScroll() {
  const lenis = new Lenis({
    autoRaf: false,
    smoothWheel: true,
    syncTouch: false,
    lerp: .115,
  });

  const tick = (time) => lenis.raf(time * 1000);
  const syncLock = () => {
    if (document.documentElement.classList.contains('is-locked')) lenis.stop();
    else lenis.start();
  };
  const lockObserver = new MutationObserver(syncLock);
  lockObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  syncLock();
  lenis.on('scroll', () => ScrollTrigger.update());
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
  setSmoothScroller(lenis);

  return () => {
    lockObserver.disconnect();
    setSmoothScroller(undefined);
    gsap.ticker.remove(tick);
    gsap.ticker.lagSmoothing(500, 33);
    lenis.destroy();
  };
}

function preloadFrames(frames) {
  for (const frame of frames.slice(1)) {
    const image = frame.querySelector('img');
    if (image.hasAttribute('src')) continue;
    const source = frame.querySelector('source');

    image.onload = async () => {
      try {
        await image.decode();
      } catch {
        if (!image.complete || !image.naturalWidth) return;
      }
      frame.classList.add('is-ready');
    };
    image.onerror = () => {
      if (!image.hasAttribute('src')) return;
      console.warn('Não foi possível carregar a fotografia da Porsche.', image.currentSrc || image.src);
      frame.classList.remove('is-ready');
      source.removeAttribute('srcset');
      image.removeAttribute('src');
    };
    source.srcset = source.dataset.srcset;
    image.src = image.dataset.src;
  }
}

function enterHero(hero, firstFrame) {
  const words = hero.querySelectorAll('.hero__copy :is(.eyebrow, h1 span, .hero__lead, .hero__actions)');
  const foot = hero.querySelector('.hero__foot');
  const arrived = { opacity: 1, y: 0, clearProps: 'opacity,transform' };

  gsap.set(firstFrame, { opacity: 0 });
  gsap.set([...words, foot], { opacity: 0, y: 58 });

  return gsap.timeline({ defaults: { duration: 1, ease: 'power3.out' } })
    .to(firstFrame, { opacity: 1, duration: 1.12, clearProps: 'opacity' }, 0)
    .to(words, { ...arrived, stagger: .16 }, .24)
    .to(foot, arrived, 1.04);
}

function cinematicHero(hero, frames, finishIntro) {
  const firstImage = frames[0].querySelector('img');
  const copy = hero.querySelector('.hero__copy');
  const notes = [...hero.querySelectorAll('.hero__chapters span')];
  const chapters = [...hero.querySelectorAll('.hero__track i')];
  const number = hero.querySelector('.hero__chapter-number');
  const scan = hero.querySelector('.hero__scan');
  const portraitFrames = matchMedia(frames[1].querySelector('source').media);
  const secondaryScale = (desktop, mobile) => () => portraitFrames.matches ? mobile : desktop;
  let lastChapter = -1;

  preloadFrames(frames);
  hero.classList.add('is-cinematic');

  const timeline = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: hero,
      start: 'top top',
      end: () => `+=${Math.round(hero.offsetHeight * 1.45)}`,
      pin: true,
      scrub: .3,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate(trigger) {
        if (trigger.scroll() > 1) finishIntro();
      },
    },
    onUpdate() {
      const progress = this.progress();
      const chapter = Math.min(3, Math.floor(progress * 4));
      copy.inert = this.time() >= .76;
      if (chapter !== lastChapter) {
        number.textContent = `0${chapter + 1}`;
        chapters.forEach((step, i) => step.classList.toggle('is-current', i <= chapter));
        lastChapter = chapter;
      }
    },
  });

  // Each crossfade completes at its chapter mark, with the previous image underneath.
  timeline
    .addLabel('principal', 0)
    .addLabel('perfil', .52)
    .addLabel('traseira', 1.48)
    .addLabel('detalhes', 2.48)
    .to(firstImage, { scale: 1.19, xPercent: -1.6, duration: .92 }, 'principal')
    .to(copy, { autoAlpha: 0, y: -30, duration: .64, ease: 'power1.inOut' }, .12)
    .fromTo(frames[1].querySelector('img'), { scale: secondaryScale(1.035, 1.02) }, { scale: secondaryScale(1.095, 1.055), xPercent: 1, duration: 1.26 }, 'perfil')
    .to(frames[1], { opacity: 1, duration: .48, ease: 'sine.inOut' }, 'perfil')
    .to(notes[0], { opacity: 1, duration: .22 }, .87)
    .to(notes[0], { opacity: 0, duration: .22 }, 1.54)
    .fromTo(frames[2].querySelector('img'), { scale: secondaryScale(1.045, 1.02) }, { scale: secondaryScale(1.115, 1.06), yPercent: -1, duration: 1.24 }, 'traseira')
    .to(frames[2], { opacity: 1, duration: .52, ease: 'sine.inOut' }, 'traseira')
    .to(scan, { opacity: .82, duration: .16 }, 1.88)
    .fromTo(scan, { y: 0 }, { y: () => hero.offsetHeight * .34, duration: .54, ease: 'sine.inOut' }, 1.88)
    .to(scan, { opacity: 0, duration: .22 }, 2.24)
    .to(notes[1], { opacity: 1, duration: .22 }, 1.88)
    .to(notes[1], { opacity: 0, duration: .22 }, 2.52)
    .fromTo(frames[3].querySelector('img'), { scale: secondaryScale(1.015, 1.01) }, { scale: secondaryScale(1.135, 1.035), xPercent: -.8, duration: 1.52 }, 'detalhes')
    .to(frames[3], { opacity: 1, duration: .52, ease: 'sine.inOut' }, 'detalhes')
    .to(notes[2], { opacity: 1, duration: .24 }, 2.92)
    .to(notes[2], { opacity: 0, duration: .18 }, 3.82);

  chapters[0].classList.add('is-current');

  return () => {
    copy.inert = false;
    hero.classList.remove('is-cinematic');
    chapters.forEach((step) => step.classList.remove('is-current'));
    number.textContent = '01';
  };
}

function revealOnScroll(context) {
  const targets = gsap.utils.toArray('[data-reveal]').filter((element) => (
    element.getBoundingClientRect().top >= window.innerHeight
  ));
  if (!targets.length) return;

  const isPending = (element) => element.classList.contains('is-reveal-pending');

  const animate = context.add('animateScrollReveal', (batch) => {
    const entering = batch.filter(isPending);
    const visible = entering.filter((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight;
    });

    const stopRevealing = () => visible.forEach((element) => element.classList.remove('is-revealing'));
    const clear = () => {
      stopRevealing();
      visible.forEach((element) => {
        element.style.removeProperty('opacity');
        element.style.removeProperty('transform');
      });
    };
    visible.forEach((element) => element.classList.add('is-revealing'));
    try {
      if (visible.length) {
        gsap.fromTo(visible, {
          y: (_, element) => element.matches('h2, [data-reveal="visual"]') ? 60 : 50,
          opacity: 0,
        }, {
          y: 0,
          opacity: 1,
          duration: .98,
          ease: 'power3.out',
          stagger: .13,
          clearProps: 'opacity,transform',
          onComplete: stopRevealing,
          onInterrupt: clear,
        });
      }
    } catch (error) {
      clear();
      console.warn('Não foi possível animar a entrada da seção.', error);
    } finally {
      entering.forEach((element) => element.classList.remove('is-reveal-pending'));
    }
  });

  targets.forEach((element) => element.classList.add('is-reveal-pending'));
  ScrollTrigger.batch(targets, {
    // The last line can reach the viewport edge without reaching the usual start line.
    start: (trigger) => trigger.trigger.matches('.footer__fine') ? 'top bottom' : 'clamp(top 91%)',
    interval: .05,
    batchMax: 4,
    once: true,
    onEnter: animate,
  });
  const showOnFocus = (event) => {
    const element = event.target.closest('[data-reveal]');
    if (!element) return;
    element.classList.remove('is-reveal-pending');
    gsap.getTweensOf(element).forEach((tween) => tween.progress(1));
  };
  document.addEventListener('focusin', showOnFocus);

  return () => {
    document.removeEventListener('focusin', showOnFocus);
    targets.forEach((element) => element.classList.remove('is-reveal-pending', 'is-revealing'));
  };
}

export function initMotion() {
  const hero = document.querySelector('.hero');
  const frames = [...hero.querySelectorAll('.hero__frame')];
  const scenes = gsap.matchMedia();

  ScrollTrigger.config({ ignoreMobileResize: true });
  scenes.add(motionAllowed, (context) => {
    const intro = document.documentElement.hasAttribute('data-hero-pending') && window.scrollY < 2
      ? enterHero(hero, frames[0])
      : null;
    const finishIntro = () => {
      if (intro && intro.progress() < 1) intro.progress(1);
    };
    if (intro) hero.addEventListener('focusin', finishIntro, { once: true });

    const stopCinematic = cinematicHero(hero, frames, finishIntro);
    const stopReveals = revealOnScroll(context);
    return () => {
      hero.removeEventListener('focusin', finishIntro);
      stopCinematic();
      stopReveals?.();
    };
  });
  scenes.add(`${motionAllowed} and ${smoothWheel}`, startSmoothScroll);
  ScrollTrigger.refresh();
}

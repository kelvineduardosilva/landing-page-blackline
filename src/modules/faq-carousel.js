export function initFaqCarousel() {
  const carousel = document.querySelector('.faq__carousel');
  const template = carousel.querySelector('template');

  const observer = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();

    const track = document.importNode(template.content, true).firstElementChild;
    const images = [...track.children];
    const decoded = await Promise.allSettled(images.map((image) => image.decode()));

    if (decoded.every(({ status }) => status === 'fulfilled')) {
      // End on a copy of the first slide so the track can reset without a visible jump.
      track.append(images[0].cloneNode());
      track.classList.add('is-ready');
    } else {
      const firstAvailable = images.find((_, index) => decoded[index].status === 'fulfilled');
      if (!firstAvailable) return;
      track.replaceChildren(firstAvailable);
    }

    carousel.append(track);
  }, { rootMargin: '480px 0px' });

  observer.observe(carousel);
}

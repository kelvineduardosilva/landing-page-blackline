import { initNavigation } from './modules/navigation.js';
import { initComparison } from './modules/comparison.js';
import { initGallery } from './modules/gallery.js';
import { initFaqCarousel } from './modules/faq-carousel.js';
import { initQuote } from './modules/quote-modal.js';
import { initMotion } from './modules/motion.js';

const navigation = initNavigation();
initComparison();
initGallery();
initFaqCarousel();
initQuote();

try {
  initMotion();
} finally {
  document.documentElement.removeAttribute('data-hero-pending');
  navigation.alignInitialHash();
}

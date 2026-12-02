import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  args, config, mediaName, measure, openPage, output, recordMetadata, saveVideo, waitForEmbeds, work,
} from './capture.mjs';

const frameFile = (index) => `frame-${String(index).padStart(6, '0')}.jpg`;
const destination = (device) => join(output, 'videos', mediaName(`${device}.mp4`));
const videoWork = (device) => join(work, `navigation-${device}`);

async function getAnchors(page, selectors) {
  return page.evaluate((selectors) => Object.fromEntries(Object.entries(selectors).map(([key, selector]) => {
    const element = selector && document.querySelector(selector);
    if (!element) return [key, null];
    const box = element.getBoundingClientRect();
    return [key, { top: box.top + scrollY, bottom: box.bottom + scrollY }];
  })), selectors);
}

function buildTimeline(layout, anchors, device) {
  const timeline = [];
  const chapters = [];
  const fps = config.fps;
  const mobile = device === 'mobile';
  const interactions = config.interactions ?? {};
  const speed = config[device].scrollSpeed;
  let y = 0;

  const hold = (seconds, action) => {
    const count = Math.max(1, Math.round(seconds * fps));
    for (let index = 0; index < count; index++) timeline.push({ y, action: index === 0 ? action : undefined });
  };
  const go = (target) => {
    target = Math.round(Math.min(layout.max, Math.max(0, target)));
    const distance = target - y;
    if (distance === 0) return;
    const ramp = Math.min(0.56, Math.abs(distance) / (speed * 0.95));
    const duration = Math.abs(distance) / speed + ramp;
    const count = Math.max(3, Math.ceil(duration * fps));
    const normalizedRamp = ramp / duration;
    // Integrate a cosine speed ramp into a constant-speed interval. Both ends
    // reach zero velocity and acceleration before a hold or the next segment.
    const accelerate = (t) =>
      (t - normalizedRamp * Math.sin(Math.PI * t / normalizedRamp) / Math.PI) / 2;
    const progress = (t) => {
      const denominator = 1 - normalizedRamp;
      if (t < normalizedRamp) return accelerate(t) / denominator;
      if (t > 1 - normalizedRamp) return 1 - accelerate(1 - t) / denominator;
      return (t - normalizedRamp / 2) / denominator;
    };
    for (let index = 1; index <= count; index++) {
      timeline.push({ y: y + distance * progress(index / count) });
    }
    y = target;
  };

  const mark = (name) => chapters.push({ name, frame: timeline.length, y });
  const click = (selector, seconds, state, expected) => hold(seconds, { selector, state, expected });
  const dialog = ({ open, next, close, dialog }, openTime) => {
    click(open, openTime, dialog, true);
    if (next) {
      click(next, 0.9, dialog, true);
      click(next, 0.9, dialog, true);
    }
    click(close, 0.45, dialog, false);
  };
  const split = (selector) => {
    let from = 50;
    for (const to of [22, 78, 50]) {
      const frames = Math.round(fps * (Math.abs(to - from) > 30 ? 0.85 : 0.58));
      for (let index = 1; index <= frames; index++) {
        const eased = (1 - Math.cos(Math.PI * index / frames)) / 2;
        timeline.push({ y, action: { selector, value: Math.round(from + (to - from) * eased) } });
      }
      from = to;
      hold(0.32);
    }
  };

  mark('hero');
  hold(config.heroHold);
  if (mobile && interactions.menu) {
    mark('menu');
    dialog(interactions.menu, 1.5);
  }
  for (const location of layout.locations.slice(1)) {
    const { name } = location;
    const extra = config.sections.find((section) => section.name === name)?.[device]?.videoOffset ?? 0;
    go(location.y + extra);
    mark(name);
    if (name === 'rodape') {
      go(layout.max);
      hold(config.footerHold);
      continue;
    }
    hold(config.hold);
    if (name === 'servicos' && mobile && anchors.middleService) {
      go(anchors.middleService.top - layout.headerHeight - 22);
      hold(0.9);
    }
    if (name === 'resultados' && interactions.comparison && anchors.comparison) {
      mark('comparador');
      split(interactions.comparison);
    }
    if (name === 'estudio' && mobile && anchors.studioPhoto) {
      go(anchors.studioPhoto.bottom - layout.height + 32);
      hold(0.9);
    }
    if (name === 'galeria' && interactions.gallery) {
      mark('ampliacao');
      dialog(interactions.gallery, 0.9);
    }
    if (name === 'faq' && interactions.faq) {
      mark('pergunta');
      click(interactions.faq, 2.45, undefined, true);
      click(interactions.faq, 0.8, undefined, false);
      if (interactions.faqReturn) click(interactions.faqReturn, 0.4, undefined, true);
    }
    if (name === 'contato' && interactions.quote) {
      mark('orcamento');
      dialog(interactions.quote, 1.7);
    }
  }
  return { timeline, chapters };
}

export async function navigation(browser, device, shouldEncode) {
  const session = await openPage(browser, device, true);
  const { page, context } = session;
  try {
    const layout = await measure(page, device);
    const anchors = await getAnchors(page, {
      comparison: config.interactions?.comparison,
      middleService: config.interactions?.middleService,
      studioPhoto: config.interactions?.studioPhoto,
      map: config.interactions?.map,
    });
    const { timeline, chapters } = buildTimeline(layout, anchors, device);
    const cdp = await context.newCDPSession(page);
    const folder = videoWork(device);
    await mkdir(folder, { recursive: true });
    const frames = args['frame-limit'] ? Math.min(Number(args['frame-limit']), timeline.length) : timeline.length;
    const proof = [];
    let maxScrollError = 0;
    let embedReady = false;
    console.log(`${device}: ${frames} quadros · ${(frames / config.fps).toFixed(2)} s`);
    for (let index = 0; index < frames; index++) {
      const { y, action } = timeline[index];
      // Start during the first beat of the genuine entrance, where the first
      // photograph has already started to resolve over the site background.
      const time = 200 + index * 1000 / config.fps;
      const state = await page.evaluate(({ time, y, action }) => window.__portfolioFrame(time, y, action),
        { time, y, action });
      if (!embedReady && y >= (anchors.map?.top ?? layout.max) - layout.height + 12) {
        // Give Chromium a paint with the real iframe intersecting the viewport.
        // This preview is discarded before any frame with map pixels is saved.
        await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 40 });
        await waitForEmbeds(session);
        embedReady = true;
      }
      maxScrollError = Math.max(maxScrollError, Math.abs(state.y - y));
      if (state.proof !== undefined) proof.push({ frame: index, y: state.y, ...action, observed: state.proof });
      const buffer = layout.dpr === 1
        ? Buffer.from((await cdp.send('Page.captureScreenshot', {
          format: 'jpeg', quality: 98, fromSurface: true, captureBeyondViewport: false, optimizeForSpeed: true,
          clip: { x: 0, y: state.y, width: layout.width, height: layout.height, scale: 1 },
        })).data, 'base64')
        : await page.screenshot({ type: 'jpeg', quality: 98, scale: 'device' });
      if (index === 0) {
        const { default: sharp } = await import('sharp');
        const { width, height } = await sharp(buffer).metadata();
        if (width !== layout.width * layout.dpr || height !== layout.height * layout.dpr) {
          throw new Error(`Quadro fora da resolução esperada: ${width} × ${height}`);
        }
      }
      const frame = join(folder, frameFile(index));
      await writeFile(`${frame}.part`, buffer);
      await rename(`${frame}.part`, frame);
      if (index % 120 === 0 || index === frames - 1) {
        console.log(`${device}: ${index + 1}/${frames} quadros · rolagem ${state.y}px`);
      }
    }
    if (maxScrollError > 2) throw new Error(`Deslocamento inesperado de até ${maxScrollError.toFixed(1)} px`);
    await writeFile(join(folder, 'timeline.json'), JSON.stringify({
      frames, planned: timeline.length, fps: config.fps, chapters, interactions: proof, maxScrollError,
    }, null, 2));
    await recordMetadata(session, device, 'video');
  } finally {
    await context.close();
  }
  if (shouldEncode) await encode(device);
}

export async function encode(device) {
  const folder = videoWork(device);
  const { frames, planned, fps } = JSON.parse(await readFile(join(folder, 'timeline.json'), 'utf8'));
  if (frames !== planned) throw new Error(`Sequência incompleta em ${device}: ${frames}/${planned}`);
  await saveVideo(
    ['-framerate', String(fps), '-start_number', '0', '-i', join(folder, 'frame-%06d.jpg')],
    ['-frames:v', String(frames), '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,setsar=1',
      '-color_range', 'tv', '-r', String(fps)],
    destination(device),
  );
  console.log(destination(device));
}

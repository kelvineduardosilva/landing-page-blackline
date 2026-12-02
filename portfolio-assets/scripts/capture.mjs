import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { installCaptureClock } from './clock.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
export const { values: args } = parseArgs({
  options: {
    config: { type: 'string', default: join(here, 'blackline.json') },
    url: { type: 'string' },
    output: { type: 'string' },
    project: { type: 'string' },
    mode: { type: 'string', default: 'all' },
    device: { type: 'string', default: 'both' },
    work: { type: 'string' },
    chrome: { type: 'string' },
    ffmpeg: { type: 'string', default: 'ffmpeg' },
    ffprobe: { type: 'string', default: 'ffprobe' },
    playwright: { type: 'string' },
    still: { type: 'string' },
    'frame-limit': { type: 'string' },
  },
});

const configFile = resolve(args.config);
export const config = JSON.parse(await readFile(configFile, 'utf8'));
config.url = args.url ?? config.url;
config.project = args.project ?? config.project;
export const output = args.output ? resolve(args.output) : resolve(dirname(configFile), config.output);
export const work = args.work ? resolve(args.work) : join(output, '.work');
export const names = args.device === 'both' ? ['desktop', 'mobile'] : [args.device];
export const numbered = (index) => String(index + 1).padStart(2, '0');
export const screenshotName = (device, index) =>
  `${config.project}-${device}-${numbered(index)}${index === 0 ? '-hero' : ''}.png`;
export const mediaName = (suffix) => `${config.project}-${suffix}`;
export const ffmpeg = isAbsolute(args.ffmpeg) || args.ffmpeg.includes('\\') || args.ffmpeg.includes('/')
  ? resolve(args.ffmpeg) : args.ffmpeg;

export async function launch() {
  const { chromium } = require(args.playwright ? resolve(args.playwright) : 'playwright-core');
  return chromium.launch({
    executablePath: args.chrome ? resolve(args.chrome) : undefined,
    channel: args.chrome ? undefined : 'chrome',
    args: ['--disable-background-networking', '--disable-renderer-backgrounding'],
  });
}

export async function openPage(browser, device, recording = false) {
  const size = config[device];
  const mobile = device === 'mobile';
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: recording ? size.videoScale : size.screenshotScale,
    isMobile: mobile,
    hasTouch: mobile,
    userAgent: mobile
      ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
      : undefined,
    locale: 'pt-BR',
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const pageErrors = [];
  const failedRequests = new Map();
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => failedRequests.set(request.url(), request.failure()?.errorText));
  page.on('requestfinished', (request) => failedRequests.delete(request.url()));

  if (recording) {
    await page.addInitScript(installCaptureClock);
  }
  const response = await page.goto(config.url, { waitUntil: 'load' });
  if (!response?.ok()) throw new Error(`Falha ao acessar ${config.url}: ${response?.status()}`);
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((font) => font.status === 'loaded').map(({ family, weight }) => ({ family, weight }));
  });
  if (config.project === 'blackline' && !['Manrope Variable', 'Barlow Condensed'].every(
    (family) => fonts.some((font) => font.family.replaceAll('"', '') === family)
  )) throw new Error(`Fontes da Blackline: ${JSON.stringify(fonts)}`);

  const images = await page.evaluate(async () => {
    const images = [...document.images].filter((image) => image.currentSrc || image.getAttribute('src'));
    for (const image of images) image.loading = 'eager';
    const templates = [...document.querySelectorAll('template')].flatMap(
      (template) => [...template.content.querySelectorAll('img[src]')].map((image) => {
        const preload = new Image();
        preload.src = image.getAttribute('src');
        return preload;
      })
    );
    const relevant = [...images, ...templates];
    const results = await Promise.allSettled(relevant.map((image) => image.decode()));
    return {
      total: results.length,
      broken: relevant.filter((image, index) => results[index].status === 'rejected')
        .map((image) => image.currentSrc || image.src),
    };
  });
  if (images.broken.length) throw new Error(`Imagens indisponíveis: ${images.broken.join(', ')}`);
  if (config.project === 'blackline') {
    await page.waitForFunction(() => document.querySelectorAll('.hero__frame.is-ready').length === 3,
      undefined, { polling: 100, timeout: 10000 }).catch(async (error) => {
        if (await page.locator('.hero__frame.is-ready').count() !== 3) throw error;
      });
  }

  // Load the real embed early, so it is already available when scrolling reaches the footer.
  const embeds = await page.evaluate(() => [...document.querySelectorAll('iframe[loading=lazy][src]')]
    .map((frame) => {
      frame.loading = 'eager';
      return frame.src;
    }));
  return { page, context, fonts, images, embeds, failedRequests, pageErrors };
}

export async function waitForEmbeds(session) {
  for (const url of session.embeds) {
    if (!url.startsWith('https://www.google.com/maps/embed?')) continue;
    const deadline = Date.now() + 30_000;
    let retried = false;
    while (Date.now() < deadline) {
      const frame = session.page.frames().find((candidate) => candidate.url() === url);
      const ready = frame && await frame.evaluate(() =>
        [...document.images].filter((image) => image.complete && image.naturalWidth > 0).length >= 10
      ).catch(() => false);
      if (ready) return;
      if (!retried && deadline - Date.now() < 18_000) {
        retried = true;
        await session.page.evaluate((url) => {
          const embed = [...document.querySelectorAll('iframe')].find((frame) => frame.src === url);
          if (embed) embed.src = url;
        }, url);
      }
      await session.page.waitForTimeout(250);
    }
    const iframe = session.page.frames().find((frame) => frame.url() === url);
    const body = await iframe?.evaluate(() => document.body?.innerText.slice(0, 300)).catch(() => '');
    throw new Error(`O mapa incorporado não terminou de carregar: ${body || 'quadro vazio'}`);
  }
}

export async function measure(page, device) {
  return page.evaluate(({ sections, device, headerSelector }) => {
    const header = headerSelector ? document.querySelector(headerSelector) : null;
    const headerHeight = header?.getBoundingClientRect().height ?? 0;
    const max = document.documentElement.scrollHeight - innerHeight;
    const box = (element) => {
      const rect = element.getBoundingClientRect();
      return { top: Math.round(rect.top + scrollY), bottom: Math.round(rect.bottom + scrollY) };
    };
    const locations = sections.map((section) => {
      const element = document.querySelector(section.selector);
      if (!element) throw new Error(`Seção ausente: ${section.selector}`);
      const bounds = box(element);
      const position = section[device]?.position ?? section.position;
      const offset = section[device]?.offset ?? section.offset ?? 0;
      const location = position === 'start' ? 0
        : position === 'end' ? max
          : Math.max(0, Math.min(max, bounds.top - headerHeight + offset));
      return { ...section, ...bounds, y: location };
    });
    const selected = [...document.querySelectorAll(
      '.services-grid > *, .studio__visual, .comparison__frame, .gallery__strip, #faq details, #contato [data-quote], .footer__fine, .pin-spacer'
    )].map((element) => ({ label: element.className || element.tagName, ...box(element) }));
    return { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, headerHeight, max, locations, selected };
  }, { sections: config.sections, device, headerSelector: config.headerSelector });
}

export async function scroll(page, y, publish = false) {
  await page.evaluate(({ y, publish }) => {
    window.scrollTo({ top: y, behavior: 'instant' });
    if (publish) document.dispatchEvent(new Event('scroll', { bubbles: true }));
  }, { y, publish });
}

export async function recordMetadata(session, device, stage) {
  // Waiting for this child is independent of the capture clock on the main document.
  for (const url of session.embeds) {
    const frame = session.page.frames().find((candidate) => candidate.url() === url);
    if (!frame) continue;
    await frame.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
  }
  const frames = await Promise.all(session.page.frames().slice(1).map(async (frame) => ({
    url: frame.url(),
    state: await frame.evaluate(() => ({
      title: document.title,
      detail: document.body?.innerText.replace(/\s+/g, ' ').trim().slice(0, 250),
      tiles: [...document.images].filter((image) => image.complete && image.naturalWidth > 0).length,
    })).catch(() => null),
  })));
  const metadata = {
    fonts: session.fonts,
    images: session.images,
    pageErrors: session.pageErrors,
    failedRequests: [...session.failedRequests].map(([url, error]) => ({ url, error })),
    frames,
    layout: await measure(session.page, device),
  };
  await mkdir(work, { recursive: true });
  await writeFile(join(work, `${stage}-${device}.json`), JSON.stringify(metadata, null, 2));
  if (metadata.pageErrors.length) throw new Error(metadata.pageErrors.join('\n'));
  return metadata;
}

export async function stills(browser, device, inspectOnly = false) {
  const session = await openPage(browser, device);
  const { page, context } = session;
  try {
    const layout = await measure(page, device);
    if (inspectOnly) {
      console.log(device, JSON.stringify(layout));
      return;
    }
    const folder = join(output, 'screenshots', device);
    await mkdir(folder, { recursive: true });
    for (const [index, location] of layout.locations.entries()) {
      if (index) {
        // Move slightly beyond the intended crop so reveals near its lower edge can finish.
        await scroll(page, Math.min(layout.max, location.y + Math.round(layout.height * 0.15)));
        await page.waitForTimeout(1600);
      }
      await scroll(page, location.y);
      await page.waitForTimeout(index === 0 ? 2250 : 450);
      if (args.still && location.name !== args.still) continue;
      if (location.name === 'faq') {
        await page.locator('.faq__carousel-track.is-ready').waitFor({ timeout: 8000 }).catch(() => {});
      }
      if (index === layout.locations.length - 1 && session.embeds.length) {
        const embeddedMap = page.frames().find((frame) => frame.url() === session.embeds[0]);
        if (embeddedMap) await embeddedMap.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      }
      const pending = await page.evaluate((headerHeight) =>
        [...document.querySelectorAll('.is-reveal-pending, .is-revealing')]
          .filter((node) => {
            const rect = node.getBoundingClientRect();
            return rect.bottom > headerHeight && rect.top < innerHeight * 0.91;
          }).map((node) => node.id || node.textContent.trim().slice(0, 70)), layout.headerHeight);
      if (pending.length) throw new Error(`Entrada incompleta em ${location.name}: ${pending.join(', ')}`);
      const filename = screenshotName(device, index);
      const path = join(folder, filename);
      await page.screenshot({ path: `${path}.part`, type: 'png', scale: 'device' });
      await rename(`${path}.part`, path);
      console.log(`${device} ${location.name} · ${location.y}px · ${filename}`);
      if (args.still) break;
    }
    const metadata = await recordMetadata(session, device, args.still ? `screenshot-${args.still}` : 'screenshots');
    console.log(device, JSON.stringify({ fonts: metadata.fonts, images: metadata.images, embeds: metadata.frames }));
  } finally {
    await context.close();
  }
}

export function command(executable, parameters, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, parameters, { windowsHide: true, stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`${executable} saiu com código ${code}`)));
  });
}

export const encoding = [
  '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-pix_fmt', 'yuv420p',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
  '-movflags', '+faststart', '-threads', '3',
];

export async function saveVideo(inputs, filters, destination) {
  await mkdir(dirname(destination), { recursive: true });
  const temporary = destination.replace(/\.mp4$/, '.part.mp4');
  await command(ffmpeg, [
    '-hide_banner', '-loglevel', 'warning', '-y', '-filter_threads', '2', '-filter_complex_threads', '2',
    ...inputs, ...filters, ...encoding, temporary,
  ]);
  await rename(temporary, destination);
}

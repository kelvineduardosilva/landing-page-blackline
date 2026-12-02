import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { args, config, ffmpeg, mediaName, numbered, output, screenshotName, work } from './capture.mjs';

const execute = promisify(execFile);
const execOptions = { windowsHide: true, maxBuffer: 8 * 1024 * 1024 };
const ffprobe = /[\\/]/.test(args.ffprobe) ? resolve(args.ffprobe) : args.ffprobe;
const rate = (value) => {
  const [numerator, denominator] = value.split('/').map(Number);
  return numerator / denominator;
};

async function readPng(folder, names, width, height, hasAlpha = false) {
  const files = (await readdir(folder)).filter((name) => name.endsWith('.png'));
  if (files.length !== names.length || names.some((name) => !files.includes(name))) {
    throw new Error(`Série PNG incompleta em ${folder}`);
  }
  const results = [];
  for (const name of names) {
    const path = join(folder, name);
    const image = sharp(path);
    const metadata = await image.metadata();
    if (metadata.width !== width || metadata.height !== height || metadata.hasAlpha !== hasAlpha) {
      throw new Error(`Formato ou resolução inesperada: ${name}`);
    }
    const imageStats = await image.stats();
    if (imageStats.entropy < 1) throw new Error(`Imagem sem conteúdo suficiente: ${name}`);
    const result = { name, width, height, bytes: (await stat(path)).size };
    if (hasAlpha) {
      const alpha = await image.extractChannel('alpha').raw().toBuffer();
      if ([alpha[0], alpha[width - 1], alpha[alpha.length - 1]].some((pixel) => pixel !== 0)) {
        throw new Error(`O fundo do mockup não é transparente: ${name}`);
      }
      result.alpha = createHash('sha256').update(alpha).digest('hex');
    }
    results.push(result);
  }
  return results;
}

async function verifyVideo(folder, name, width, height) {
  const path = join(output, folder, name);
  const { stdout } = await execute(ffprobe, [
    '-v', 'error', '-show_streams', '-show_format', '-show_frames',
    '-show_entries', 'stream=codec_name,codec_type,width,height,sample_aspect_ratio,r_frame_rate,avg_frame_rate,time_base,nb_frames:frame=best_effort_timestamp:format=duration,size',
    '-of', 'json', path,
  ], execOptions);
  const { streams, frames, format } = JSON.parse(stdout);
  const stream = streams[0];
  if (streams.length !== 1 || stream.codec_type !== 'video' || stream.codec_name !== 'h264'
    || stream.width !== width || stream.height !== height || stream.sample_aspect_ratio !== '1:1') {
    throw new Error(`Formato de vídeo inesperado: ${name}`);
  }
  const delta = 1 / (rate(stream.time_base) * config.fps);
  const firstTimestamp = Number(frames[0].best_effort_timestamp);
  if (rate(stream.r_frame_rate) !== config.fps || rate(stream.avg_frame_rate) !== config.fps
    || frames.length !== Number(stream.nb_frames) || frames.some((frame, index) =>
      Math.abs(Number(frame.best_effort_timestamp) - (firstTimestamp + index * delta)) > 1)) {
    throw new Error(`Cadência variável ou quadros ausentes: ${name}`);
  }
  const { stderr } = await execute(ffmpeg, [
    '-hide_banner', '-nostats', '-loglevel', 'info', '-xerror', '-threads', '2', '-i', path,
    '-vf', 'blackdetect=d=0.031:pix_th=0.08:pic_th=0.995,freezedetect=n=-55dB:d=0.7', '-f', 'null', '-',
  ], execOptions);
  if (stderr.includes('black_start:')) throw new Error(`Quadros pretos detectados: ${name}`);
  const holds = [...stderr.matchAll(/lavfi\.freezedetect\.freeze_start: ([\d.]+)/g)].map((match) => Number(match[1]));
  return {
    name, width, height, fps: config.fps, frames: frames.length,
    duration: Number(format.duration), bytes: Number(format.size), holds,
  };
}

export async function verify() {
  const indexes = config.sections.map((_, index) => index);
  const result = { screenshots: {}, mockups: [], videos: [] };
  for (const device of ['desktop', 'mobile']) {
    const { width, height, screenshotScale, videoScale } = config[device];
    result.screenshots[device] = await readPng(join(output, 'screenshots', device),
      indexes.map((index) => screenshotName(device, index)), width * screenshotScale, height * screenshotScale);
    result.videos.push(await verifyVideo('videos', mediaName(`${device}.mp4`), width * videoScale, height * videoScale));
  }
  result.mockups = await readPng(join(output, 'mockups'), indexes.map((index) =>
    mediaName(`showcase-${numbered(index)}.png`)), 2560, 1440, true);
  if (new Set(result.mockups.map((shot) => shot.alpha)).size !== 1) {
    throw new Error('As molduras não têm o mesmo contorno nas composições.');
  }
  result.videos.push(await verifyVideo('animations', mediaName('showcase-animated.mp4'), 2560, 1440));
  await mkdir(work, { recursive: true });
  await writeFile(join(work, 'verification.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    screenshots: Object.fromEntries(Object.entries(result.screenshots).map(([device, files]) => [device, {
      count: files.length, width: files[0].width, height: files[0].height,
      bytes: files.reduce((total, file) => total + file.bytes, 0),
    }])),
    mockups: {
      count: result.mockups.length, width: result.mockups[0].width, height: result.mockups[0].height,
      bytes: result.mockups.reduce((total, file) => total + file.bytes, 0),
    },
    videos: result.videos,
  }, null, 2));
}

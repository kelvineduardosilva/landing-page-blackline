import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { args, command, config, ffmpeg, launch, mediaName, numbered, output, saveVideo, screenshotName, work } from './capture.mjs';
import sharp from 'sharp';

const width = 2560;
const height = 1440;

export async function showcase() {
  const mockups = join(output, 'mockups');
  const animation = join(output, 'animations');
  const stage = join(work, 'showcase');
  for (const path of [mockups, animation, stage]) await mkdir(path, { recursive: true });
  const scenes = [];
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.setContent(await readFile(new URL('devices.html', import.meta.url), 'utf8'));
    for (const [index, section] of config.sections.entries()) {
      const name = mediaName(`showcase-${numbered(index)}.png`);
      const path = join(mockups, name);
      const flattened = join(stage, name);
      scenes.push(flattened);
      if (args.still && section.name !== args.still) continue;
      const images = await Promise.all(['desktop', 'mobile'].map(async (device) => {
        const png = await readFile(join(output, 'screenshots', device, screenshotName(device, index)));
        return `data:image/png;base64,${png.toString('base64')}`;
      }));
      await page.evaluate(async ([desktop, mobile]) => {
        const screens = [...document.querySelectorAll('.monitor-screen, .phone-screen')];
        [screens[0].src, screens[1].src] = [desktop, mobile];
        await Promise.all(screens.map((screen) => screen.decode()));
      }, images);
      await page.screenshot({ path: `${path}.part`, type: 'png', omitBackground: true });
      await rename(`${path}.part`, path);
      await sharp(path).flatten({ background: config.showcase.background }).toFile(flattened);
      console.log(`${section.name} · ${name}`);
    }
  } finally {
    await browser.close();
  }

  const fps = config.fps;
  const holdFrames = Math.round(config.showcase.hold * fps);
  const fadeFrames = Math.round(config.showcase.fade * fps);
  const duration = holdFrames + fadeFrames;
  const clips = [];
  for (const [index, image] of scenes.entries()) {
    const next = scenes[(index + 1) % scenes.length];
    const path = join(stage, `clip-${numbered(index)}.mp4`);
    clips.push(path);
    if (args.still && ![config.sections[index].name, config.sections[(index + 1) % scenes.length].name].includes(args.still)) continue;
    // Alpha is introduced only for the incoming shot. The two source images
    // share the same frame geometry, so the dissolve is visible on the screens.
    const loop = `loop=loop=-1:size=1:start=0,setpts=N/(${fps}*TB)`;
    const filter = [
      `[0:v]format=rgba,${loop}[current]`,
      `[1:v]format=rgba,${loop},fade=t=in:s=${holdFrames}:n=${fadeFrames}:alpha=1[next]`,
      '[current][next]overlay=format=rgb,scale=out_range=tv:out_color_matrix=bt709,setsar=1[out]',
    ].join(';');
    await saveVideo(
      ['-framerate', String(fps), '-i', image, '-framerate', String(fps), '-i', next],
      ['-filter_complex', filter, '-map', '[out]', '-frames:v', String(duration), '-r', String(fps), '-color_range', 'tv'],
      path,
    );
    console.log(`Transição ${index + 1}/${scenes.length}`);
  }
  const manifest = join(stage, 'clips.txt');
  await writeFile(manifest, clips.map((clip, index) =>
    `file 'clip-${numbered(index)}.mp4'\nduration ${duration / fps}\n`
  ).join(''));
  const temporary = join(animation, mediaName('showcase-animated.part.mp4'));
  const final = join(animation, mediaName('showcase-animated.mp4'));
  await command(ffmpeg, [
    '-hide_banner', '-loglevel', 'warning', '-y', '-f', 'concat', '-safe', '0', '-i', 'clips.txt',
    '-c', 'copy', '-movflags', '+faststart', temporary,
  ], { cwd: stage });
  await rename(temporary, final);
  console.log(final);
}

import { readdir, stat } from 'node:fs/promises';
import { basename, dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const images = fileURLToPath(new URL('../public/images/', import.meta.url));
const limits = {
  hero: 2240,
  services: 1120,
  comparison: 1448,
  studio: 1600,
  gallery: 1448,
  faq: 960,
  cta: 1920,
};

async function* findPngs(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* findPngs(path);
    else if (entry.isFile() && extname(entry.name).toLowerCase() === '.png') yield path;
  }
}

const files = [];
for await (const file of findPngs(images)) files.push(file);

const comparisons = files.filter((file) => relative(images, file).split(/[\\/]/)[0] === 'comparison');
const comparisonSizes = await Promise.all(comparisons.map((file) => sharp(file).metadata()));
const matchingRatio = comparisonSizes.every(({ width, height }) => (
  width * comparisonSizes[0].height === height * comparisonSizes[0].width
));
if (!matchingRatio) throw new Error('As fotos do comparador precisam ter a mesma proporção.');

const comparisonWidth = Math.min(limits.comparison, ...comparisonSizes.map(({ width }) => width));
const comparisonHeight = Math.round(comparisonWidth * (comparisonSizes[0]?.height ?? 1) / (comparisonSizes[0]?.width ?? 1));
const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;
let originalBytes = 0;
let optimizedBytes = 0;

for (const file of files) {
  const path = relative(images, file);
  const group = path.split(/[\\/]/)[0];
  const name = basename(file, extname(file));
  const output = join(dirname(file), `${name}.webp`);
  const source = sharp(file).autoOrient();
  if (group === 'comparison') {
    source.resize(comparisonWidth, comparisonHeight, { fit: 'cover', withoutEnlargement: true });
  } else {
    source.resize({ width: name === '04-Porsche-mobile' ? 1080 : limits[group] ?? 1600, withoutEnlargement: true });
  }
  const { size, width, height } = await source.webp({
    quality: group === 'comparison' || group === 'hero' ? 86 : 83,
    effort: 5,
  }).toFile(output);
  const { size: original } = await stat(file);
  originalBytes += original;
  optimizedBytes += size;
  console.log(`${path} · ${width} × ${height} · ${kib(original)} → ${kib(size)}`);
}

console.log(`\n${files.length} imagens · ${kib(originalBytes)} → ${kib(optimizedBytes)}`);

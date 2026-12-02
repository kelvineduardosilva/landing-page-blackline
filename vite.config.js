import { cp, writeFile } from 'node:fs/promises';
import { extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { defineConfig } from 'vite';

const publicDirectory = fileURLToPath(new URL('./public/', import.meta.url));

export default defineConfig({
  base: './',
  preview: { port: 5174 },
  build: {
    copyPublicDir: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
  plugins: [{
    name: 'blackline-preview-paths',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        // The source HTML also uses paths relative to the project directory.
        return html
          .replace('<script src="./dist/local-preview.js" data-blackline-entry></script>', '<script type="module" src="./src/main.js"></script>')
          .replaceAll('="./public/', '="./');
      },
    },
  }, {
    name: 'blackline-public-assets',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // Classic assets also load when this build is opened directly from disk.
        return html
          .replace('<script type="module" crossorigin src=', '<script defer src=')
          .replaceAll('<link rel="stylesheet" crossorigin ', '<link rel="stylesheet" ');
      },
    },
    async writeBundle({ dir }, bundle) {
      const entry = Object.values(bundle).find((asset) => asset.type === 'chunk' && asset.isEntry);
      new Script(entry.code, { filename: entry.fileName });

      // Keep the source photographs in the project and publish only the optimized assets.
      await cp(publicDirectory, resolve(dir), {
        recursive: true,
        filter: (path) => relative(publicDirectory, path).split(sep)[0] !== 'images'
          || extname(path).toLowerCase() !== '.png',
      });
      await writeFile(resolve(dir, 'local-preview.js'), `(() => {
        const preview = new URL('index.html', document.currentScript.src);
        preview.search = location.search;
        preview.hash = location.hash;
        location.replace(preview);
      })();`);
    },
  }],
});

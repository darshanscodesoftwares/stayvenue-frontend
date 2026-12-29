import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Writes sw.js with the list of files this build produced. */
function offlineShell(): Plugin {
  const publicFiles = ['favicon.svg', 'src-logo.png', 'pavilion.jpg'];
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8');
  return {
    name: 'offline-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const files = [
        '/index.html',
        '/favicon.svg?v=2',
        ...publicFiles.map((file) => '/' + file),
        ...Object.keys(bundle)
          .filter((file) => file !== 'index.html' && !file.endsWith('.map'))
          .map((file) => '/' + file),
      ];
      const template = read('./sw.template.js');
      const version = createHash('sha256')
        .update(
          template +
            files.join() +
            publicFiles.map((file) => read('./public/' + file)).join(),
        )
        .digest('hex')
        .slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', version)
          .replace('= __FILES__', '= ' + JSON.stringify(files)),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), offlineShell()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5188,
    strictPort: true,
  },
});

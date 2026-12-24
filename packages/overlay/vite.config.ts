import { defineConfig } from 'vite';
import path from 'path';
import { readFileSync } from 'fs';

const pkg = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8'));

/**
 * Escape everything outside ASCII. The overlay is inlined into the app's HTML, and a page that doesn't declare UTF-8
 * would show (and send to the agent) "Â·" for "·".
 */
const asciiOnly = {
  name: 'ascii-only',
  generateBundle(_: unknown, bundle: Record<string, any>) {
    for (const file of Object.values(bundle)) {
      if (file.type === 'chunk') file.code = file.code.replace(/[^\x00-\x7f]/g, (c: string) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    }
  },
};

export default defineConfig({
  plugins: [asciiOnly],
  define: {
    __AH_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    lib: {
      entry: path.resolve(__dirname, 'src/client.ts'),
      name: 'AgentHoverOverlay',
      formats: ['iife'],
      fileName: () => 'overlay.iife.js',
    },
    outDir: 'dist',
    emptyOutDir: false,
    minify: false,
  },
});

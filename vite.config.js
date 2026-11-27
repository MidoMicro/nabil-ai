import { defineConfig } from 'vite';

// وضع artifact: معاينة داخل Claude؛ تُزال سياسة CSP الخاصة بالصفحة لأن المضيف يفرض سياسته.
const stripCsp = (mode) => ({
  name: 'strip-csp',
  transformIndexHtml(html) {
    return mode === 'artifact' ? html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '') : html;
  },
});

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [stripCsp(mode)],
  build: { target: 'es2022', chunkSizeWarningLimit: 2000, outDir: mode === 'artifact' ? 'dist-artifact' : 'dist' },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
}));

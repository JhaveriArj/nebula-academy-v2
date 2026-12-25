import { createHash } from 'node:crypto';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import site from './content/site.json';

// Vercel serves the site from its own domain's root. GitHub Pages serves this project from
// /<repo>/. NEBULA_BASE overrides either (for a custom domain, say).
const base = process.env.NEBULA_BASE ?? (process.env.VERCEL ? '/' : '/nebula-academy-v2/');

/* The built page's security policy, as <meta> tags because GitHub Pages cannot send headers
   (docs/SECURITY-HEADERS.md says what that costs and why). Build only: the dev server needs its
   own inline scripts and a websocket. Scripts run only from this site, plus each inline script by
   its hash; nothing loads from anywhere else, except the class-code server when one is set. */
function securityMeta(supabaseUrl: string | undefined) {
  return {
    name: 'nebula-security-meta',
    apply: 'build' as const,
    transformIndexHtml(html: string) {
      const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
        .map((m) => `'sha256-${createHash('sha256').update(m[1]!).digest('base64')}'`);
      const connect = ["'self'", supabaseUrl ? new URL(supabaseUrl).origin : ''].filter(Boolean).join(' ');
      const csp = [
        "default-src 'self'",
        // The arena's physics engine is WebAssembly. This allows that and still no eval of text.
        `script-src 'self' 'wasm-unsafe-eval' ${hashes.join(' ')}`.trim(),
        // Style attributes are set from code, and CodeMirror adds <style> where a browser has no
        // constructable stylesheets. No untrusted HTML reaches the page, so this stays.
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self'",
        `connect-src ${connect}`,
        "worker-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ');
      return [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' as const },
        { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' as const },
      ];
    },
  };
}

/* The files public/sw.js keeps for the booth page: everything but the home page's 3D, which
   has pictures to fall back on. */
const offlineList = () => ({
  name: 'nebula-offline-list',
  apply: 'build' as const,
  closeBundle() {
    const dist = fileURLToPath(new URL('dist', import.meta.url));
    if (!existsSync(dist)) return;
    const files = readdirSync(dist, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.slice(dist.length + 1).replaceAll('\\', '/'))
      .filter((f) => !/^(sw\.js|offline\.json)$|\.txt$|(^|\/)\.|^3d\/(robot-hero|ground|worn)|@2x|^art\/(.*\.svg|logo\.png|mascot-.*)$/.test(f));
    writeFileSync(`${dist}/offline.json`, JSON.stringify(files));
  },
});

/** With class codes off, the built site does not even hold the address of their server. */
const noServer = { 'import.meta.env.VITE_SUPABASE_URL': '""', 'import.meta.env.VITE_SUPABASE_ANON_KEY': '""' };

export default defineConfig(({ mode, command }) => ({
  base,
  plugins: [securityMeta(site.classCodes ? loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL : undefined), offlineList()],
  // The Blender renders present in public/art, so src/ui/art.ts asks only for files that exist
  // and falls back to the SVG for the rest (docs/ART_PIPELINE.md). Read when the build starts.
  define: {
    ...(command === 'build' && !site.classCodes ? noServer : {}),
    __ART_RENDERS__: JSON.stringify(
      readdirSync(fileURLToPath(new URL('public/art', import.meta.url))).filter((f) => /^[a-z0-9-]+\.webp$/.test(f)).map((f) => f.slice(0, -5)),
    ),
  },
  // meshoptimizer ships a plain JavaScript decoder but does not list it as an entry point. The
  // listed one is WebAssembly, which the security policy above would have to allow.
  resolve: {
    alias: { 'meshoptimizer/meshopt_decoder_reference.js': fileURLToPath(new URL('node_modules/meshoptimizer/meshopt_decoder_reference.js', import.meta.url)) },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 2048,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
}));

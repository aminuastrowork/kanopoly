import tailwindcss from '@tailwindcss/vite';
import legacy from '@vitejs/plugin-legacy';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

/**
 * Unwraps CSS `@layer` blocks and expands modern CSS shorthands (`inset`,
 * `:where(.space-y-...)`) in the production stylesheet so Android 6 browsers
 * (Chrome 55-98 / Android System WebView) apply all Tailwind utilities cleanly.
 */
function unwrapAtRuleBlocks(css: string, rulePrefix: RegExp): string {
  let result = '';
  let i = 0;
  while (i < css.length) {
    rulePrefix.lastIndex = i;
    const match = rulePrefix.exec(css);
    if (!match) {
      result += css.slice(i);
      break;
    }
    const start = match.index;
    result += css.slice(i, start);

    const openIdx = start + match[0].length - 1;
    if (css[openIdx] === ';') {
      // Standalone statement like `@layer components;` -> remove
      i = openIdx + 1;
      continue;
    }
    // Find matching closing brace for `{`
    let depth = 1;
    let j = openIdx + 1;
    let inSingle = false;
    let inDouble = false;
    while (j < css.length && depth > 0) {
      const ch = css[j];
      const prev = css[j - 1];
      if (ch === "'" && !inDouble && prev !== '\\') inSingle = !inSingle;
      else if (ch === '"' && !inSingle && prev !== '\\') inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === '{') depth += 1;
        else if (ch === '}') depth -= 1;
      }
      j += 1;
    }
    const inner = css.slice(openIdx + 1, j - 1);
    result += unwrapAtRuleBlocks(inner, rulePrefix);
    i = j;
  }
  return result;
}

function expandInsetShorthand(css: string): string {
  return css.replace(
    /(^|[{;\s])inset\s*:\s*([^;{}]+)(;?)/g,
    (_m, prefix: string, rawVal: string, semi: string) => {
      const parts = rawVal.trim().split(/\s+/);
      let top: string;
      let right: string;
      let bottom: string;
      let left: string;
      if (parts.length === 1) {
        top = right = bottom = left = parts[0];
      } else if (parts.length === 2) {
        top = bottom = parts[0];
        right = left = parts[1];
      } else if (parts.length === 3) {
        top = parts[0];
        right = left = parts[1];
        bottom = parts[2];
      } else if (parts.length === 4) {
        [top, right, bottom, left] = parts;
      } else {
        return `${prefix}inset:${rawVal}${semi}`;
      }
      const decls: string[] = [];
      if (top !== 'auto') decls.push(`top:${top}`);
      if (right !== 'auto') decls.push(`right:${right}`);
      if (bottom !== 'auto') decls.push(`bottom:${bottom}`);
      if (left !== 'auto') decls.push(`left:${left}`);
      return `${prefix}${decls.join(';')}${semi}`;
    }
  );
}

function android6CssCompatPlugin(): Plugin {
  return {
    name: 'android6-css-compat',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === 'asset' && item.fileName.endsWith('.css') && typeof item.source === 'string') {
          let css = item.source;
          // 1. Unwrap @layer blocks in cascade order (Chrome < 99 drops @layer)
          css = unwrapAtRuleBlocks(css, /@layer[^{;]*[{;]/g);
          // 2. Unwrap Tailwind v4's --tw-* variable fallback guard so Chrome 55 initializes vars
          css = unwrapAtRuleBlocks(
            css,
            /@supports\s*\(\(\(-webkit-hyphens:\s*none\)\)[^{]*\{/g
          );
          // 3. Unwrap :where(.space-y-...) selectors (Chrome < 88 drops :where())
          css = css.replace(/:where\((\.[^)]+>\s*:not\(:last-child\))\)/g, '$1');
          // 4. Expand `inset:` shorthands to top/right/bottom/left (Chrome < 87 drops inset)
          css = expandInsetShorthand(css);
          item.source = css;
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      legacy({
        targets: ['android >= 6', 'chrome >= 55'],
        modernPolyfills: true,
        renderLegacyChunks: true,
      }),
      android6CssCompatPlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      target: 'es2015',
      cssTarget: 'chrome55',
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

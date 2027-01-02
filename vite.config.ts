import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1];
const ghBase = repoName
  ? (repoName.endsWith('.github.io') ? '/' : `/${repoName}/`)
  : '/Finance/';

function stampPwaBuildVersion(buildId: string) {
  return {
    name: 'stamp-pwa-build-version',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) return;

      const swPath = path.join(distDir, 'sw.js');
      if (fs.existsSync(swPath)) {
        const swContent = fs.readFileSync(swPath, 'utf8');
        const updatedSw = swContent
          .replace(/__SW_BUILD_VERSION__/g, buildId)
          .replace(/smart-finance-v18/g, `smart-finance-${buildId}`);
        fs.writeFileSync(swPath, updatedSw, 'utf8');
      }

      const versionPath = path.join(distDir, 'version.json');
      fs.writeFileSync(
        versionPath,
        JSON.stringify({ buildId, builtAt: new Date().toISOString() }, null, 2),
        'utf8'
      );
    },
  };
}

export default defineConfig(() => {
  const sha = process.env.GITHUB_SHA?.slice(0, 8);
  const ts = Date.now().toString(36);
  const buildId = sha ? `${sha}-${ts}` : ts;

  return {
    base: process.env.GITHUB_ACTIONS ? ghBase : '/',
    define: {
      'import.meta.env.VITE_APP_BUILD_ID': JSON.stringify(buildId),
    },
    plugins: [react(), tailwindcss(), stampPwaBuildVersion(buildId)],
    assetsInclude: ['**/*.glb'],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
      ],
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

import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * `vite dev` only: POST /api/submit served by server/devApi.ts (in-memory store). Loaded through
 * Vite's SSR loader so the config itself never imports server or engine TypeScript (plain Node
 * cannot load the workspace engine sources). Production uses the Vercel Function (api/).
 */
function devSubmitApi(): Plugin {
  return {
    name: 'dafna-dev-submit-api',
    apply: 'serve',
    configureServer(server) {
      let handler: ((req: IncomingMessage, res: ServerResponse) => void) | null = null;
      server.middlewares.use('/api/submit', (req, res, next) => {
        const run = async () => {
          if (!handler) {
            const mod = await server.ssrLoadModule('/server/devApi.ts');
            handler = (mod as typeof import('./server/devApi')).createDevSubmitHandler();
          }
          handler(req, res);
        };
        run().catch(next);
      });
      // D-19: the server-side price and the manager's price list (in-memory store)
      for (const [path, factory] of [
        ['/api/quote', 'createDevQuoteHandler'],
        ['/api/manager', 'createDevManagerHandler'],
        ['/api/erp', 'createDevErpHandler'],
        ['/api/catalog', 'createDevCatalogHandler'],
        // D-38: staff sign-in (dev admin password DEV_ADMIN_PASSWORD, default "admin")
        ['/api/auth', 'createDevAuthHandler'],
        // D-47: "Buyurtmalar" (the dev submit handler's in-memory applications)
        ['/api/orders', 'createDevOrdersHandler'],
        // ADR-032: the configurator funnel (in memory)
        ['/api/stats', 'createDevStatsHandler'],
        // ADR-047: the B2B cost calculator
        ['/api/b2b', 'createDevB2bHandler'],
      ] as const) {
        let h: ((req: IncomingMessage, res: ServerResponse) => void) | null = null;
        server.middlewares.use(path, (req, res, next) => {
          const run = async () => {
            if (!h) {
              const mod = (await server.ssrLoadModule(
                '/server/devApi.ts',
              )) as typeof import('./server/devApi');
              h = mod[factory]();
            }
            h(req, res);
          };
          run().catch(next);
        });
      }
      // D-12: the assembly instructions PDF (same in-memory store as /api/submit)
      let assembly: ((req: IncomingMessage, res: ServerResponse) => void) | null = null;
      server.middlewares.use('/api/assembly', (req, res, next) => {
        const run = async () => {
          if (!assembly) {
            const mod = await server.ssrLoadModule('/server/devApi.ts');
            assembly = (mod as typeof import('./server/devApi')).createDevAssemblyHandler();
          }
          assembly(req, res);
        };
        run().catch(next);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devSubmitApi()],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    // three.js + drei are large; a single chunk is fine for a kiosk served from the LAN.
    chunkSizeWarningLimit: 2000,
    rolldownOptions: {
      output: {
        // ADR-029: the libraries (3D, React) in their own file, which a browser keeps cached
        // across deploys; a release of the site then downloads only its own small chunk
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /node_modules[\\/](three|three-stdlib|@react-three|react|react-dom|scheduler)[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    // CSS is not processed in tests, except the files read as ?raw by the design-system tests
    // (contrast.test / lines.test: token files; outline.test: styles.css)
    css: { include: [/theme[/\\](tokens|themes)\.css/, /src[/\\]styles\.css/] },
  },
});

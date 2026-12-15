import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { openInNvim } from './scripts/nvim';

/** POST /__open {repoPath, path, line} opens the file in Neovim, opening a new nvim window on first use. */
function nvimOpener(): Plugin {
  return {
    name: 'nvim-opener',
    configureServer(server) {
      server.middlewares.use('/__open', (req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', async () => {
          res.setHeader('content-type', 'application/json');
          try {
            const { repoPath, path, line } = JSON.parse(body);
            const result = await openInNvim(repoPath, path, Number(line) || 1);
            res.end(JSON.stringify(result));
          } catch (e) {
            res.end(JSON.stringify({ ok: false, error: String(e) }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), nvimOpener()],
  server: { port: 5199 },
});

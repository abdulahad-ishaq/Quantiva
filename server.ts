import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { serverConfig } from './server/config/env.ts';
import { applySecurityMiddleware, sanitizedErrorHandler } from './server/middleware/security.ts';
import { marketRouter } from './server/routes/marketRoutes.ts';
import { quantRouter } from './server/routes/quantRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const distDir = path.resolve(__dirname, 'dist');
  const distAssetsDir = path.resolve(__dirname, 'dist/assets');

  // Serve static production assets first, before any CORS, ALLOWED_ORIGINS, auth, or API middleware.
  // In development, disable index resolution on distDir so Vite middleware serves the live index.html.
  app.use('/assets', express.static(distAssetsDir));
  app.use(
    express.static(distDir, {
      index: serverConfig.nodeEnv === 'production' ? ['index.html'] : false,
    })
  );

  applySecurityMiddleware(app);
  app.use(express.json({ limit: '256kb' }));

  // Health endpoint (non-sensitive operational check)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'quantiva-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/market', marketRouter);
  app.use('/api', quantRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (serverConfig.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/') || req.path === '/api') {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      if (req.path.startsWith('/assets/') || req.path === '/assets') {
        res.status(404).type('text/plain').send('Asset not found.');
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.use(sanitizedErrorHandler);

  app.listen(serverConfig.port, '0.0.0.0', () => {
    console.log(`Quantiva server listening on http://0.0.0.0:${serverConfig.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Quantiva server:', err);
  process.exit(1);
});

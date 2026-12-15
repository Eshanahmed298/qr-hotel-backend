import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config.js';
import { errorHandler, notFound } from './middleware/errors.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import callRoutes from './routes/calls.js';
import categoryRoutes from './routes/categories.js';
import menuRoutes from './routes/menu.js';
import orderRoutes from './routes/orders.js';
import { sseHandler } from './utils/events.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'img-src': ["'self'", 'data:', 'blob:', 'https:'],
          // The site may be opened over plain http on the restaurant Wi-Fi.
          'upgrade-insecure-requests': null,
        },
      },
    }),
  );
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '100kb' }));
  if (config.env !== 'test') app.use(morgan(config.env === 'production' ? 'combined' : 'dev'));

  app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
  app.get('/api/events', sseHandler);

  app.use('/api/auth', authRoutes);
  app.use('/api/menu', menuRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/calls', callRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', notFound);

  // Dish photos uploaded from Admin. File names are unique, so browsers may keep them.
  app.use('/uploads', express.static(config.uploadsDir, { maxAge: '7d', immutable: true, fallthrough: true }));
  app.use('/uploads', notFound);

  // In production the built React app is served by this same server.
  const indexHtml = path.join(config.clientDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.clientDist));
    app.get('*', (req, res) => res.sendFile(indexHtml));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

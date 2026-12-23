import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRepos } from './repositories/index.js';
import { createServices } from './services/index.js';
import { buildRouter } from './routes/index.js';
import { errorHandler } from './middleware/index.js';

const frontendDist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../frontend/dist',
);

export function createApp({ db, config }) {
  const repos = createRepos(db);
  const services = createServices({ repos, config });
  const app = express();
  app.disable('x-powered-by');
  // Behind Render's proxy the real client IP is in X-Forwarded-For; without this, rate limits would be shared by everyone.
  app.set('trust proxy', config.trustProxy ?? 0);
  // Google Maps JavaScript API needs these origins. Nothing else is opened up.
  const gm = ['https://maps.googleapis.com', 'https://maps.gstatic.com', 'https://*.googleapis.com', 'https://*.gstatic.com', 'https://*.ggpht.com', 'https://*.google.com'];
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      scriptSrc: ["'self'", 'https://maps.googleapis.com'],
      imgSrc: ["'self'", 'data:', 'blob:', ...gm],
      connectSrc: ["'self'", 'https://maps.googleapis.com', 'https://*.googleapis.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      workerSrc: ["'self'", 'blob:'],
      childSrc: ["'self'", 'blob:'],
    } },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', rateLimit({
    windowMs: 15 * 60 * 1000, limit: config.rateLimit.general, standardHeaders: true, legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again in a few minutes.' } }),
  }));
  app.use('/api', buildRouter({ services, config }));
  app.use('/api', (req, res) => res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Unknown API route.' } }));

  // Serve the compiled Vite/React app from the same Render web service as the API.
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    res.sendFile(path.join(frontendDist, 'index.html'), (error) => {
      if (error) next(error);
    });
  });

  app.use(errorHandler);
  return { app, repos, services };
}

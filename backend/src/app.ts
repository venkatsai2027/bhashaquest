import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import hpp from 'hpp';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { logger } from './services/logger';
import { generalLimiter } from './middleware/rateLimiter';
import { errorHandler } from './middleware/errorHandler';
import { authRouter } from './routes/auth.routes';
import { coursesRouter } from './routes/courses.routes';
import { lessonsRouter } from './routes/lessons.routes';
import { progressRouter } from './routes/progress.routes';
import { practiceRouter } from './routes/practice.routes';
import { shopRouter } from './routes/shop.routes';
import { storiesRouter } from './routes/stories.routes';
import { socialRouter } from './routes/social.routes';
import { chatRouter } from './routes/chat.routes';
import { notificationsRouter } from './routes/notifications.routes';
import { groupsRouter } from './routes/groups.routes';
import { monetizationRouter } from './routes/monetization.routes';
import { publicProfileRouter } from './routes/publicProfile.routes';
import { startChatCleanupWorker } from './services/chatCrypto.service';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOriginList.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(pinoHttp({ logger }));
  app.use(hpp());
  app.use(express.json({ limit: '16kb' }));
  app.use(generalLimiter);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'bhashaquest-api', timestamp: new Date().toISOString() });
  });

  app.use('/u', publicProfileRouter);

  app.use('/api/auth', authRouter);
  app.use('/api/courses', coursesRouter);
  app.use('/api/lessons', lessonsRouter);
  app.use('/api/progress', progressRouter);
  app.use('/api/practice', practiceRouter);
  app.use('/api/shop', shopRouter);
  app.use('/api/stories', storiesRouter);
  app.use('/api/social', socialRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/groups', groupsRouter);
  app.use('/api/monetization', monetizationRouter);

  startChatCleanupWorker();

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });
  app.use(errorHandler);

  return app;
}

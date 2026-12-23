import fs from 'fs';
import path from 'path';
import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { IDatabaseService } from './db/interface.js';
import { IMlService } from './ml/interface.js';
import { createEventRoutes } from './routes/events.js';

export interface AppOptions {
  db: IDatabaseService;
  ml: IMlService;
  previewsDir: string;
  webDir?: string;
  shareOrigin?: () => string | null;
}

export async function buildApp({ db, ml, previewsDir, webDir, shareOrigin = () => null }: AppOptions) {
  // No CORS on purpose: other websites must not be able to call this API.
  const fastify = Fastify({ logger: { level: 'warn' } });

  await fastify.register(multipart, { limits: { fileSize: 25 * 1024 * 1024, files: 3 } });
  await fastify.register(createEventRoutes({ db, ml, previewsDir, shareOrigin }));
  fastify.get('/api/health', async () => ({ status: 'ok' }));

  if (webDir && fs.existsSync(path.join(webDir, 'index.html'))) {
    await fastify.register(fastifyStatic, { root: webDir, prefix: '/' });
    fastify.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api')) return reply.status(404).send({ error: 'Endpoint not found' });
      return reply.sendFile('index.html');
    });
  }
  return fastify;
}

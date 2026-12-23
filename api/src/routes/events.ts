import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { FastifyInstance, FastifyPluginAsync, FastifyRequest } from 'fastify';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import { IDatabaseService } from '../db/interface.js';
import { IMlService } from '../ml/interface.js';
import { EventMetadata, CreateEventInput, PhotoRecord } from '../types/index.js';
import {
  createSession, eraseToken, FailureLimiter, hasAccess, isEraseToken,
  isOwner, isPhotoSignature, photoSignature
} from '../auth.js';

interface RouteContext {
  db: IDatabaseService;
  ml: IMlService;
  previewsDir: string;
  shareOrigin: () => string | null;
}

const ORIGINAL_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif'
};

export const createEventRoutes = ({ db, ml, previewsDir, shareOrigin }: RouteContext): FastifyPluginAsync => {
  const progress = new Map<string, { processed: number; total: number }>();
  const errors = new Map<string, string>();
  const limiter = new FailureLimiter();

  const previewDir = (eventId: string) => path.join(previewsDir, eventId);

  const withUrls = (event: EventMetadata, photo: PhotoRecord) => {
    const base = `/api/events/${event.slug}/photos/${encodeURIComponent(photo.fileId)}`;
    const sig = photoSignature(event.id, photo.fileId);
    return {
      ...photo,
      thumbnailUrl: `${base}/thumb?sig=${sig}`,
      previewUrl: `${base}/preview?sig=${sig}`,
      originalUrl: `${base}/original?sig=${sig}`
    };
  };

  const summary = (event: EventMetadata) => ({
    slug: event.slug,
    name: event.name,
    status: event.status,
    photoCount: event.photoCount,
    profileCount: event.profileCount,
    allowBrowseAll: event.allowBrowseAll,
    createdAt: event.createdAt,
    progress: progress.get(event.id) || null
  });

  async function indexEvent(event: EventMetadata) {
    try {
      const result = await ml.indexFolder(event.folderPath, event.id, previewDir(event.id),
        (processed, total) => progress.set(event.id, { processed, total }));

      // The album may have been deleted while it was being scanned.
      if (!(await db.getEventBySlug(event.slug))) {
        await fs.promises.rm(previewDir(event.id), { recursive: true, force: true });
        return;
      }

      await db.saveProfiles(event.id, result.profiles.map(p => ({
        profileId: p.profile_id,
        eventId: event.id,
        faceCount: p.face_count,
        matchedFileIds: p.matched_file_ids,
        exemplarVectors: p.exemplar_vectors
      })));
      await db.savePhotos(event.id, result.photos.map(ph => ({
        fileId: ph.file_id,
        eventId: event.id,
        filename: ph.filename,
        width: ph.width,
        height: ph.height,
        createdAt: event.createdAt
      })));
      await db.updateEventStatus(event.id, 'ready', {
        photoCount: result.photoCount,
        faceCount: result.faceCount,
        profileCount: result.profiles.length
      });
      if (result.skippedFiles.length > 0) {
        errors.set(event.id, `${result.skippedFiles.length} photo(s) could not be read and were skipped.`);
      }
    } catch (err: any) {
      console.error(`[Indexing] Failed for ${event.slug}:`, err);
      errors.set(event.id, err.message || 'Scanning failed.');
      await db.updateEventStatus(event.id, 'failed');
    } finally {
      progress.delete(event.id);
    }
  }

  return async (fastify: FastifyInstance) => {
    const findEvent = (req: FastifyRequest) => db.getEventBySlug((req.params as { slug: string }).slug);

    // ---- Album owner only (a browser on this laptop) ----

    fastify.get('/api/events', async (req, reply) => {
      if (!isOwner(req)) return reply.status(403).send({ error: 'Only available on the laptop running FindMyShot.' });
      return { events: (await db.listEvents()).map(summary) };
    });

    fastify.post('/api/events', async (req, reply) => {
      // This reads any folder on disk, so it must never be open to the network.
      if (!isOwner(req)) return reply.status(403).send({ error: 'Albums can only be created on the laptop running FindMyShot.' });

      const body = (req.body || {}) as Partial<CreateEventInput>;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      // Windows "Copy as path" wraps the path in quotes.
      const folderPath = typeof body.folderPath === 'string' ? body.folderPath.trim().replace(/^"(.*)"$/, '$1') : '';
      if (!name || !folderPath) {
        return reply.status(400).send({ error: 'Album name and photo folder are required.' });
      }
      if (!path.isAbsolute(folderPath)) {
        return reply.status(400).send({ error: 'Please enter the full folder path, for example C:/Users/you/Pictures/Trek.' });
      }
      const stat = await fs.promises.stat(folderPath).catch(() => null);
      if (!stat?.isDirectory()) {
        return reply.status(400).send({ error: `Folder not found: ${folderPath}` });
      }

      const passcode = (typeof body.passcode === 'string' && body.passcode.trim())
        || String(crypto.randomInt(100000, 1000000));
      if (!/^\d{4,6}$/.test(passcode)) {
        return reply.status(400).send({ error: 'Passcode must be 4 to 6 digits.' });
      }

      const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
      const event: EventMetadata = {
        id: nanoid(10),
        slug: `${baseSlug || 'album'}-${nanoid(5)}`,
        name,
        folderPath,
        passcodeHash: await bcrypt.hash(passcode, 10),
        allowBrowseAll: body.allowBrowseAll ?? true,
        status: 'indexing',
        photoCount: 0,
        faceCount: 0,
        profileCount: 0,
        createdAt: Date.now()
      };
      await db.createEvent(event);
      void indexEvent(event);

      const origin = shareOrigin();
      return reply.status(201).send({
        ...summary(event),
        passcode, // only shown once; we store just the hash
        shareUrl: origin ? `${origin}/e/${event.slug}?code=${passcode}` : null
      });
    });

    fastify.delete('/api/events/:slug', async (req, reply) => {
      if (!isOwner(req)) return reply.status(403).send({ error: 'Only available on the laptop running FindMyShot.' });
      const event = await findEvent(req);
      if (!event) return reply.status(404).send({ error: 'Album not found' });
      await db.deleteEvent(event.id);
      await fs.promises.rm(previewDir(event.id), { recursive: true, force: true });
      errors.delete(event.id);
      return { success: true };
    });

    // ---- Everyone with the link ----

    fastify.get('/api/events/:slug', async (req, reply) => {
      const event = await findEvent(req);
      if (!event) return reply.status(404).send({ error: 'Album not found' });
      return {
        ...summary(event),
        authorized: hasAccess(req, event.id),
        // Messages can contain folder paths, so only the owner sees them.
        message: isOwner(req) ? errors.get(event.id) || null : null
      };
    });

    fastify.post('/api/events/:slug/verify', async (req, reply) => {
      const event = await findEvent(req);
      if (!event) return reply.status(404).send({ error: 'Album not found' });

      const key = `${event.id}|${req.ip}`;
      if (limiter.isBlocked(key)) {
        return reply.status(429).send({ error: 'Too many wrong passcodes. Try again in 10 minutes.' });
      }
      const { passcode } = (req.body || {}) as { passcode?: unknown };
      if (typeof passcode !== 'string') return reply.status(400).send({ error: 'Passcode is required' });

      limiter.attempt(key);
      if (!(await bcrypt.compare(passcode.trim(), event.passcodeHash))) {
        return reply.status(401).send({ error: 'Incorrect passcode' });
      }
      limiter.clear(key);
      return { token: createSession(event.id) };
    });

    // ---- Needs the passcode ----

    fastify.post('/api/events/:slug/match', async (req, reply) => {
      const event = await findEvent(req);
      if (!event) return reply.status(404).send({ error: 'Album not found' });
      if (!hasAccess(req, event.id)) return reply.status(401).send({ error: 'Enter the album passcode first.' });
      if (event.status !== 'ready') {
        return reply.status(400).send({ error: 'This album is not ready yet.' });
      }

      const selfies: Array<{ buffer: Buffer; filename: string; mimetype: string }> = [];
      for await (const part of req.files()) {
        selfies.push({ buffer: await part.toBuffer(), filename: part.filename, mimetype: part.mimetype });
      }
      if (selfies.length === 0) return reply.status(400).send({ error: 'At least one selfie is required' });

      const profiles = await db.getProfiles(event.id);
      if (profiles.length === 0) return { matchedPhotos: [], matchedProfiles: [] };

      const result = await ml.matchSelfies(selfies, profiles);
      if (result.error) return reply.status(422).send({ error: result.error });

      const photos = await db.getPhotosByIds(event.id, result.matchedFileIds);
      return {
        matchedPhotos: photos.map(p => withUrls(event, p)),
        matchedProfiles: result.matchedProfiles.map(p => ({ ...p, eraseToken: eraseToken(event.id, p.profileId) }))
      };
    });

    fastify.get('/api/events/:slug/photos', async (req, reply) => {
      const event = await findEvent(req);
      if (!event) return reply.status(404).send({ error: 'Album not found' });
      if (!hasAccess(req, event.id)) return reply.status(401).send({ error: 'Enter the album passcode first.' });
      if (!event.allowBrowseAll && !isOwner(req)) {
        return reply.status(403).send({ error: 'The organizer has limited this album to matched photos only.' });
      }
      const query = req.query as { page?: string; limit?: string };
      const page = Math.max(parseInt(query.page || '1', 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(query.limit || '50', 10) || 50, 1), 100);
      const { photos, total } = await db.getPhotos(event.id, page, limit);
      return { photos: photos.map(p => withUrls(event, p)), total, page, limit };
    });

    fastify.get('/api/events/:slug/photos/:fileId/:kind', async (req, reply) => {
      const { fileId, kind } = req.params as { slug: string; fileId: string; kind: string };
      const event = await findEvent(req);
      if (!event || !['thumb', 'preview', 'original'].includes(kind)) {
        return reply.status(404).send({ error: 'Photo not found' });
      }
      if (!isPhotoSignature(event.id, fileId, (req.query as { sig?: string }).sig)) {
        return reply.status(403).send({ error: 'This photo link has expired. Reload the page.' });
      }
      // Must be a photo we indexed, which also rules out paths like ../../secret.
      const [photo] = await db.getPhotosByIds(event.id, [fileId]);
      const file = photo && (kind === 'original'
        ? path.join(event.folderPath, photo.fileId)
        : path.join(previewDir(event.id), `${photo.fileId}.${kind}.jpg`));
      if (!file || !fs.existsSync(file)) return reply.status(404).send({ error: 'Photo not found' });

      reply.header('Cache-Control', 'private, max-age=3600');
      if (kind === 'original') {
        reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(photo.filename)}`);
      }
      const type = kind === 'original' ? ORIGINAL_TYPES[path.extname(file).toLowerCase()] : 'image/jpeg';
      return reply.type(type || 'application/octet-stream').send(fs.createReadStream(file));
    });

    fastify.delete('/api/events/:slug/profiles/:profileId', async (req, reply) => {
      const { profileId } = req.params as { profileId: string };
      const event = await findEvent(req);
      if (!event) return reply.status(404).send({ error: 'Album not found' });
      if (!hasAccess(req, event.id)) return reply.status(401).send({ error: 'Enter the album passcode first.' });
      if (!isEraseToken(event.id, profileId, req.headers['x-erase-token'])) {
        return reply.status(403).send({ error: 'You can only remove face data that matched your own selfie.' });
      }
      await db.deleteProfile(event.id, profileId);
      return { success: true };
    });
  };
};

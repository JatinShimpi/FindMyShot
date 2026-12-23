import { createClient, Client } from '@libsql/client';
import { IDatabaseService } from './interface.js';
import { EventMetadata, ProfileRecord, PhotoRecord } from '../types/index.js';

export class SqliteDatabaseService implements IDatabaseService {
  private client: Client;

  constructor(dbPath: string = 'findmyshot.db') {
    // If not starting with file:, prepend file:
    const url = dbPath.startsWith('file:') ? dbPath : `file:${dbPath}`;
    this.client = createClient({ url });
  }

  async init(): Promise<void> {
    // Overwrite deleted rows, so erased face data can't be recovered from the file.
    await this.client.execute(`PRAGMA secure_delete = ON`);
    await this.client.execute(`
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE,
        name TEXT,
        folder_path TEXT,
        passcode_hash TEXT,
        allow_browse_all INTEGER,
        status TEXT,
        photo_count INTEGER DEFAULT 0,
        face_count INTEGER DEFAULT 0,
        profile_count INTEGER DEFAULT 0,
        created_at INTEGER
      );
    `);

    await this.client.execute(`
      CREATE TABLE IF NOT EXISTS profiles (
        profile_id TEXT,
        event_id TEXT,
        face_count INTEGER,
        matched_file_ids TEXT,
        exemplar_vectors TEXT,
        PRIMARY KEY (event_id, profile_id)
      );
    `);

    await this.client.execute(`
      CREATE TABLE IF NOT EXISTS photos (
        file_id TEXT,
        event_id TEXT,
        filename TEXT,
        width INTEGER,
        height INTEGER,
        created_at INTEGER,
        PRIMARY KEY (event_id, file_id)
      );
    `);
  }

  async createEvent(event: EventMetadata): Promise<void> {
    await this.client.execute({
      sql: `INSERT INTO events (
        id, slug, name, folder_path, passcode_hash, allow_browse_all, 
        status, photo_count, face_count, profile_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        event.id,
        event.slug,
        event.name,
        event.folderPath,
        event.passcodeHash,
        event.allowBrowseAll ? 1 : 0,
        event.status,
        event.photoCount,
        event.faceCount,
        event.profileCount,
        event.createdAt
      ]
    });
  }

  async listEvents(): Promise<EventMetadata[]> {
    const rs = await this.client.execute(`SELECT * FROM events ORDER BY created_at DESC`);
    return rs.rows.map(row => this.mapEventRow(row));
  }

  async deleteEvent(id: string): Promise<void> {
    await this.client.batch([
      { sql: `DELETE FROM profiles WHERE event_id = ?`, args: [id] },
      { sql: `DELETE FROM photos WHERE event_id = ?`, args: [id] },
      { sql: `DELETE FROM events WHERE id = ?`, args: [id] }
    ], 'write');
  }

  async failInterruptedEvents(): Promise<void> {
    await this.client.execute(`UPDATE events SET status = 'failed' WHERE status = 'indexing'`);
  }

  async getEventBySlug(slug: string): Promise<EventMetadata | null> {
    const rs = await this.client.execute({
      sql: `SELECT * FROM events WHERE slug = ? LIMIT 1`,
      args: [slug]
    });
    if (rs.rows.length === 0) return null;
    return this.mapEventRow(rs.rows[0]);
  }

  async updateEventStatus(
    id: string,
    status: EventMetadata['status'],
    stats?: { photoCount: number; faceCount: number; profileCount: number }
  ): Promise<void> {
    if (stats) {
      await this.client.execute({
        sql: `UPDATE events SET status = ?, photo_count = ?, face_count = ?, profile_count = ? WHERE id = ?`,
        args: [status, stats.photoCount, stats.faceCount, stats.profileCount, id]
      });
    } else {
      await this.client.execute({
        sql: `UPDATE events SET status = ? WHERE id = ?`,
        args: [status, id]
      });
    }
  }

  async saveProfiles(eventId: string, profiles: ProfileRecord[]): Promise<void> {
    for (const p of profiles) {
      await this.client.execute({
        sql: `INSERT OR REPLACE INTO profiles (
          profile_id, event_id, face_count, matched_file_ids, exemplar_vectors
        ) VALUES (?, ?, ?, ?, ?)`,
        args: [
          p.profileId,
          eventId,
          p.faceCount,
          JSON.stringify(p.matchedFileIds),
          JSON.stringify(p.exemplarVectors)
        ]
      });
    }
  }

  async getProfiles(eventId: string): Promise<ProfileRecord[]> {
    const rs = await this.client.execute({
      sql: `SELECT * FROM profiles WHERE event_id = ?`,
      args: [eventId]
    });

    return rs.rows.map((row: any) => ({
      profileId: String(row.profile_id),
      eventId: String(row.event_id),
      faceCount: Number(row.face_count),
      matchedFileIds: JSON.parse(String(row.matched_file_ids || '[]')),
      exemplarVectors: JSON.parse(String(row.exemplar_vectors || '[]'))
    }));
  }

  async savePhotos(eventId: string, photos: PhotoRecord[]): Promise<void> {
    for (const ph of photos) {
      await this.client.execute({
        sql: `INSERT OR REPLACE INTO photos (
          file_id, event_id, filename, width, height, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        args: [
          ph.fileId,
          eventId,
          ph.filename,
          ph.width,
          ph.height,
          ph.createdAt
        ]
      });
    }
  }

  async getPhotos(eventId: string, page: number = 1, limit: number = 50): Promise<{ photos: PhotoRecord[]; total: number }> {
    const offset = (page - 1) * limit;
    const countRs = await this.client.execute({
      sql: `SELECT COUNT(*) as count FROM photos WHERE event_id = ?`,
      args: [eventId]
    });
    const total = Number(countRs.rows[0]?.count || 0);

    const rs = await this.client.execute({
      sql: `SELECT * FROM photos WHERE event_id = ? ORDER BY filename LIMIT ? OFFSET ?`,
      args: [eventId, limit, offset]
    });

    const photos: PhotoRecord[] = rs.rows.map((row: any) => ({
      fileId: String(row.file_id),
      eventId: String(row.event_id),
      filename: String(row.filename),
      width: Number(row.width),
      height: Number(row.height),
      createdAt: Number(row.created_at)
    }));

    return { photos, total };
  }

  async getPhotosByIds(eventId: string, fileIds: string[]): Promise<PhotoRecord[]> {
    if (fileIds.length === 0) return [];
    const placeholders = fileIds.map(() => '?').join(',');
    const rs = await this.client.execute({
      sql: `SELECT * FROM photos WHERE event_id = ? AND file_id IN (${placeholders}) ORDER BY filename`,
      args: [eventId, ...fileIds]
    });

    return rs.rows.map((row: any) => ({
      fileId: String(row.file_id),
      eventId: String(row.event_id),
      filename: String(row.filename),
      width: Number(row.width),
      height: Number(row.height),
      createdAt: Number(row.created_at)
    }));
  }

  async deleteProfile(eventId: string, profileId: string): Promise<void> {
    await this.client.execute({
      sql: `DELETE FROM profiles WHERE event_id = ? AND profile_id = ?`,
      args: [eventId, profileId]
    });
  }

  private mapEventRow(row: any): EventMetadata {
    return {
      id: String(row.id),
      slug: String(row.slug),
      name: String(row.name),
      folderPath: String(row.folder_path),
      passcodeHash: String(row.passcode_hash),
      allowBrowseAll: Boolean(row.allow_browse_all),
      status: row.status as EventMetadata['status'],
      photoCount: Number(row.photo_count),
      faceCount: Number(row.face_count),
      profileCount: Number(row.profile_count),
      createdAt: Number(row.created_at)
    };
  }
}

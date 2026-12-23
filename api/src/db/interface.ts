import { EventMetadata, ProfileRecord, PhotoRecord } from '../types/index.js';

export interface IDatabaseService {
  init(): Promise<void>;
  createEvent(event: EventMetadata): Promise<void>;
  listEvents(): Promise<EventMetadata[]>;
  deleteEvent(id: string): Promise<void>;
  /** Scans can't survive a restart, so mark any that were still running as failed. */
  failInterruptedEvents(): Promise<void>;
  getEventBySlug(slug: string): Promise<EventMetadata | null>;
  updateEventStatus(
    id: string,
    status: EventMetadata['status'],
    stats?: { photoCount: number; faceCount: number; profileCount: number }
  ): Promise<void>;
  saveProfiles(eventId: string, profiles: ProfileRecord[]): Promise<void>;
  getProfiles(eventId: string): Promise<ProfileRecord[]>;
  savePhotos(eventId: string, photos: PhotoRecord[]): Promise<void>;
  getPhotos(eventId: string, page: number, limit: number): Promise<{ photos: PhotoRecord[]; total: number }>;
  getPhotosByIds(eventId: string, fileIds: string[]): Promise<PhotoRecord[]>;
  deleteProfile(eventId: string, profileId: string): Promise<void>;
}

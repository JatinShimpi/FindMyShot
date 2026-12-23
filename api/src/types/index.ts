export type EventStatus = 'pending' | 'indexing' | 'ready' | 'failed';

export interface EventMetadata {
  id: string;
  slug: string;
  name: string;
  folderPath: string;
  passcodeHash: string;
  allowBrowseAll: boolean;
  status: EventStatus;
  photoCount: number;
  faceCount: number;
  profileCount: number;
  createdAt: number;
}

export interface ProfileRecord {
  profileId: string;
  eventId: string;
  faceCount: number;
  matchedFileIds: string[];
  exemplarVectors: string[]; // Base64-encoded Float16 byte vectors
}

export interface PhotoRecord {
  fileId: string;
  eventId: string;
  filename: string;
  width: number;
  height: number;
  createdAt: number;
}

export interface CreateEventInput {
  name: string;
  folderPath: string;
  passcode?: string;
  allowBrowseAll?: boolean;
}

export interface IndexingResult {
  photoCount: number;
  faceCount: number;
  skippedFiles: string[];
  profiles: Array<{
    profile_id: string;
    face_count: number;
    matched_file_ids: string[];
    exemplar_vectors: string[];
  }>;
  photos: Array<{
    file_id: string;
    filename: string;
    width: number;
    height: number;
  }>;
}

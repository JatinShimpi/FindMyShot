import { ProfileRecord, IndexingResult } from '../types/index.js';

export interface IMlService {
  indexFolder(
    folderPath: string,
    eventId: string,
    previewDir: string,
    onProgress?: (processed: number, total: number) => void
  ): Promise<IndexingResult>;
  matchSelfies(
    selfies: Array<{ buffer: Buffer; filename: string; mimetype: string }>,
    profiles: ProfileRecord[]
  ): Promise<{
    matchedFileIds: string[];
    matchedProfiles: Array<{ profileId: string; score: number; photoCount: number }>;
    totalMatches: number;
    error?: string;
  }>;
}

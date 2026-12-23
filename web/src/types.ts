export interface EventData {
  slug: string;
  name: string;
  status: 'pending' | 'indexing' | 'ready' | 'failed';
  photoCount: number;
  profileCount: number;
  allowBrowseAll: boolean;
  createdAt: number;
  progress: { processed: number; total: number } | null;
  authorized?: boolean;
  message?: string | null;
}

export interface PhotoData {
  fileId: string;
  filename: string;
  thumbnailUrl: string;
  previewUrl: string;
  originalUrl: string;
  width: number;
  height: number;
}

export interface MatchProfile {
  profileId: string;
  score: number;
  photoCount: number;
  eraseToken: string;
}

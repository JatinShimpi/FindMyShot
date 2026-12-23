import { IMlService } from './interface.js';
import { ProfileRecord, IndexingResult } from '../types/index.js';

export class HttpMlService implements IMlService {
  private endpointUrl: string;

  constructor(endpointUrl: string = 'http://127.0.0.1:8001') {
    this.endpointUrl = endpointUrl.replace(/\/$/, '');
  }

  async indexFolder(
    folderPath: string,
    eventId: string,
    previewDir: string,
    onProgress?: (processed: number, total: number) => void
  ): Promise<IndexingResult> {
    // Indexing is a slow, one-time batch job (hundreds of large photos processed
    // sequentially) — a single HTTP request left open that long hits timeouts at
    // multiple layers (Node's fetch/undici defaults to a 5-minute headers
    // timeout, and that's not even the only one that could bite). Instead, kick
    // the job off (fast, returns immediately) and poll short-lived status
    // requests until it's done — no single connection stays open for minutes.
    const startRes = await fetch(`${this.endpointUrl}/index-local-folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder_path: folderPath,
        event_id: eventId,
        preview_dir: previewDir
      })
    });

    if (!startRes.ok) {
      const errText = await startRes.text();
      throw new Error(`ML indexing failed to start (${startRes.status}): ${errText}`);
    }

    // Big albums can take hours on a laptop, so only give up when nothing moves.
    const maxStallMs = 10 * 60 * 1000;
    const pollIntervalMs = 3000;
    let lastProcessed = -1;
    let lastProgressAt = Date.now();

    while (true) {
      if (Date.now() - lastProgressAt > maxStallMs) {
        throw new Error('Scanning stopped making progress for 10 minutes.');
      }

      await new Promise(resolve => setTimeout(resolve, pollIntervalMs));

      const statusRes = await fetch(`${this.endpointUrl}/index-status/${eventId}`);
      if (!statusRes.ok) {
        const errText = await statusRes.text();
        throw new Error(`ML indexing status check failed (${statusRes.status}): ${errText}`);
      }

      const job: any = await statusRes.json();

      if (job.progress && job.progress.processed !== lastProcessed) {
        lastProcessed = job.progress.processed;
        lastProgressAt = Date.now();
        onProgress?.(job.progress.processed, job.progress.total);
      }

      if (job.status === 'error') {
        throw new Error(job.error);
      }

      if (job.status === 'done') {
        const data = job.result;
        return {
          photoCount: data.photo_count,
          faceCount: data.face_count,
          skippedFiles: data.skipped_files || [],
          profiles: data.profiles,
          photos: data.photos
        };
      }
      // status === 'processing' — keep polling
    }
  }

  async matchSelfies(
    selfies: Array<{ buffer: Buffer; filename: string; mimetype: string }>,
    profiles: ProfileRecord[]
  ): Promise<{
    matchedFileIds: string[];
    matchedProfiles: Array<{ profileId: string; score: number; photoCount: number }>;
    totalMatches: number;
    error?: string;
  }> {
    // Format profiles to match python expectation
    const formattedProfiles = profiles.map(p => ({
      profile_id: p.profileId,
      face_count: p.faceCount,
      matched_file_ids: p.matchedFileIds,
      exemplar_vectors: p.exemplarVectors
    }));

    const formData = new FormData();
    for (const selfie of selfies) {
      const blob = new Blob([selfie.buffer], { type: selfie.mimetype });
      formData.append('selfies', blob, selfie.filename);
    }
    formData.append('profiles_json', JSON.stringify(formattedProfiles));

    const res = await fetch(`${this.endpointUrl}/match-selfies`, {
      method: 'POST',
      body: formData
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`ML matching failed (${res.status}): ${errText}`);
    }

    const data: any = await res.json();
    return {
      matchedFileIds: data.matched_file_ids || [],
      matchedProfiles: (data.matched_profiles || []).map((mp: any) => ({
        profileId: mp.profile_id,
        score: mp.score,
        photoCount: mp.photo_count
      })),
      totalMatches: data.total_matches || 0,
      error: data.error
    };
  }
}

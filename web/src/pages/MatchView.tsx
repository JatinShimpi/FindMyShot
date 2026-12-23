import React, { useState } from 'react';
import { CameraCapture } from '../components/CameraCapture.js';
import { PhotoModal } from '../components/PhotoModal.js';
import { PhotoData, MatchProfile } from '../types.js';
import { albumFetch } from '../api.js';
import { ArrowLeft, CheckCircle2, Trash2, ExternalLink, AlertCircle, RefreshCw } from 'lucide-react';

interface MatchViewProps {
  slug: string;
  onBack: () => void;
}

export const MatchView: React.FC<MatchViewProps> = ({ slug, onBack }) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [matchedPhotos, setMatchedPhotos] = useState<PhotoData[] | null>(null);
  const [matchedProfiles, setMatchedProfiles] = useState<MatchProfile[]>([]);
  const [selectedPhoto, setSelectedPhoto] = useState<PhotoData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [erased, setErased] = useState(false);

  const handleCaptureComplete = async (blobs: Blob[]) => {
    setIsProcessing(true);
    setError(null);

    const formData = new FormData();
    blobs.forEach((blob, idx) => {
      formData.append('selfies', blob, `selfie_${idx + 1}.jpg`);
    });

    try {
      const data = await albumFetch(slug, '/match', { method: 'POST', body: formData });
      setMatchedPhotos(data.matchedPhotos || []);
      setMatchedProfiles(data.matchedProfiles || []);
    } catch (err: any) {
      setError(err.message || 'Face matching failed');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleErasure = async () => {
    if (!confirm('Are you sure you want to permanently delete your face data from this album? The photos themselves are not deleted.')) {
      return;
    }

    try {
      // One person can be split over several groups, so remove every match.
      for (const profile of matchedProfiles) {
        await albumFetch(slug, `/profiles/${profile.profileId}`, {
          method: 'DELETE',
          headers: { 'X-Erase-Token': profile.eraseToken }
        });
      }
      setErased(true);
      setMatchedPhotos([]);
    } catch (err: any) {
      setError(err.message || 'Could not remove your face data.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Back button */}
      <button
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-mono text-neutral-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Event
      </button>

      {/* Selected Photo Modal */}
      <PhotoModal photo={selectedPhoto} onClose={() => setSelectedPhoto(null)} />

      {error && (
        <div className="mb-6 p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex items-center gap-3 text-xs text-neutral-300">
          <AlertCircle className="w-5 h-5 text-white shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {matchedPhotos === null ? (
        /* Camera Capture Phase */
        <div className="py-4">
          <CameraCapture
            onCaptureComplete={handleCaptureComplete}
            isProcessing={isProcessing}
          />
        </div>
      ) : (
        /* Results Phase */
        <div className="space-y-6">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-white" />
                <h2 className="text-xl font-bold text-white">
                  Found {matchedPhotos.length} Matching Photo{matchedPhotos.length === 1 ? '' : 's'}
                </h2>
              </div>
              <p className="text-xs text-neutral-400 mt-1">
                Open a photo to download the original.
              </p>
            </div>

            <button
              onClick={() => {
                setMatchedPhotos(null);
                setMatchedProfiles([]);
                setErased(false);
              }}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white font-medium text-xs rounded-lg flex items-center gap-1.5 border border-neutral-700 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Try Another Selfie
            </button>
          </div>

          {erased ? (
            <div className="p-8 bg-neutral-900 border border-neutral-800 rounded-xl text-center text-xs text-neutral-400">
              Your face data has been deleted from this album.
            </div>
          ) : matchedPhotos.length === 0 ? (
            <div className="p-12 bg-neutral-900 border border-neutral-800 rounded-xl text-center">
              <p className="text-sm font-medium text-white">No matching photos found</p>
              <p className="text-xs text-neutral-400 mt-1.5 max-w-sm mx-auto">
                Ensure you take the selfie in bright lighting without heavy sunglasses or face coverings.
              </p>
            </div>
          ) : (
            /* Photos Masonry/Grid */
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {matchedPhotos.map(photo => (
                <div
                  key={photo.fileId}
                  onClick={() => setSelectedPhoto(photo)}
                  className="group relative aspect-square rounded-xl overflow-hidden bg-neutral-900 border border-neutral-800 cursor-pointer hover:border-neutral-600 transition-colors"
                >
                  <img
                    src={photo.thumbnailUrl}
                    alt={photo.filename}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span className="px-2.5 py-1 bg-black/80 text-white text-[11px] font-mono rounded border border-neutral-700 flex items-center gap-1">
                      <ExternalLink className="w-3 h-3" /> View
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Privacy & Erasure Action */}
          {matchedProfiles.length > 0 && !erased && (
            <div className="pt-6 border-t border-neutral-800 flex justify-end">
              <button
                onClick={() => handleErasure()}
                className="text-xs text-neutral-500 hover:text-white flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove my face data from this album</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react';
import { PhotoData } from '../types.js';
import { albumFetch } from '../api.js';
import { PhotoModal } from '../components/PhotoModal.js';

interface GalleryViewProps {
  slug: string;
  onBack: () => void;
}

export const GalleryView: React.FC<GalleryViewProps> = ({ slug, onBack }) => {
  const [photos, setPhotos] = useState<PhotoData[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(48);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<PhotoData | null>(null);

  useEffect(() => {
    fetchPhotos(page);
  }, [slug, page]);

  const fetchPhotos = async (p: number) => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await albumFetch(slug, `/photos?page=${p}&limit=${limit}`);
      setPhotos(data.photos || []);
      setTotal(data.total || 0);
    } catch (err: any) {
      setError(err.message || 'Error loading gallery');
    } finally {
      setIsLoading(false);
    }
  };

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Top Header */}
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-neutral-800">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-mono text-neutral-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Event
        </button>

        <div className="text-xs font-mono text-neutral-400">
          Showing {photos.length} of {total} Photos
        </div>
      </div>

      <PhotoModal photo={selectedPhoto} onClose={() => setSelectedPhoto(null)} />

      {error ? (
        <div className="p-12 bg-neutral-900 border border-neutral-800 rounded-xl text-center max-w-md mx-auto">
          <AlertCircle className="w-6 h-6 text-white mx-auto mb-3" />
          <p className="text-sm font-semibold text-white">Could not open the gallery</p>
          <p className="text-xs text-neutral-400 mt-1">{error}</p>
        </div>
      ) : isLoading ? (
        <div className="min-h-[40vh] flex items-center justify-center">
          <div className="text-xs font-mono text-neutral-400 animate-pulse">Loading photos...</div>
        </div>
      ) : photos.length === 0 ? (
        <div className="p-12 bg-neutral-900 border border-neutral-800 rounded-xl text-center text-xs text-neutral-400">
          No photos found in this album.
        </div>
      ) : (
        <div className="space-y-8">
          {/* Photos Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {photos.map(photo => (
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
                  <span className="px-2 py-0.5 bg-black/80 text-white text-[10px] font-mono rounded border border-neutral-700 flex items-center gap-1">
                    <ExternalLink className="w-3 h-3" /> View
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-4 pt-4 border-t border-neutral-800">
              <button
                onClick={() => setPage(p => Math.max(p - 1, 1))}
                disabled={page <= 1}
                className="p-2 rounded-lg border border-neutral-800 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="text-xs font-mono text-neutral-400">
                Page {page} of {totalPages}
              </span>

              <button
                onClick={() => setPage(p => Math.min(p + 1, totalPages))}
                disabled={page >= totalPages}
                className="p-2 rounded-lg border border-neutral-800 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import { X, Download } from 'lucide-react';
import { PhotoData } from '../types.js';

interface PhotoModalProps {
  photo: PhotoData | null;
  onClose: () => void;
}

export const PhotoModal: React.FC<PhotoModalProps> = ({ photo, onClose }) => {
  if (!photo) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-6" onClick={onClose}>
      <div 
        className="relative max-w-5xl max-h-[90vh] bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden flex flex-col shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between p-3.5 border-b border-neutral-800 bg-neutral-950/80">
          <div className="flex items-center gap-2 text-xs font-mono text-neutral-300">
            <span className="font-semibold text-white">{photo.filename}</span>
            {photo.width && photo.height && (
              <span className="text-neutral-500">({photo.width} × {photo.height})</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <a
              href={photo.originalUrl}
              className="px-2.5 py-1 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-md flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" /> Download original
            </a>
            <button
              onClick={onClose}
              className="p-1 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Photo View */}
        <div className="flex-1 overflow-auto flex items-center justify-center p-2 bg-black min-h-[300px]">
          <img
            src={photo.previewUrl}
            alt={photo.filename}
            className="max-h-[75vh] w-auto max-w-full object-contain rounded"
          />
        </div>
      </div>
    </div>
  );
};

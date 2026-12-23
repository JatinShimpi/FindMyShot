import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { EventData } from '../types.js';
import { albumFetch } from '../api.js';

export const AlbumList: React.FC<{ onOpen: (slug: string) => void }> = ({ onOpen }) => {
  const [albums, setAlbums] = useState<EventData[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const res = await fetch('/api/events').catch(() => null);
    if (res?.ok) setAlbums((await res.json()).events);
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, []);

  const remove = async (album: EventData) => {
    if (!confirm(`Delete "${album.name}" and its face data? Your original photos are not touched.`)) return;
    setError(null);
    try {
      await albumFetch(album.slug, '', { method: 'DELETE' });
    } catch (err: any) {
      setError(err.message);
    }
    load();
  };

  const status = (a: EventData) => {
    if (a.status === 'ready') return `${a.photoCount} photos, ${a.profileCount} people`;
    if (a.status === 'failed') return 'Scan failed';
    return a.progress?.total ? `Scanning ${a.progress.processed} / ${a.progress.total}` : 'Starting scan';
  };

  if (albums.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold text-white mb-3">Your albums</h2>
      {error && <p className="text-xs text-neutral-300 mb-3">{error}</p>}
      <ul className="space-y-2">
        {albums.map(album => (
          <li key={album.slug} className="flex items-center bg-neutral-900 border border-neutral-800 rounded-xl">
            <button onClick={() => onOpen(album.slug)} className="flex-1 min-w-0 p-4 text-left">
              <div className="text-sm font-medium text-white truncate">{album.name}</div>
              <div className="text-xs text-neutral-400 mt-0.5">{status(album)}</div>
            </button>
            <button
              onClick={() => remove(album)}
              aria-label={`Delete ${album.name}`}
              className="p-4 text-neutral-500 hover:text-white transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

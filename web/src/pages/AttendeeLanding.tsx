import { useEffect, useState } from 'react';
import { Camera, Images, Lock, AlertCircle } from 'lucide-react';
import { EventData } from '../types.js';
import { PasscodeModal } from '../components/PasscodeModal.js';
import { ScanProgress } from '../components/ScanProgress.js';
import { albumFetch, saveSession } from '../api.js';

interface AttendeeLandingProps {
  slug: string;
  onNavigate: (view: 'find' | 'gallery') => void;
}

export const AttendeeLanding: React.FC<AttendeeLandingProps> = ({ slug, onNavigate }) => {
  const [event, setEvent] = useState<EventData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPasscodeModal, setShowPasscodeModal] = useState(false);

  const isScanning = event?.status === 'indexing';

  useEffect(() => {
    openAlbum();
  }, [slug]);

  useEffect(() => {
    if (!isScanning) return;
    const timer = setInterval(() => {
      albumFetch(slug).then(setEvent).catch(() => {}); // try again on the next tick
    }, 2000);
    return () => clearInterval(timer);
  }, [slug, isScanning]);

  const verify = async (passcode: string) => {
    const { token } = await albumFetch(slug, '/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode })
    });
    saveSession(slug, token);
    setShowPasscodeModal(false);
  };

  const openAlbum = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data: EventData = await albumFetch(slug);
      setEvent(data);

      // QR codes carry the passcode; take it out of the address bar once read.
      const code = new URLSearchParams(window.location.search).get('code');
      if (code) window.history.replaceState({}, document.title, window.location.pathname);
      if (data.authorized) return;

      try {
        if (!code) throw new Error('No passcode in link');
        await verify(code);
      } catch {
        setShowPasscodeModal(true);
      }
    } catch (err: any) {
      setError(err.message || 'Could not load this album');
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-xs font-mono text-neutral-400 animate-pulse">Loading album...</div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <div className="w-12 h-12 rounded-full bg-neutral-900 border border-neutral-800 text-white flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="w-5 h-5" />
        </div>
        <h2 className="text-xl font-bold text-white">Album unavailable</h2>
        <p className="text-xs text-neutral-400 mt-2">{error || 'This event link does not exist.'}</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 text-center">
      {/* Passcode Modal */}
      {showPasscodeModal && (
        <PasscodeModal
          eventName={event.name}
          onVerify={verify}
        />
      )}

      {/* Main Card */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-8 shadow-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-white mb-2">{event.name}</h1>
        <p className="text-xs font-mono text-neutral-400">
          {event.photoCount} Photos, {event.profileCount} People Found
        </p>

        {event.message && <p className="mt-3 text-xs text-neutral-300">{event.message}</p>}
        {event.status === 'indexing' && (
          <div className="mt-8 max-w-md mx-auto"><ScanProgress event={event} /></div>
        )}
        {event.status === 'failed' && (
          <p className="mt-6 text-sm text-neutral-300">This scan did not finish. Delete the album on the home page and create it again.</p>
        )}

        {/* Action CTAs */}
        {event.status === 'ready' && <div className="mt-8 space-y-3.5 max-w-md mx-auto">
          {/* Primary CTA: Find My Photos */}
          <button
            onClick={() => onNavigate('find')}
            className="w-full py-4 px-6 bg-white hover:bg-neutral-200 text-black font-semibold text-sm rounded-xl flex items-center justify-center gap-2.5 transition-colors shadow-lg"
          >
            <Camera className="w-5 h-5 stroke-[2.2]" />
            <span>Find My Photos</span>
          </button>

          {/* Secondary CTA: Browse All Photos (Controlled by allowBrowseAll) */}
          {event.allowBrowseAll ? (
            <button
              onClick={() => onNavigate('gallery')}
              className="w-full py-3.5 px-6 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 text-white font-medium text-xs rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <Images className="w-4 h-4 text-neutral-400" />
              <span>Browse All Photos ({event.photoCount})</span>
            </button>
          ) : (
            <div className="p-3 bg-neutral-950/60 border border-neutral-800 rounded-xl text-left flex items-start gap-2.5 text-[11px] text-neutral-400">
              <Lock className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5" />
              <span>
                The organizer has restricted this album to face-match retrieval only. You will only see photos you appear in.
              </span>
            </div>
          )}
        </div>}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Folder, KeyRound, Check, Copy, ArrowRight, AlertCircle } from 'lucide-react';
import { AlbumList } from '../components/AlbumList.js';
import { ScanProgress } from '../components/ScanProgress.js';
import { albumFetch } from '../api.js';
import { EventData } from '../types.js';

interface EventCreatorProps {
  onEventCreated: (slug: string) => void;
}

export const EventCreator: React.FC<EventCreatorProps> = ({ onEventCreated }) => {
  const [name, setName] = useState('');
  const [folderPath, setFolderPath] = useState('');
  const [passcode, setPasscode] = useState('');
  const [allowBrowseAll, setAllowBrowseAll] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdEvent, setCreatedEvent] = useState<(EventData & { passcode: string; shareUrl: string | null }) | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !folderPath.trim()) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          folderPath: folderPath.trim(),
          passcode: passcode.trim() || undefined,
          allowBrowseAll
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to create event');
      }

      const data = await res.json();
      setCreatedEvent(data);
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setIsSubmitting(false);
    }
  };

  const slug = createdEvent?.slug;
  const isScanning = createdEvent?.status === 'indexing';
  useEffect(() => {
    if (!slug || !isScanning) return;
    const timer = setInterval(() => {
      albumFetch(slug)
        .then(latest => setCreatedEvent(prev => prev && { ...prev, ...latest }))
        .catch(() => {}); // try again on the next tick
    }, 2000);
    return () => clearInterval(timer);
  }, [slug, isScanning]);

  const handleCopyLink = () => {
    if (!createdEvent?.shareUrl) return;
    navigator.clipboard.writeText(createdEvent.shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      {!createdEvent ? (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-2xl">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Create a photo album</h1>
            <p className="text-sm text-neutral-400 mt-1.5">
              Scan a folder once. Then anyone can find their own photos with a selfie. Everything stays on this laptop.
            </p>
          </div>

          {error && (
            <div className="mb-6 p-3.5 bg-neutral-950 border border-neutral-800 rounded-lg flex items-center gap-3 text-xs text-neutral-300">
              <AlertCircle className="w-4 h-4 text-white shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Event Name */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-neutral-400 mb-2">
                1. Event Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Kedarkantha Summit Trek — Oct 2026"
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-3 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-white transition-colors"
              />
            </div>

            {/* Folder URL or Local Path */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-neutral-400 mb-2">
                2. Photo Folder
              </label>
              <div className="relative">
                <Folder className="w-4 h-4 text-neutral-500 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  placeholder="C:/Users/you/Pictures/Trek"
                  value={folderPath}
                  onChange={e => setFolderPath(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg pl-10 pr-4 py-3 text-sm font-mono text-white placeholder-neutral-600 focus:outline-none focus:border-white transition-colors"
                />
              </div>
              <p className="text-[11px] text-neutral-500 mt-1.5">
                Paste the full path of a folder on this laptop. Photos in subfolders are not scanned.
              </p>
            </div>

            {/* Attendee Passcode */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-neutral-400 mb-2">
                3. Passcode (Optional)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-neutral-500 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{4,6}"
                  title="4 to 6 digits"
                  maxLength={6}
                  placeholder="4 to 6 digits, or leave empty to generate one"
                  value={passcode}
                  onChange={e => setPasscode(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg pl-10 pr-4 py-3 text-sm font-mono text-white placeholder-neutral-600 focus:outline-none focus:border-white transition-colors"
                />
              </div>
              <p className="text-[11px] text-neutral-500 mt-1.5">
                Only needed by people who open the album from another device.
              </p>
            </div>

            {/* Organizer Control: Allow Browse All */}
            <div className="p-4 bg-neutral-950 border border-neutral-800 rounded-xl space-y-3">
              <div className="text-xs font-mono uppercase tracking-wider text-neutral-400">
                4. Privacy & Access Controls
              </div>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowBrowseAll}
                  onChange={e => setAllowBrowseAll(e.target.checked)}
                  className="mt-0.5 rounded border-neutral-700 bg-neutral-900 text-white focus:ring-0 focus:outline-none"
                />
                <div>
                  <div className="text-sm font-medium text-white">Allow attendees to browse full event gallery</div>
                  <div className="text-xs text-neutral-500 mt-0.5">
                    If turned OFF, attendees can only see photos their own face matches. They cannot view other people's photos.
                  </div>
                </div>
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 px-6 bg-white hover:bg-neutral-200 text-black font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {isSubmitting ? (
                <span>Creating album...</span>
              ) : (
                <>
                  <span>Create Album & Scan Photos</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      ) : (
        /* Event Created Success View */
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-2xl text-center space-y-6">
          <div className="w-12 h-12 rounded-full bg-white/10 text-white flex items-center justify-center mx-auto border border-neutral-700">
            <Check className="w-6 h-6 stroke-[2.5]" />
          </div>

          <div>
            <h2 className="text-2xl font-bold text-white">
              {isScanning ? 'Scanning your photos' : createdEvent.status === 'failed' ? 'Scan failed' : 'Album ready'}
            </h2>
            <p className="text-xs font-mono text-neutral-400 mt-1">{createdEvent.name}</p>
            {createdEvent.message && <p className="text-xs text-neutral-300 mt-3">{createdEvent.message}</p>}
          </div>

          {isScanning && (
            <div className="max-w-sm mx-auto space-y-3">
              <ScanProgress event={createdEvent} />
              <p className="text-xs text-neutral-500">Large folders can take an hour or more. Keep FindMyShot running.</p>
            </div>
          )}

          {/* QR Code Card */}
          <div className="p-6 bg-neutral-950 border border-neutral-800 rounded-xl max-w-sm mx-auto flex flex-col items-center">
            {createdEvent.shareUrl && (
              <div className="p-3 bg-white rounded-lg shadow">
                <QRCodeSVG value={createdEvent.shareUrl} size={180} level="M" />
              </div>
            )}

            <div className="mt-4 text-center">
              <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">Passcode</span>
              <div className="text-2xl font-mono font-bold tracking-[0.25em] text-white mt-0.5">
                {createdEvent.passcode}
              </div>
            </div>

            <p className="text-[11px] text-neutral-500 mt-3 leading-relaxed">
              {createdEvent.shareUrl
                ? 'People on the same Wi-Fi can scan this code to open the album. Save the passcode, it is shown only once.'
                : 'Save this passcode, it is shown only once. To let phones on your Wi-Fi open albums, start FindMyShot with "npm run share".'}
            </p>
          </div>

          {/* Link Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            {createdEvent.shareUrl && <button
              onClick={handleCopyLink}
              className="w-full sm:w-auto px-5 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white font-medium text-xs rounded-lg flex items-center justify-center gap-2 border border-neutral-700 transition-colors"
            >
              <Copy className="w-4 h-4" />
              {copied ? 'Link Copied!' : 'Copy Link'}
            </button>}

            <button
              onClick={() => onEventCreated(createdEvent.slug)}
              className="w-full sm:w-auto px-6 py-2.5 bg-white hover:bg-neutral-200 text-black font-semibold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Open Album</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
      {!createdEvent && <AlbumList onOpen={onEventCreated} />}
    </div>
  );
};

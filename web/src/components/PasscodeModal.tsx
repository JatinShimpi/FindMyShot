import React, { useState } from 'react';
import { Lock, ArrowRight, AlertCircle } from 'lucide-react';

interface PasscodeModalProps {
  eventName: string;
  onVerify: (passcode: string) => Promise<void>;
}

export const PasscodeModal: React.FC<PasscodeModalProps> = ({ eventName, onVerify }) => {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setError(null);
    setIsLoading(true);

    try {
      await onVerify(passcode.trim());
    } catch (err: any) {
      setError(err.message || 'Verification failed');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-neutral-900 border border-neutral-800 rounded-xl p-6 shadow-2xl text-center">
        <div className="w-12 h-12 rounded-full bg-white/10 text-white flex items-center justify-center mx-auto mb-4 border border-neutral-700">
          <Lock className="w-5 h-5" />
        </div>

        <h3 className="text-lg font-semibold text-white">Enter passcode</h3>
        <p className="text-xs text-neutral-400 mt-1 mb-5">
          Ask the person who shared it for the passcode to <span className="text-white font-medium">"{eventName}"</span>.
        </p>

        {error && (
          <div className="mb-4 p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg flex items-center gap-2 text-xs text-neutral-300 text-left">
            <AlertCircle className="w-4 h-4 text-white shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="• • • •"
            value={passcode}
            onChange={e => setPasscode(e.target.value)}
            className="w-full text-center tracking-[0.5em] font-mono text-2xl py-3 px-4 rounded-lg bg-neutral-950 border border-neutral-800 text-white placeholder-neutral-700 focus:outline-none focus:border-white transition-colors"
            autoFocus
          />

          <button
            type="submit"
            disabled={passcode.length < 4 || isLoading}
            className="w-full py-2.5 px-4 bg-white hover:bg-neutral-200 text-black font-semibold text-sm rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {isLoading ? 'Verifying...' : 'Open Album'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <p className="text-[11px] text-neutral-500 mt-4">
          Tip: Scanning the trek QR code bypasses this step automatically.
        </p>
      </div>
    </div>
  );
};

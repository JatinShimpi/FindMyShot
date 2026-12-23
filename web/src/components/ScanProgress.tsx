import { EventData } from '../types.js';

export const ScanProgress: React.FC<{ event: EventData }> = ({ event }) => {
  const { processed, total } = event.progress || { processed: 0, total: 0 };
  const percent = total ? Math.round((processed / total) * 100) : 0;
  return (
    <div className="text-left" role="status">
      <div className="flex justify-between text-xs font-mono text-neutral-400 mb-2">
        <span>{total && processed === total ? 'Grouping faces...' : 'Scanning photos...'}</span>
        <span>{total ? `${processed} / ${total}` : 'Starting'}</span>
      </div>
      <div className="h-2 bg-neutral-800 rounded-full overflow-hidden">
        <div className="h-full bg-white transition-all" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
};

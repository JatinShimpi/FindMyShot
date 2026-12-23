import React from 'react';
import { Camera } from 'lucide-react';

interface NavbarProps {
  eventName?: string;
  onHomeClick?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ eventName, onHomeClick }) => {
  return (
    <header className="border-b border-neutral-800 bg-neutral-950/80 backdrop-blur sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
        <div 
          onClick={onHomeClick} 
          className="flex items-center gap-2.5 cursor-pointer group"
        >
          <div className="w-8 h-8 rounded-md bg-white text-black flex items-center justify-center font-bold">
            <Camera className="w-4 h-4 stroke-[2.5]" />
          </div>
          <span className="font-semibold tracking-tight text-white group-hover:text-neutral-300 transition-colors">
            FindMyShot
          </span>
        </div>

        {eventName && (
          <div className="text-sm font-mono text-neutral-400 bg-neutral-900 border border-neutral-800 px-3 py-1 rounded-full truncate max-w-xs sm:max-w-md">
            {eventName}
          </div>
        )}
      </div>
    </header>
  );
};

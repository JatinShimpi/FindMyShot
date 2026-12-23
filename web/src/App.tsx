import { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar.js';
import { EventCreator } from './pages/EventCreator.js';
import { AttendeeLanding } from './pages/AttendeeLanding.js';
import { MatchView } from './pages/MatchView.js';
import { GalleryView } from './pages/GalleryView.js';

export function App() {
  const [currentPath, setCurrentPath] = useState(window.location.pathname);
  const [attendeeView, setAttendeeView] = useState<'landing' | 'find' | 'gallery'>('landing');

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
      setAttendeeView('landing');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = (path: string) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
    setAttendeeView('landing');
  };

  // Parse path: /e/:slug
  const eventMatch = currentPath.match(/^\/e\/([^/]+)/);
  const eventSlug = eventMatch ? eventMatch[1] : null;

  return (
    <div className="min-h-screen flex flex-col bg-neutral-950 text-neutral-100">
      <Navbar
        onHomeClick={() => navigateTo('/')}
      />

      <main className="flex-1">
        {!eventSlug ? (
          /* Organizer Flow */
          <EventCreator onEventCreated={slug => navigateTo(`/e/${slug}`)} />
        ) : (
          /* Attendee Flow */
          attendeeView === 'find' ? (
            <MatchView slug={eventSlug} onBack={() => setAttendeeView('landing')} />
          ) : attendeeView === 'gallery' ? (
            <GalleryView slug={eventSlug} onBack={() => setAttendeeView('landing')} />
          ) : (
            <AttendeeLanding slug={eventSlug} onNavigate={view => setAttendeeView(view)} />
          )
        )}
      </main>

      <footer className="border-t border-neutral-900 py-6 text-center text-xs text-neutral-500 font-mono">
        FindMyShot. Your photos stay on this laptop.{' '}
        <a href="https://github.com/JatinShimpi/FindMyShot" target="_blank" rel="noreferrer" className="underline hover:text-white">
          Source code (AGPL-3.0)
        </a>
      </footer>
    </div>
  );
}

export default App;

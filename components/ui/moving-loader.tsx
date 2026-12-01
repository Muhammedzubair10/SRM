'use client';

import { useEffect } from 'react';
import { Shirt, ShoppingBag, Sparkles } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';

/** How long the first-load brand sting stays up. Matches the `splashFadeOut` delay on `.initial-splash-screen`. */
const SPLASH_MS = 2400;

export function MovingLoader({ initial = false, onDone }: { initial?: boolean; onDone?: () => void } = {}) {
  // The first-load splash is drawn from the live brand mark rather than a recorded clip, so a white-label build can never ship another
  // client's footage and the mark stays sharp on every screen. Same full-screen black field and timing as before.
  useEffect(() => {
    if (!initial) return;
    const timer = window.setTimeout(() => onDone?.(), SPLASH_MS);
    return () => window.clearTimeout(timer);
  }, [initial, onDone]);
  if (initial) {
    return (
      <div className="initial-splash-screen initial-splash-brand" role="status" aria-label="SRM">
        <div className="splash-brand-stack">
          <span className="splash-brand-mark"><BrandMark /></span>
          <span className="splash-brand-line" />
        </div>
      </div>
    );
  }
  return <div className="route-loader" role="status" aria-live="polite" aria-label="Loading next page"><div className="loader-orbit"><span><Shirt size={20} /></span><span><ShoppingBag size={17} /></span><span><Sparkles size={16} /></span></div><p>SRM</p></div>;
}

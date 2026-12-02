'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import Lenis from 'lenis';

/**
 * Smooth scrolling for the shop.
 *
 * Lenis is the scroll transport, nothing more: it takes over the wheel and eases the window to where the visitor aimed. No animation library
 * is attached, so there is exactly one RAF owner and no second loop fighting it.
 *
 * Off by default in three situations, because in each of them the native scroll is the better answer:
 *  - `prefers-reduced-motion: reduce` — the visitor asked for no easing,
 *  - a coarse pointer (phones, tablets) — touch scrolling is already inertial, and wrapping it feels laggy,
 *  - inside the admin console, which this component is never mounted in.
 *
 * While a blocking overlay (the menu, the search sheet) is open, Lenis is stopped so the page behind cannot drift.
 */
export function SmoothScroll() {
  const pathname = usePathname();
  const lenis = useRef<Lenis | null>(null);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarse = window.matchMedia('(pointer: coarse)');
    if (reduced.matches || coarse.matches) return;

    const instance = new Lenis({
      duration: 1.05,
      // Strong ease-out: the page arrives quickly and settles, rather than gliding past.
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.4,
      anchors: { offset: -80 },
      autoRaf: true,
    });
    lenis.current = instance;

    /** An open drawer or sheet covers the page; the page must not keep moving underneath it. */
    const sync = () => {
      // Every drawer, sheet and viewer in the storefront uses `.overlay-layer` (or the zoom dialog), and only while it is open.
      const blocking = Boolean(document.querySelector('.overlay-layer, .zoom-viewer'));
      if (blocking) instance.stop();
      else instance.start();
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-open'] });

    /** A visitor who turns on reduced motion mid-session gets their scroll back immediately. */
    const onChange = () => {
      if (reduced.matches) instance.destroy();
      else instance.start();
    };
    reduced.addEventListener('change', onChange);

    return () => {
      observer.disconnect();
      reduced.removeEventListener('change', onChange);
      instance.destroy();
      lenis.current = null;
    };
  }, []);

  /** A new page starts at the top, without easing through the old one. */
  useEffect(() => {
    lenis.current?.scrollTo(0, { immediate: true, force: true });
  }, [pathname]);

  return null;
}

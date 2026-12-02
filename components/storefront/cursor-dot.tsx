'use client';

import { useEffect, useRef } from 'react';

/**
 * The pointer dot, after the reference the shop was asked to follow: a small ink dot trails the pointer, and when it reaches a product it
 * opens into a ring the size of a thumbprint. It is an addition to the interface, not a replacement for the arrow — except over a product,
 * where the arrow is hidden so the ring is the only thing to look at.
 *
 * Only mounted where it belongs: a fine pointer, no reduced-motion request, and a viewport wide enough that a floating dot is not in the way.
 * One requestAnimationFrame loop drives it; the position is written with `transform` alone so nothing re-lays-out.
 */
export function CursorDot() {
  const dot = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!fine.matches || reduced.matches) return;

    const element = dot.current;
    if (!element) return;

    const root = document.documentElement;
    root.classList.add('has-cursor-dot');

    let pointerX = window.innerWidth / 2;
    let pointerY = window.innerHeight / 2;
    let x = pointerX;
    let y = pointerY;
    let frame = 0;
    let visible = false;

    const render = () => {
      // A light trail: the dot catches up rather than snapping, which is what makes the reference feel expensive.
      x += (pointerX - x) * 0.22;
      y += (pointerY - y) * 0.22;
      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      frame = requestAnimationFrame(render);
    };

    const onMove = (event: PointerEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!visible) {
        visible = true;
        x = pointerX;
        y = pointerY;
        element.dataset.visible = 'true';
        frame = requestAnimationFrame(render);
      }
      // The dot is drawn over a card's interior, so test what is actually under the pointer rather than relying on enter/leave pairs.
      const target = event.target instanceof Element ? event.target : null;
      const overProduct = Boolean(target?.closest('.product-card, .product-image-link, .zoom-viewer img, .luxe-card'));
      element.dataset.state = overProduct ? 'product' : 'default';
    };

    const onLeave = () => {
      visible = false;
      delete element.dataset.visible;
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const onDown = () => { element.dataset.pressed = 'true'; };
    const onUp = () => { delete element.dataset.pressed; };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    document.addEventListener('pointerleave', onLeave);

    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(frame);
      root.classList.remove('has-cursor-dot');
    };
  }, []);

  return <div ref={dot} className="srm-cursor" aria-hidden="true"><span /></div>;
}

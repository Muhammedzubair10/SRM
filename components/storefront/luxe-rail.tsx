'use client';

import { ArrowUpRight } from 'lucide-react';
import { RouteLink } from '@/components/ui/route-link';
import { SmartImage } from '@/components/ui/smart-image';
import { money } from '@/lib/format';
import type { Product } from '@/lib/api/schemas';

const LUXE_HREF = '/collections/srm-luxe';

/**
 * The Luxe edit, as a quiet strip between the hero and the category index.
 *
 * It is deliberately lighter than the product grids below: smaller tiles, one row, name and price only. No stamp, no arrows, no
 * auto-advance — the strip scrolls when the visitor scrolls it, with a native scroll container so wheel, trackpad, touch and keyboard all
 * work without a timer moving the page under the pointer.
 */
export function LuxeRail({ products, onTransition }: { products: Product[]; onTransition: () => void }) {
  if (!products.length) return null;

  return (
    <section className="luxe-rail-section section-shell" aria-labelledby="luxe-strip-title">
      <div className="luxe-strip-head">
        <h2 id="luxe-strip-title">The Luxe edit</h2>
        <RouteLink href={LUXE_HREF} className="luxe-strip-link" onClick={onTransition}>
          See the edit <ArrowUpRight size={15} aria-hidden="true" />
        </RouteLink>
      </div>
      <div className="luxe-strip" role="region" aria-label="The Luxe edit, newest first" tabIndex={0}>
        {products.map(product => (
          <RouteLink key={product.id} href={`/products/${product.slug}`} className="luxe-strip-item" onClick={onTransition}>
            <span className="luxe-strip-plate"><SmartImage src={product.images[0] ?? ''} alt={product.name} /></span>
            <span className="luxe-strip-name">{product.name}</span>
            <span className="luxe-strip-price">{money(product.price)}</span>
          </RouteLink>
        ))}
      </div>
    </section>
  );
}

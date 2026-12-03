'use client';

import { Heart, Search, ShoppingBag, Sparkles, UserRound } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { RouteLink } from '@/components/ui/route-link';
import type { StoreSettings } from '@/lib/api/schemas';

/** The masthead: wordmark at the left edge, the three shop routes centred, actions at the right edge. */
export function StoreHeader({
  onSearch, onTransition, cartCount, wishlistCount, settings,
}: {
  onSearch: () => void; onTransition: () => void; cartCount: number; wishlistCount: number; settings: StoreSettings;
}) {
  return <>
    {settings.announcementEnabled && <div className="announcement"><div className="announcement-track"><span>{settings.promoText}</span><span aria-hidden="true">{settings.promoText}</span><span aria-hidden="true">{settings.promoText}</span></div></div>}
    <header className="site-header">
      <RouteLink href="/" className="header-logo" onClick={onTransition} aria-label="SRM, home"><BrandMark /></RouteLink>
      <nav className="desktop-nav" aria-label="Shop">
        <RouteLink href="/collections/new-arrivals" onClick={onTransition}>New in</RouteLink>
        <RouteLink href="/collections/all" onClick={onTransition}>Shop all</RouteLink>
        <RouteLink href="/collections/best-sellers" onClick={onTransition}>Best sellers</RouteLink>
      </nav>
      <div className="header-actions">
        <button className="icon-button" aria-label="Search" onClick={onSearch}><Search size={22} strokeWidth={1.65} /></button>
        <RouteLink href="/collections/srm-luxe" className="luxe-nav-link" onClick={onTransition}><Sparkles size={14} /> Luxe</RouteLink>
        <RouteLink href="/wishlist" onClick={onTransition} className="icon-button counted-icon header-wishlist-action"><span className="visually-hidden">Wishlist</span><Heart size={21} strokeWidth={1.55} />{wishlistCount > 0 && <span className="count-bubble">{wishlistCount}</span>}</RouteLink>
        <RouteLink href="/bag" onClick={onTransition} className="icon-button counted-icon"><span className="visually-hidden">Shopping bag</span><ShoppingBag size={21} strokeWidth={1.55} />{cartCount > 0 && <span className="count-bubble">{cartCount}</span>}</RouteLink>
        <RouteLink href="/login" onClick={onTransition} className="icon-button account-action"><span className="visually-hidden">Account</span><UserRound size={21} strokeWidth={1.6} /></RouteLink>
      </div>
    </header>
  </>;
}

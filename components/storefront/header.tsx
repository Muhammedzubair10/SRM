'use client';

import { Heart, Search, ShoppingBag, Sparkles, UserRound } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { RouteLink } from '@/components/ui/route-link';
import type { StoreSettings } from '@/lib/api/schemas';

export function StoreHeader({
  onSearch, onTransition, cartCount, wishlistCount, settings,
}: {
  onSearch: () => void; onTransition: () => void; cartCount: number; wishlistCount: number; settings: StoreSettings;
}) {
  return <>
    {settings.announcementEnabled && <div className="announcement"><div className="announcement-track"><span>{settings.promoText}</span><span aria-hidden="true">{settings.promoText}</span><span aria-hidden="true">{settings.promoText}</span></div></div>}
    <header className="site-header">
      <div className="header-mobile-left"><RouteLink href="/collections/all" onClick={onTransition} className="header-shop-link">Shop</RouteLink></div>
      <div className="header-desktop-left"><nav className="desktop-nav"><RouteLink href="/collections/new-arrivals" onClick={onTransition}>New in</RouteLink><RouteLink href="/collections/all" onClick={onTransition}>Shop all</RouteLink><RouteLink href="/collections/best-sellers" onClick={onTransition}>Best sellers</RouteLink></nav></div>
      <RouteLink href="/" className="header-logo" onClick={onTransition}><BrandMark /></RouteLink>
      <div className="header-actions">
        <button className="icon-button" aria-label="Search" onClick={onSearch}><Search size={23} strokeWidth={1.65} /></button>
        <RouteLink href="/collections/srm-luxe" className="luxe-nav-link" onClick={onTransition}><Sparkles size={14} /> LUXE</RouteLink>
        <RouteLink href="/wishlist" onClick={onTransition} className="icon-button counted-icon header-wishlist-action"><span className="visually-hidden">Wishlist</span><Heart size={22} strokeWidth={1.55} />{wishlistCount > 0 && <span className="count-bubble">{wishlistCount}</span>}</RouteLink>
        <RouteLink href="/bag" onClick={onTransition} className="icon-button counted-icon"><span className="visually-hidden">Shopping bag</span><ShoppingBag size={22} strokeWidth={1.55} />{cartCount > 0 && <span className="count-bubble">{cartCount}</span>}</RouteLink>
        <RouteLink href="/login" onClick={onTransition} className="icon-button account-action"><span className="visually-hidden">Account</span><UserRound size={22} strokeWidth={1.6} /></RouteLink>
      </div>
    </header>
  </>;
}

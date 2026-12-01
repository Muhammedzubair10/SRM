'use client';

import { ChevronDown, CreditCard, Filter, LogOut, Mail, PackageCheck, SlidersHorizontal, Shirt, Sparkles, Star, Users } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';

/**
 * Plain-language navigation. The words are the ones a shopkeeper uses — "Money", "People", "Things you sell" — not CMS jargon, because the
 * person running this store reads basic English.
 */
const GROUPS = [
  {
    title: 'START HERE',
    items: [{ id: 'overview', label: 'Home', icon: 'home', hint: 'What happened today' }],
  },
  {
    title: 'MONEY & ORDERS',
    items: [
      { id: 'payments', label: 'Payments', icon: 'payments', hint: 'Check money you received' },
      { id: 'orders', label: 'Orders', icon: 'orders', hint: 'What people bought' },
    ],
  },
  {
    title: 'PEOPLE',
    items: [
      { id: 'customers', label: 'Customers', icon: 'customers', hint: 'Accounts and buyers' },
      { id: 'leads', label: 'Enquiries', icon: 'leads', hint: 'Bulk and custom requests' },
      { id: 'reviews', label: 'Reviews', icon: 'reviews', hint: 'What people said' },
    ],
  },
  {
    title: 'THINGS YOU SELL',
    items: [
      { id: 'products', label: 'Products', icon: 'products', hint: 'T-shirts and sizes' },
      { id: 'collections', label: 'Categories', icon: 'collections', hint: 'How the shop is sorted' },
    ],
  },
  {
    title: 'YOUR STORE',
    items: [
      { id: 'content', label: 'Banners & text', icon: 'content', hint: 'Pictures and words on the site' },
      { id: 'settings', label: 'Settings', icon: 'settings', hint: 'Name, UPI, contact' },
    ],
  },
] as const;

export function AdminSidebar({ activeTab, setActiveTab, onLogout }: { activeTab: string; setActiveTab: (tab: string) => void; onLogout: () => void }) {
  const pickIcon = (name: string) => {
    switch (name) {
      case 'home': return <SlidersHorizontal size={17} />;
      case 'payments': return <CreditCard size={17} />;
      case 'orders': return <PackageCheck size={17} />;
      case 'customers': return <Users size={17} />;
      case 'products': return <Shirt size={17} />;
      case 'collections': return <Filter size={17} />;
      case 'content': return <Sparkles size={17} />;
      case 'reviews': return <Star size={17} />;
      case 'leads': return <Mail size={17} />;
      default: return <SlidersHorizontal size={17} />;
    }
  };
  return (
    <aside className="admin-sidebar">
      <div className="admin-sidebar-brand"><BrandMark small /><span className="admin-pill">SRM</span></div>
      <div className="admin-sidebar-store"><div className="store-avatar">SRM</div><div><strong>SRM Store</strong><span>You are the owner</span></div><ChevronDown size={15} /></div>
      <nav>
        {GROUPS.map(group => (
          <div className="admin-nav-group" key={group.title}>
            <span className="admin-nav-label">{group.title}</span>
            {group.items.map(item => (
              <button key={item.id} className={activeTab === item.id ? 'active' : ''} onClick={() => setActiveTab(item.id)} title={item.hint}>
                {pickIcon(item.icon)}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="admin-sidebar-bottom">
        <button className="admin-logout" onClick={onLogout}><LogOut size={16} /> Sign out</button>
        <div className="admin-user"><span className="admin-user-avatar">S</span><div><strong>Store owner</strong><span>Full access</span></div><ChevronDown size={15} /></div>
      </div>
    </aside>
  );
}

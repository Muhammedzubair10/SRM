'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, CreditCard, PackageCheck, Shirt, Users } from 'lucide-react';
import { useAdmin } from '@/components/admin/admin-shell';
import { AdminDataState, titleCase } from '@/components/admin/data-state';
import { api } from '@/lib/api/client';
import type { DashboardSummary } from '@/lib/api/schemas';
import { money, slugify } from '@/lib/format';

const compact = (amount: number) => (amount >= 1000 ? `₹${Math.round(amount / 100) / 10}k` : `₹${Math.round(amount)}`);

/** The last 14 days of paid revenue. With fewer than two points there is nothing honest to draw. */
function RevenueChart({ series }: { series: DashboardSummary['revenueSeries'] }) {
  if (series.length < 2) return <p className="admin-field-note">Not enough days yet to draw a chart.</p>;
  const max = Math.max(1, ...series.map(point => point.amount));
  const points = series.map((point, index) => ({ x: (index / (series.length - 1)) * 620, y: 150 - (point.amount / max) * 130 }));
  const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <div className="revenue-chart">
      <div className="chart-y-labels"><span>{compact(max)}</span><span>{compact(max / 2)}</span><span>₹0</span></div>
      <svg viewBox="0 0 620 165" preserveAspectRatio="none" role="img" aria-label="Money received per day">
        <defs><linearGradient id="revFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#c0492b" stopOpacity=".2" /><stop offset="1" stopColor="#c0492b" stopOpacity="0" /></linearGradient></defs>
        <path d={`${line} L620 165 L0 165 Z`} fill="url(#revFill)" />
        <path d={line} fill="none" stroke="#c0492b" strokeWidth="2.6" vectorEffect="non-scaling-stroke" />
        <circle cx={last.x} cy={last.y} r="4.5" fill="#c0492b" stroke="#fff" strokeWidth="2" />
      </svg>
      <div className="chart-x-labels">{series.map(point => <span key={point.date}>{new Date(`${point.date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }).toUpperCase()}</span>)}</div>
    </div>
  );
}

export function AdminOverview() {
  const { admin, go } = useAdmin();
  const query = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: () => api.admin.dashboard() });
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const summary = query.data;
  const firstName = (admin.name || 'there').split(' ')[0];

  return (
    <AdminDataState isLoading={query.isLoading} error={query.error} retry={() => query.refetch()}>
      {summary && (
        <div className="admin-tab-content home">
          <div className="admin-page-heading">
            <div>
              <span className="eyebrow">{now ? now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase() : ' '}</span>
              <h1>Hello, {firstName}</h1>
              <p>{summary.paymentsToVerify > 0 ? `${summary.paymentsToVerify} payment${summary.paymentsToVerify === 1 ? '' : 's'} need your check.` : 'Everything is up to date. Nothing needs your attention right now.'}</p>
            </div>
          </div>

          {/* Four things, in the order a shopkeeper cares about them. */}
          <div className="home-tiles">
            <button className={`home-tile ${summary.paymentsToVerify ? 'needs-you' : ''}`} onClick={() => go('payments')}>
              <span className="home-tile-icon"><CreditCard size={20} /></span>
              <strong>{summary.paymentsToVerify}</strong>
              <b>Payments to check</b>
              <small>{summary.paymentsToVerify ? 'Open your bank app first' : 'All checked'}</small>
              <ArrowRight size={16} />
            </button>
            <button className="home-tile" onClick={() => go('orders')}>
              <span className="home-tile-icon"><PackageCheck size={20} /></span>
              <strong>{summary.orderCount}</strong>
              <b>Orders</b>
              <small>{summary.recentOrders.length ? `Last one: ${summary.recentOrders[0].number}` : 'No orders yet'}</small>
              <ArrowRight size={16} />
            </button>
            <button className="home-tile" onClick={() => go('customers')}>
              <span className="home-tile-icon"><Users size={20} /></span>
              <strong>{summary.customerCount}</strong>
              <b>Customers</b>
              <small>{summary.newCustomersThisMonth} joined this month</small>
              <ArrowRight size={16} />
            </button>
            <button className="home-tile" onClick={() => go('products')}>
              <span className="home-tile-icon"><Shirt size={20} /></span>
              <strong>{summary.productCount}</strong>
              <b>Products</b>
              <small>{summary.lowStockCount ? `${summary.lowStockCount} running low` : 'Stock is fine'}</small>
              <ArrowRight size={16} />
            </button>
          </div>

          <div className="admin-dashboard-grid">
            <div className="admin-dashboard-main">
              <section className="admin-card">
                <div className="admin-card-heading">
                  <div><span className="eyebrow">MONEY</span><h2>What you received</h2></div>
                  <span className="home-money">{money(summary.grossRevenue)}</span>
                </div>
                <RevenueChart series={summary.revenueSeries} />
                <p className="admin-field-note">All orders except cancelled ones. Cash-on-delivery money is counted when the order is delivered.</p>
              </section>

              <section className="admin-card">
                <div className="admin-card-heading"><div><span className="eyebrow">LATEST</span><h2>Newest orders</h2></div><button className="admin-quiet-btn" onClick={() => go('orders')}>SEE ALL <ArrowRight size={13} /></button></div>
                {summary.recentOrders.length ? (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr><th>ORDER</th><th>CUSTOMER</th><th>TOTAL</th><th>STATUS</th></tr></thead>
                      <tbody>{summary.recentOrders.map(order => (
                        <tr key={order.id}><td><strong>{order.number}</strong><small>{order.createdAt.slice(0, 10)}</small></td><td>{order.contact.name}</td><td>{money(order.totals.total)}</td><td><span className={`status-pill status-${slugify(order.status)}`}>{titleCase(order.status)}</span></td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <div className="admin-table-empty">No orders yet. When someone buys something, it appears here.</div>}
              </section>
            </div>

            <aside className="admin-dashboard-side">
              <section className="admin-card">
                <div className="admin-card-heading"><div><span className="eyebrow">DO THIS NEXT</span><h2>Simple checklist</h2></div></div>
                <ul className="home-checklist">
                  <li className={summary.paymentsToVerify ? 'todo' : 'done'}>{summary.paymentsToVerify ? <>{summary.paymentsToVerify} payment to check — open <b>Payments</b></> : <><CheckCircle2 size={15} /> No payment to check</>}</li>
                  <li className={summary.pendingReviewCount ? 'todo' : 'done'}>{summary.pendingReviewCount ? <>{summary.pendingReviewCount} review waiting — open <b>Reviews</b></> : <><CheckCircle2 size={15} /> No review waiting</>}</li>
                  <li className={summary.lowStockCount ? 'todo' : 'done'}>{summary.lowStockCount ? <>{summary.lowStockCount} size running low — open <b>Products</b></> : <><CheckCircle2 size={15} /> Stock looks good</>}</li>
                  <li className="done"><CheckCircle2 size={15} /> {summary.productCount ? `${summary.productCount} products online` : 'Add your first product'}</li>
                </ul>
              </section>

              <section className="admin-card home-links">
                <div className="admin-card-heading"><div><span className="eyebrow">CHANGE THE SHOP</span><h2>Quick links</h2></div></div>
                <button onClick={() => go('products')}>Add a product<ArrowRight size={14} /></button>
                <button onClick={() => go('content')}>Change banners and words<ArrowRight size={14} /></button>
                <button onClick={() => go('settings')}>UPI, name and contact<ArrowRight size={14} /></button>
              </section>
            </aside>
          </div>
        </div>
      )}
    </AdminDataState>
  );
}

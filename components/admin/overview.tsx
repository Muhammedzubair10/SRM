'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { useAdmin } from '@/components/admin/admin-shell';
import { AdminDataState, titleCase } from '@/components/admin/data-state';
import { api } from '@/lib/api/client';
import type { DashboardSummary } from '@/lib/api/schemas';
import { money, slugify } from '@/lib/format';

const compact = (amount: number) => (amount >= 1000 ? `₹${Math.round(amount / 100) / 10}k` : `₹${Math.round(amount)}`);

/** Money received per day: one stroke, a muted ruled grid, the last point in the accent. */
function RevenueChart({ series }: { series: DashboardSummary['revenueSeries'] }) {
  if (series.length < 2) return <p className="admin-field-note">Not enough days yet to draw a chart.</p>;
  const max = Math.max(1, ...series.map(point => point.amount));
  const points = series.map((point, index) => ({ x: (index / (series.length - 1)) * 620, y: 150 - (point.amount / max) * 130 }));
  const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  const grid = [0, 50, 100, 150];
  return (
    <div className="revenue-chart">
      <div className="chart-y-labels"><span>{compact(max)}</span><span>{compact(max / 2)}</span><span>₹0</span></div>
      <svg viewBox="0 0 620 160" preserveAspectRatio="none" role="img" aria-label="Money received per day">
        {grid.map(y => <line key={y} x1="0" x2="620" y1={y} y2={y} stroke="rgba(31,27,22,.08)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        <path d={line} fill="none" stroke="#1f1b16" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        <circle cx={last.x} cy={last.y} r="3" fill="#a63f22" />
      </svg>
      <div className="chart-x-labels">{series.map(point => <span key={point.date}>{new Date(`${point.date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</span>)}</div>
    </div>
  );
}

export function AdminOverview() {
  const { admin, go } = useAdmin();
  const query = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: () => api.admin.dashboard() });
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const summary = query.data;
  const dateLine = now ? now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const firstName = (admin.name || 'there').split(' ')[0];

  return (
    <AdminDataState isLoading={query.isLoading} error={query.error} retry={() => query.refetch()}>
      {summary && (
        <div className="admin-tab-content home">
          <div className="admin-page-heading">
            <div>
              <span className="eyebrow">{dateLine}</span>
              <h1>Today</h1>
              <p>{summary.paymentsToVerify > 0 ? `${summary.paymentsToVerify} payment${summary.paymentsToVerify === 1 ? '' : 's'} to check against your bank, ${firstName}.` : `Nothing needs your attention, ${firstName}.`}</p>
            </div>
          </div>

          <div className="home-tiles">
            <button className={`home-tile ${summary.paymentsToVerify ? 'needs-you' : ''}`} onClick={() => go('payments')}>
              <b>Payments to check</b>
              <strong>{summary.paymentsToVerify}</strong>
              <small>{summary.paymentsToVerify ? 'Match against your bank' : 'All checked'}</small>
            </button>
            <button className="home-tile" onClick={() => go('orders')}>
              <b>Orders</b>
              <strong>{summary.orderCount}</strong>
              <small>{summary.recentOrders.length ? `Latest ${summary.recentOrders[0].number}` : 'None yet'}</small>
            </button>
            <button className="home-tile" onClick={() => go('customers')}>
              <b>Customers</b>
              <strong>{summary.customerCount}</strong>
              <small>{summary.newCustomersThisMonth} joined this month</small>
            </button>
            <button className="home-tile" onClick={() => go('products')}>
              <b>Products</b>
              <strong>{summary.productCount}</strong>
              <small>{summary.lowStockCount ? `${summary.lowStockCount} running low` : 'Stock is fine'}</small>
            </button>
          </div>

          <div className="admin-dashboard-grid">
            <div className="admin-dashboard-main">
              <section className="admin-card">
                <div className="admin-card-heading">
                  <div><span className="eyebrow">Money received</span><h2>{money(summary.grossRevenue)}</h2></div>
                  <span className="admin-field-note">All orders except cancelled</span>
                </div>
                <RevenueChart series={summary.revenueSeries} />
              </section>

              <section className="admin-card">
                <div className="admin-card-heading">
                  <div><span className="eyebrow">Latest orders</span></div>
                  <button className="admin-quiet-btn" onClick={() => go('orders')}>See all <ArrowRight size={14} /></button>
                </div>
                {summary.recentOrders.length ? (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead>
                      <tbody>{summary.recentOrders.map(order => (
                        <tr key={order.id}>
                          <td><strong>{order.number}</strong><small>{order.createdAt.slice(0, 10)}</small></td>
                          <td>{order.contact.name}</td>
                          <td>{money(order.totals.total)}</td>
                          <td><span className={`status-pill status-${slugify(order.status)}`}>{titleCase(order.status)}</span></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <div className="admin-table-empty">No orders yet. A new order appears here as soon as someone buys.</div>}
              </section>
            </div>

            <aside className="admin-dashboard-side">
              <section className="admin-card">
                <div className="admin-card-heading"><div><span className="eyebrow">Do this next</span></div></div>
                <ul className="home-checklist">
                  <li className={summary.paymentsToVerify ? 'todo' : 'done'}>{summary.paymentsToVerify ? <>{summary.paymentsToVerify} payment to check</> : <><CheckCircle2 size={14} /> No payment to check</>}</li>
                  <li className={summary.pendingReviewCount ? 'todo' : 'done'}>{summary.pendingReviewCount ? <>{summary.pendingReviewCount} review to moderate</> : <><CheckCircle2 size={14} /> No review waiting</>}</li>
                  <li className={summary.lowStockCount ? 'todo' : 'done'}>{summary.lowStockCount ? <>{summary.lowStockCount} size running low</> : <><CheckCircle2 size={14} /> Stock looks good</>}</li>
                  <li className="done"><CheckCircle2 size={14} /> {summary.productCount ? `${summary.productCount} products online` : 'Add your first product'}</li>
                </ul>
              </section>

              <section className="admin-card home-links">
                <div className="admin-card-heading"><div><span className="eyebrow">Change the shop</span></div></div>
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

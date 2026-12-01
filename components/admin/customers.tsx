'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { UserPlus, Users } from 'lucide-react';
import { AdminDataState } from '@/components/admin/data-state';
import { Pagination, useDebounced } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { money } from '@/lib/format';

/**
 * Customers, in plain language: how many people made an account, how many of them bought something, and who joined recently.
 * The chart is the last 14 days of sign-ups — enough to see whether a campaign worked, without pretending to be analytics software.
 */
export function AdminCustomers() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const q = useDebounced(search.trim());
  const summary = useQuery({ queryKey: ['admin', 'customers', 'summary'], queryFn: () => api.admin.customers.summary() });
  const list = useQuery({ queryKey: ['admin', 'customers', { page, pageSize, q }], queryFn: () => api.admin.customers.list({ page, pageSize, q }) });

  const data = summary.data;
  const peak = Math.max(1, ...(data?.signupSeries ?? []).map(point => point.count));
  const growth = data && data.joinedLastMonth > 0 ? Math.round(((data.joinedThisMonth - data.joinedLastMonth) / data.joinedLastMonth) * 100) : null;

  return (
    <AdminDataState isLoading={summary.isLoading} error={summary.error} retry={() => summary.refetch()}>
      <div className="admin-tab-content">
        <div className="admin-page-heading">
          <div>
            <span className="eyebrow">PEOPLE</span>
            <h1>Customers</h1>
            <p>Everyone who created an account. These are the people you can email about new pieces.</p>
          </div>
        </div>

        <div className="admin-metric-grid">
          <div className="admin-metric-card">
            <span>Total accounts</span>
            <strong>{data?.total ?? 0}</strong>
            <small><em>All time</em></small>
          </div>
          <div className="admin-metric-card">
            <span>New this month</span>
            <strong>{data?.joinedThisMonth ?? 0}</strong>
            <small className={growth === null ? '' : growth >= 0 ? 'metric-positive' : 'metric-warning'}>
              {growth === null ? <em>No comparison yet</em> : <>{`${growth >= 0 ? '+' : ''}${growth}%`} <em>vs last month</em></>}
            </small>
          </div>
          <div className="admin-metric-card">
            <span>Have ordered</span>
            <strong>{data?.withOrders ?? 0}</strong>
            <small><em>{data && data.total ? Math.round((data.withOrders / data.total) * 100) : 0}% of accounts bought something</em></small>
          </div>
          <div className="admin-metric-card">
            <span>Orders per buyer</span>
            <strong>{data?.averageOrders ?? 0}</strong>
            <small><em>Average, all time</em></small>
          </div>
        </div>

        <section className="admin-card cust-chart-card">
          <div className="admin-card-heading">
            <div>
              <span className="eyebrow">LAST 14 DAYS</span>
              <h2>New accounts each day</h2>
            </div>
            <span className="cust-chart-badge"><UserPlus size={14} /> {data?.joinedThisMonth ?? 0} this month</span>
          </div>
          <div className="cust-bars" role="img" aria-label="New accounts per day for the last 14 days">
            {(data?.signupSeries ?? []).map(point => (
              <div className="cust-bar" key={point.date} title={`${point.count} on ${point.date}`}>
                <span style={{ height: `${Math.max(4, (point.count / peak) * 100)}%` }} />
                <em>{point.date.slice(8)}</em>
              </div>
            ))}
          </div>
        </section>

        <section className="admin-card admin-orders-full">
          <div className="admin-list-toolbar">
            <div className="admin-input-icon">
              <Users size={16} />
              <input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search name, email or phone" aria-label="Search customers" />
            </div>
            <span>{list.data?.total ?? 0} accounts</span>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table admin-table-spacious">
              <thead><tr><th>CUSTOMER</th><th>EMAIL</th><th>JOINED</th><th>ORDERS</th><th>SPENT</th><th>SIGN-IN</th></tr></thead>
              <tbody>
                {(list.data?.items ?? []).map(customer => (
                  <tr key={customer.id}>
                    <td><strong>{customer.name || 'No name yet'}</strong>{customer.phone && <small>+91 {customer.phone}</small>}</td>
                    <td>{customer.email}</td>
                    <td>{customer.createdAt.slice(0, 10)}</td>
                    <td>{customer.orderCount}</td>
                    <td>{money(customer.totalSpent)}</td>
                    <td><span className="status-pill status-confirmed">{customer.via === 'google' ? 'Google' : 'Email + password'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!list.isLoading && !(list.data?.items ?? []).length && <div className="admin-table-empty">{q ? 'No customer matches that search.' : 'No accounts yet. They appear here as soon as someone signs up.'}</div>}
          <Pagination page={page} pageSize={pageSize} total={list.data?.total ?? 0} onPage={setPage} onPageSize={size => { setPageSize(size); setPage(1); }} noun="accounts" busy={list.isFetching} />
        </section>
      </div>
    </AdminDataState>
  );
}

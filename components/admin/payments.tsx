'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, IndianRupee, ShieldCheck, X } from 'lucide-react';
import { useUi } from '@/components/providers/app-providers';
import { AdminDataState } from '@/components/admin/data-state';
import { Pagination } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { money } from '@/lib/format';
import { UpiSettings } from '@/components/admin/upi-settings';

const FILTERS = [
  { id: 'pending_verification', label: 'To verify' },
  { id: 'captured', label: 'Received' },
  { id: 'failed', label: 'Not received' },
  { id: 'all', label: 'Everything' },
] as const;

/**
 * Payments, in plain language. "To verify" is the one thing that needs a person: a customer says they paid by UPI, and someone matches the
 * reference against the bank statement before the order is confirmed. Everything else is history.
 */
export function AdminPayments() {
  const { notify } = useUi();
  const client = useQueryClient();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('pending_verification');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const query = useQuery({
    queryKey: ['admin', 'payments', filter, page, pageSize],
    queryFn: () => api.admin.orders.pendingPayments({ page, pageSize, status: filter }),
  });

  const decide = useMutation({
    mutationFn: (input: { id: string; decision: 'approve' | 'reject' }) => api.admin.orders.verifyPayment(input.id, input.decision),
    onSuccess: async (_result, input) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin', 'payments'] }),
        client.invalidateQueries({ queryKey: ['admin', 'orders'] }),
        client.invalidateQueries({ queryKey: ['admin', 'dashboard'] }),
      ]);
      notify(input.decision === 'approve' ? 'Payment received â€” the order is confirmed.' : 'Marked as not received â€” the customer can pay again.');
    },
    onError: failure => notify(errorMessage(failure)),
  });

  const summary = query.data?.summary;
  const items = query.data?.items ?? [];

  return (
    <AdminDataState isLoading={query.isLoading} error={query.error} retry={() => query.refetch()}>
      <div className="admin-tab-content">
        <div className="admin-page-heading">
          <div>
            <span className="eyebrow">MONEY</span>
            <h1>Payments</h1>
            <p>Customers pay by UPI and then tell us the reference. Check your bank, then approve.</p>
          </div>
        </div>

        <div className="admin-metric-grid">
          <div className="admin-metric-card">
            <span>Waiting for you</span>
            <strong>{summary?.toVerify ?? 0}</strong>
            <small className={summary?.toVerify ? 'metric-warning' : ''}>{summary?.toVerify ? 'Check these against your bank' : 'Nothing to check. Well done.'}</small>
          </div>
          <div className="admin-metric-card">
            <span>Money received this month</span>
            <strong>{money(summary?.collectedThisMonth ?? 0)}</strong>
            <small><em>{summary?.verifiedThisMonth ?? 0} payments approved</em></small>
          </div>
          <div className="admin-metric-card">
            <span>Not received (30 days)</span>
            <strong>{summary?.failedLast30Days ?? 0}</strong>
            <small>{summary?.failedLast30Days ? 'Customers were asked to pay again' : 'No failed claims'}</small>
          </div>
        </div>

        <UpiSettings />

        <section className="admin-card pay-card">
          <div className="pay-toolbar">
            <div className="pay-filters" role="tablist" aria-label="Payment filters">
              {FILTERS.map(entry => (
                <button key={entry.id} type="button" role="tab" aria-selected={filter === entry.id} className={filter === entry.id ? 'active' : ''} onClick={() => { setFilter(entry.id); setPage(1); }}>
                  {entry.label}
                </button>
              ))}
            </div>
            <span>{query.data?.total ?? 0} payments</span>
          </div>

          {items.length === 0 ? (
            <div className="admin-table-empty">
              {filter === 'pending_verification' ? 'No payments are waiting. When a customer pays by UPI, it appears here.' : 'Nothing here yet.'}
            </div>
          ) : (
            <ul className="pay-list">
              {items.map(item => (
                <li key={item.paymentId}>
                  <div className="pay-row">
                    <div className="pay-main">
                      <strong>{item.orderNumber}</strong>
                      <span>{item.customerName ?? 'Customer'}{item.customerEmail ? ` Â· ${item.customerEmail}` : ''}</span>
                      <span className="pay-utr">Reference <b>{item.utr ?? 'not given'}</b></span>
                    </div>
                    <div className="pay-amount">{money(item.amount)}</div>
                    <div className="pay-actions">
                      {item.proofUrl && <a className="admin-quiet-btn" href={item.proofUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Screenshot</a>}
                      {item.status === 'pending_verification' ? (
                        <>
                          <button type="button" className="admin-primary-btn" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.paymentId, decision: 'approve' })}><Check size={15} /> Received</button>
                          <button type="button" className="admin-danger-quiet" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.paymentId, decision: 'reject' })}><X size={15} /> Not received</button>
                        </>
                      ) : (
                        <span className={`status-pill status-${item.status === 'captured' ? 'delivered' : 'cancelled'}`}>{item.status === 'captured' ? 'Received' : 'Not received'}</span>
                      )}
                    </div>
                  </div>
                  {item.submittedAt && <p className="pay-meta">{new Date(item.submittedAt).toLocaleString('en-IN')}{item.note ? ` Â· ${item.note}` : ''}</p>}
                </li>
              ))}
            </ul>
          )}

          <Pagination page={page} pageSize={pageSize} total={query.data?.total ?? 0} onPage={setPage} onPageSize={size => { setPageSize(size); setPage(1); }} noun="payments" busy={query.isFetching} />
        </section>

        <div className="pay-help">
          <ShieldCheck size={18} />
          <div>
            <strong>How to check a payment</strong>
            <p>Open your bank or UPI app. Look for the amount and the reference number. If both match, press <b>Received</b> â€” the order is confirmed and the customer gets an email. If you cannot find it, press <b>Not received</b>; the customer is told to pay again.</p>
          </div>
          <IndianRupee size={18} />
        </div>
      </div>
    </AdminDataState>
  );
}

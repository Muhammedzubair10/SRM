'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, Inbox, ShieldCheck, X } from 'lucide-react';
import { useUi } from '@/components/providers/app-providers';
import { AdminDataState } from '@/components/admin/data-state';
import { NumberInput } from '@/components/admin/number-input';
import { Pagination } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { money } from '@/lib/format';
import { UpiSettings } from '@/components/admin/upi-settings';

const FILTERS = [
  { id: 'pending_verification', label: 'To check' },
  { id: 'captured', label: 'Received' },
  { id: 'failed', label: 'Not received' },
  { id: 'all', label: 'All' },
] as const;

/**
 * Money, in three parts: the totals at the top, your UPI details in the middle, and the claims that need a bank check below. Nothing here
 * decides that a payment arrived â€” that is the bank statement plus one click.
 */
export function AdminPayments() {
  const { notify } = useUi();
  const client = useQueryClient();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('pending_verification');
  const [page, setPage] = useState(1);
  /** The amount the admin has read off the bank statement, per payment. Approving is refused until it matches the order. */
  const [received, setReceived] = useState<Record<string, string>>({});
  const [pageSize, setPageSize] = useState(25);

  const query = useQuery({
    queryKey: ['admin', 'payments', filter, page, pageSize],
    queryFn: () => api.admin.orders.pendingPayments({ page, pageSize, status: filter }),
  });

  const decide = useMutation({
    mutationFn: (input: { id: string; decision: 'approve' | 'reject'; amountReceived?: number }) => api.admin.orders.verifyPayment(input.id, input.decision, input.amountReceived),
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
  const waiting = summary?.toVerify ?? 0;

  return (
    <AdminDataState isLoading={query.isLoading} error={query.error} retry={() => query.refetch()}>
      <div className="admin-tab-content pay">
        <div className="admin-page-heading">
          <div>
            <span className="eyebrow">Money</span>
            <h1>Payments</h1>
            <p>Customers pay by UPI, then tell us the reference. Match it with your bank, and confirm.</p>
          </div>
        </div>

        <div className="pay-stats">
          <div className={`pay-stat ${waiting ? 'warn' : ''}`}>
            <span>To check</span>
            <strong>{waiting}</strong>
            <small>{waiting ? 'Open your bank app' : 'Nothing waiting'}</small>
          </div>
          <div className="pay-stat">
            <span>Received this month</span>
            <strong>{money(summary?.collectedThisMonth ?? 0)}</strong>
            <small>{summary?.verifiedThisMonth ?? 0} payments confirmed</small>
          </div>
          <div className="pay-stat">
            <span>Not received</span>
            <strong>{summary?.failedLast30Days ?? 0}</strong>
            <small>Last 30 days</small>
          </div>
        </div>

        <UpiSettings />

        <section className="admin-card pay-queue">
          <div className="pay-queue-head">
            <div>
              <span className="eyebrow">Claims</span>
              <h2>{filter === 'pending_verification' ? 'Waiting for your check' : FILTERS.find(entry => entry.id === filter)?.label}</h2>
            </div>
            <div className="pay-tabs" role="tablist" aria-label="Payment filters">
              {FILTERS.map(entry => (
                <button key={entry.id} type="button" role="tab" aria-selected={filter === entry.id} className={filter === entry.id ? 'active' : ''} onClick={() => { setFilter(entry.id); setPage(1); }}>
                  {entry.label}
                </button>
              ))}
            </div>
          </div>

          {items.length === 0 ? (
            <div className="pay-empty">
              <Inbox size={26} />
              <strong>{filter === 'pending_verification' ? 'Nothing to check' : 'Nothing here'}</strong>
              <p>{filter === 'pending_verification' ? 'When a customer pays by UPI and submits the reference, it appears here.' : 'No payments in this list yet.'}</p>
            </div>
          ) : (
            <ul className="pay-items">
              {items.map(item => (
                <li key={item.paymentId}>
                  <div className="pay-item">
                    <div className="pay-item-main">
                      <strong>{item.orderNumber}</strong>
                      <span>{item.customerName ?? 'Customer'}{item.customerEmail ? ` Â· ${item.customerEmail}` : ''}</span>
                      <span className="pay-ref">Ref <b>{item.utr ?? 'not given'}</b></span>
                    </div>
                    <div className="pay-item-amount">{money(item.amount)}</div>
                    <div className="pay-item-actions">
                      {item.status === 'pending_verification' ? (
                        <label className="pay-item-received">
                          <span>Amount received (₹)</span>
                          <NumberInput
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            value={received[item.paymentId] ?? String(item.amount)}
                            onChange={event => setReceived(current => ({ ...current, [item.paymentId]: event.target.value }))}
                            aria-label={`Amount received for ${item.orderNumber}`}
                          />
                          <small>Order total {money(item.amount)}</small>
                        </label>
                      ) : null}
                      {item.proofUrl && <a className="admin-quiet-btn" href={item.proofUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Screenshot</a>}
                      {item.status === 'pending_verification' ? (
                        <>
                          <button type="button" className="pay-yes" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.paymentId, decision: 'approve', amountReceived: Number(received[item.paymentId] ?? item.amount) })}><Check size={15} /> Money received</button>
                          <button type="button" className="pay-no" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.paymentId, decision: 'reject' })}><X size={15} /> Not received</button>
                        </>
                      ) : (
                        <span className={`pay-state ${item.status === 'captured' ? 'ok' : 'bad'}`}>{item.status === 'captured' ? 'Received' : 'Not received'}</span>
                      )}
                    </div>
                  </div>
                  {item.submittedAt && <p className="pay-when">Submitted {new Date(item.submittedAt).toLocaleString('en-IN')}{item.note ? ` Â· ${item.note}` : ''}</p>}
                </li>
              ))}
            </ul>
          )}

          <Pagination page={page} pageSize={pageSize} total={query.data?.total ?? 0} onPage={setPage} onPageSize={size => { setPageSize(size); setPage(1); }} noun="payments" busy={query.isFetching} />
        </section>

        <div className="pay-help">
          <ShieldCheck size={18} />
          <div>
            <strong>How to check one payment</strong>
            <p>Open your bank or UPI app and find the amount and the reference number. Both match? Press <b>Money received</b> â€” the order is confirmed and the customer is emailed. Cannot find it? Press <b>Not received</b>; the customer is asked to pay again.</p>
          </div>
        </div>
      </div>
    </AdminDataState>
  );
}

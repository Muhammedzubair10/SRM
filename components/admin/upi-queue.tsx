'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, X } from 'lucide-react';
import { useUi } from '@/components/providers/app-providers';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { money } from '@/lib/format';

/**
 * Scan-and-pay claims waiting for a human. Nothing here can tell whether money arrived; the admin checks the bank statement against the amount
 * and reference, then approves (the order becomes confirmed and the customer is emailed) or rejects (the order returns to "awaiting payment").
 */
export function UpiQueue() {
  const { notify } = useUi();
  const client = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['admin', 'payments', 'pending'], queryFn: () => api.admin.orders.pendingPayments({ page: 1, pageSize: 25 }), refetchInterval: 60_000 });
  const decide = useMutation({
    mutationFn: (input: { id: string; decision: 'approve' | 'reject'; note?: string; amountReceived?: number }) => api.admin.orders.verifyPayment(input.id, input.decision, input.amountReceived, input.note),
    onSuccess: async (_result, input) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin', 'payments'] }),
        client.invalidateQueries({ queryKey: ['admin', 'orders'] }),
        client.invalidateQueries({ queryKey: ['admin', 'dashboard'] }),
      ]);
      notify(input.decision === 'approve' ? 'Payment approved — the order is confirmed.' : 'Payment rejected — the order is awaiting payment again.');
      setOpen(null);
    },
    onError: failure => notify(errorMessage(failure)),
  });

  const items = query.data?.items ?? [];
  if (query.isLoading || items.length === 0) return null;

  return (
    <section className="admin-card upi-queue" aria-labelledby="upi-queue-title">
      <div className="admin-card-heading">
        <div>
          <span className="eyebrow">Money / bank check</span>
          <h2 id="upi-queue-title">Payments to verify <span className="admin-count-chip">{query.data?.total ?? items.length}</span></h2>
          <p>These customers say they paid by UPI. Match the reference and amount against your bank statement before approving.</p>
        </div>
      </div>

      <ul className="upi-queue-list">
        {items.map(item => (
          <li key={item.paymentId} className={open === item.paymentId ? 'open' : ''}>
            <div className="upi-queue-row">
              <div className="upi-queue-main">
                <strong>{item.orderNumber}</strong>
                <span>{item.customerName ?? 'Customer'} · {item.customerEmail ?? 'no email'}</span>
                <span className="upi-queue-utr">UTR <b>{item.utr ?? '—'}</b></span>
              </div>
              <div className="upi-queue-amount">{money(item.amount)}</div>
              <div className="upi-queue-actions">
                {item.proofUrl && <a className="admin-quiet-btn" href={item.proofUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Screenshot</a>}
                <button type="button" className="admin-secondary-btn" onClick={() => setOpen(open === item.paymentId ? null : item.paymentId)}>Review</button>
              </div>
            </div>
            {open === item.paymentId && (
              <div className="upi-queue-review">
                <p>
                  Check <strong>{money(item.amount)}</strong> credited with reference <strong>{item.utr ?? '—'}</strong> for order <strong>{item.orderNumber}</strong>.
                  {item.submittedAt ? ` Submitted ${new Date(item.submittedAt).toLocaleString('en-IN')}.` : ''}
                </p>
                <div className="upi-queue-decide">
                  <button type="button" className="admin-primary-btn" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.paymentId, decision: 'approve', note: 'Matched in bank statement' })}>
                    <Check size={15} /> Approve payment
                  </button>
                  <button type="button" className="admin-danger-quiet" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.paymentId, decision: 'reject', note: 'Not found in bank statement' })}>
                    <X size={15} /> Not received
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

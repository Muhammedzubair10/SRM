'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { Check, QrCode } from 'lucide-react';
import { useUi } from '@/components/providers/app-providers';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { money } from '@/lib/format';
import { buildUpiIntent, isValidVpa } from '@/lib/upi';

/** A sample amount, so the preview QR looks exactly like the one a customer scans (which carries their own order total). */
const SAMPLE_AMOUNT = 999;

/**
 * Everything about UPI, in the one place an owner looks when money is involved: on/off, the address customers pay to, and the name they see.
 * The preview QR is the real thing — same intent format, same amount-locking — just with a sample amount.
 */
export function UpiSettings() {
  const { notify } = useUi();
  const client = useQueryClient();
  const content = useQuery({ queryKey: ['admin', 'content'], queryFn: () => api.admin.content.get() });
  const settings = content.data?.settings;
  const [enabled, setEnabled] = useState(false);
  const [vpa, setVpa] = useState('');
  const [payee, setPayee] = useState('');
  const [qr, setQr] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setEnabled(settings.upiEnabled);
    setVpa(settings.upiVpa);
    setPayee(settings.upiPayeeName);
  }, [settings]);

  const dirty = Boolean(settings) && (enabled !== settings!.upiEnabled || vpa.trim() !== settings!.upiVpa || payee.trim() !== settings!.upiPayeeName);
  const vpaOk = vpa.trim() === '' ? null : isValidVpa(vpa.trim());
  const canSave = dirty && !(enabled && !isValidVpa(vpa.trim()));

  const save = useMutation({
    mutationFn: () => api.admin.content.updateSettings({ ...settings!, upiEnabled: enabled, upiVpa: vpa.trim(), upiPayeeName: payee.trim() }),
    onSuccess: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: ['admin', 'content'] }), client.invalidateQueries({ queryKey: ['storefront'] })]);
      notify(enabled ? 'UPI saved. Customers can now pay by UPI at checkout.' : 'UPI turned off. Checkout offers cash on delivery only.');
      setTouched(false);
    },
    onError: failure => notify(errorMessage(failure)),
  });

  const preview = useMemo(() => {
    if (!isValidVpa(vpa.trim())) return null;
    return buildUpiIntent({ vpa: vpa.trim(), payeeName: payee.trim() || settings?.brandName || 'SRM', amount: SAMPLE_AMOUNT, reference: 'SRM-PREVIEW', note: 'Order preview' });
  }, [vpa, payee, settings?.brandName]);

  useEffect(() => {
    if (!preview) { setQr(''); return; }
    let live = true;
    QRCode.toDataURL(preview, { margin: 1, width: 360, errorCorrectionLevel: 'M', color: { dark: '#191410', light: '#FFFDF9' } })
      .then(url => { if (live) setQr(url); })
      .catch(() => { if (live) setQr(''); });
    return () => { live = false; };
  }, [preview]);

  return (
    <section className="admin-card pay-settings" aria-labelledby="upi-settings-title">
      <div className="admin-card-heading">
        <div>
          <span className="eyebrow">YOUR UPI</span>
          <h2 id="upi-settings-title">Where customers pay you</h2>
          <p>Turn UPI on, put your UPI ID here, and checkout shows a QR for the exact order amount.</p>
        </div>
        <QrCode size={20} />
      </div>

      <div className="pay-settings-grid">
        <label className="admin-check pay-toggle">
          <input type="checkbox" checked={enabled} onChange={event => { setEnabled(event.target.checked); setTouched(true); }} />
          <span>Accept UPI payments</span>
        </label>

        <label>
          UPI ID (VPA)
          <input value={vpa} onChange={event => { setVpa(event.target.value); setTouched(true); }} onBlur={() => setTouched(true)} maxLength={255} placeholder="yourshop@okhdfcbank" aria-invalid={vpaOk === false} />
          <small className={vpaOk === false ? 'metric-warning' : ''}>
            {vpaOk === false ? 'That does not look like a UPI ID. It looks like name@bank.' : 'Example: 9876543210@ybl or yourshop@okaxis'}
          </small>
        </label>

        <label>
          Name the payer sees
          <input value={payee} onChange={event => { setPayee(event.target.value); setTouched(true); }} maxLength={80} placeholder="SRM" />
          <small>Shown inside the customer’s UPI app before they pay.</small>
        </label>

        <div className="pay-settings-preview">
          {qr ? <img src={qr} alt="Preview of the UPI QR customers will scan" width={132} height={132} /> : <div className="pay-settings-qr-empty">Add a UPI ID to see the QR</div>}
          <p>{preview ? <>Customers will pay <strong>{money(SAMPLE_AMOUNT)}</strong> to <strong>{vpa.trim()}</strong>. The real QR carries their order number and exact total.</> : 'The QR appears once the UPI ID is valid.'}</p>
        </div>
      </div>

      <div className="pay-settings-actions">
        <button type="button" className="admin-primary-btn" disabled={!canSave || save.isPending} onClick={() => save.mutate()}>
          <Check size={15} /> {save.isPending ? 'Saving…' : 'Save UPI details'}
        </button>
        {dirty && touched && <span className="admin-field-note">Unsaved changes</span>}
        {!enabled && <span className="admin-field-note">UPI is off — checkout offers cash on delivery only.</span>}
      </div>
    </section>
  );
}

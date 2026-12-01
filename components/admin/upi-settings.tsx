'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { Check, QrCode, Trash2 } from 'lucide-react';
import { useUi } from '@/components/providers/app-providers';
import { ImageUploader } from '@/components/admin/image-uploader';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { money } from '@/lib/format';
import { buildUpiIntent, isValidVpa } from '@/lib/upi';

/** A sample amount, so the preview looks exactly like the code a customer scans (which carries their own order total). */
const SAMPLE_AMOUNT = 999;

/**
 * Everything about UPI, in the one place an owner looks when money is involved: on/off, the address customers pay to, the name they see, and —
 * when the bank or the owner already has a QR image — the ability to upload and replace it. The uploaded image is used as-is at checkout; with
 * no image the storefront draws a code that carries the order's exact amount.
 */
export function UpiSettings() {
  const { notify } = useUi();
  const client = useQueryClient();
  const content = useQuery({ queryKey: ['admin', 'content'], queryFn: () => api.admin.content.get() });
  const settings = content.data?.settings;
  const [enabled, setEnabled] = useState(false);
  const [vpa, setVpa] = useState('');
  const [payee, setPayee] = useState('');
  const [qrUrl, setQrUrl] = useState('');
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setEnabled(settings.upiEnabled);
    setVpa(settings.upiVpa);
    setPayee(settings.upiPayeeName);
    setQrUrl(settings.upiQrUrl);
  }, [settings]);

  const dirty = Boolean(settings) && (
    enabled !== settings!.upiEnabled || vpa.trim() !== settings!.upiVpa || payee.trim() !== settings!.upiPayeeName || qrUrl !== settings!.upiQrUrl
  );
  const vpaOk = vpa.trim() === '' ? null : isValidVpa(vpa.trim());
  const canSave = dirty && !busy && !(enabled && !isValidVpa(vpa.trim()));

  const save = useMutation({
    mutationFn: () => api.admin.content.updateSettings({ ...settings!, upiEnabled: enabled, upiVpa: vpa.trim(), upiPayeeName: payee.trim(), upiQrUrl: qrUrl }),
    onSuccess: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: ['admin', 'content'] }), client.invalidateQueries({ queryKey: ['storefront'] })]);
      notify(enabled ? 'UPI saved. Customers can now pay by UPI at checkout.' : 'UPI turned off. Checkout offers cash on delivery only.');
    },
    onError: failure => notify(errorMessage(failure)),
  });

  const preview = useMemo(() => {
    if (!isValidVpa(vpa.trim())) return null;
    return buildUpiIntent({ vpa: vpa.trim(), payeeName: payee.trim() || settings?.brandName || 'SRM', amount: SAMPLE_AMOUNT, reference: 'SRM-PREVIEW', note: 'Order preview' });
  }, [vpa, payee, settings?.brandName]);

  useEffect(() => {
    if (!preview || qrUrl) { setQr(''); return; }
    let live = true;
    QRCode.toDataURL(preview, { margin: 1, width: 360, errorCorrectionLevel: 'M', color: { dark: '#191410', light: '#FFFDF9' } })
      .then(url => { if (live) setQr(url); })
      .catch(() => { if (live) setQr(''); });
    return () => { live = false; };
  }, [preview, qrUrl]);

  return (
    <section className="admin-card ucard" aria-labelledby="upi-settings-title">
      <div className="ucard-head">
        <div>
          <span className="eyebrow">YOUR UPI</span>
          <h2 id="upi-settings-title">Where customers pay you</h2>
          <p>Turn UPI on, add your UPI ID, and upload your own QR if your bank gave you one.</p>
        </div>
        <span className={`ucard-chip ${enabled ? 'on' : 'off'}`}><QrCode size={14} /> {enabled ? 'UPI is on' : 'UPI is off'}</span>
      </div>

      <div className="ucard-body">
        <div className="ucard-fields">
          <label className="admin-check upi-toggle">
            <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
            <span>Accept UPI payments at checkout</span>
          </label>

          <label className="ufield">
            <span>UPI ID (VPA)</span>
            <input value={vpa} onChange={event => setVpa(event.target.value)} maxLength={255} placeholder="yourshop@okhdfcbank" aria-invalid={vpaOk === false} />
            <small className={vpaOk === false ? 'is-bad' : ''}>{vpaOk === false ? 'That is not a UPI ID — it looks like name@bank.' : 'Example: 9876543210@ybl or yourshop@okaxis'}</small>
          </label>

          <label className="ufield">
            <span>Name the payer sees</span>
            <input value={payee} onChange={event => setPayee(event.target.value)} maxLength={80} placeholder="SRM" />
            <small>Shown inside the customer’s UPI app before they confirm.</small>
          </label>
        </div>

        <div className="ucard-qr">
          <div className="ucard-qr-frame">
            {qrUrl
              ? <img src={qrUrl} alt="Your uploaded UPI QR code" width={200} height={200} />
              : qr
                ? <img src={qr} alt="QR code drawn from your UPI ID" width={200} height={200} />
                : <span className="ucard-qr-empty">Add a UPI ID, or upload your own QR</span>}
          </div>
          <p>{qrUrl ? 'Customers scan this image exactly as you uploaded it.' : preview ? <>Drawn from your UPI ID. Customers pay <strong>{money(SAMPLE_AMOUNT)}</strong> in this preview; the real code carries their order number and exact total.</> : 'The QR appears once the UPI ID is valid.'}</p>
          <div className="ucard-qr-actions">
            {qrUrl && <button type="button" className="admin-quiet-btn" onClick={() => { setQrUrl(''); notify('Uploaded QR removed. The code will be drawn from your UPI ID.'); }}><Trash2 size={14} /> Remove image</button>}
          </div>
          <ImageUploader
            images={qrUrl ? [qrUrl] : []}
            onChange={next => setQrUrl(next[0] ?? '')}
            onBusyChange={setBusy}
            max={1}
            label="Your own QR image (optional)"
            hint="PNG or JPG from your bank or UPI app. Replaces the drawn code."
          />
        </div>
      </div>

      <div className="ucard-foot">
        <button type="button" className="admin-primary-btn" disabled={!canSave || save.isPending} onClick={() => save.mutate()}>
          <Check size={15} /> {save.isPending ? 'Saving…' : 'Save UPI details'}
        </button>
        {dirty && <span className="admin-field-note">Unsaved changes</span>}
        {!enabled && <span className="admin-field-note">UPI is off — checkout offers cash on delivery only.</span>}
      </div>
    </section>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { AlertCircle, AlertTriangle, Check, Clock3, Copy, ShieldCheck, Upload } from 'lucide-react';
import { useUi } from '@/components/providers/app-providers';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { money } from '@/lib/format';

/** Downscale anything large before it leaves the browser: a phone screenshot is usually 3-6 MB, far more than the server will store. */
async function toProofDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Attach a PNG, JPEG or WebP screenshot.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not read that image.');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  for (const quality of [0.86, 0.72, 0.6, 0.5]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length < 2_600_000) return url;
  }
  throw new Error('That screenshot is too large even after compressing. Please try a smaller one.');
}

/**
 * Scan-and-pay panel. The QR encodes a UPI intent that already carries this order's exact amount and number, so the payer cannot mistype
 * either. Nothing here decides that money arrived: submitting a reference moves the order to "payment verification pending" and an admin
 * confirms it against the bank statement.
 */
export function UpiPayment({ orderId, token, onSubmitted }: { orderId: string; token: string; onSubmitted?: () => void }) {
  const { notify } = useUi();
  const client = useQueryClient();
  const [qr, setQr] = useState('');
  const [utr, setUtr] = useState('');
  const [proofName, setProofName] = useState('');
  const [proof, setProof] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const query = useQuery({
    queryKey: ['order', orderId, 'upi'],
    queryFn: () => api.orders.upiInstructions(orderId, token || undefined),
    enabled: Boolean(orderId),
    retry: false,
  });
  const instructions = query.data;

  useEffect(() => {
    if (!instructions?.intent) return;
    let live = true;
    QRCode.toDataURL(instructions.intent, { margin: 1, width: 560, errorCorrectionLevel: 'M', color: { dark: '#191410', light: '#FFFDF9' } })
      .then(url => { if (live) setQr(url); })
      .catch(() => { if (live) setError('The QR code could not be drawn. Use the UPI ID below.'); });
    return () => { live = false; };
  }, [instructions?.intent, instructions?.qrImageUrl]);

  if (query.isLoading) return <div className="upi-panel"><div className="loading-state" role="status"><Clock3 size={20} />Loading payment detailsâ€¦</div></div>;
  if (query.isError || !instructions) return null;

  if (instructions.status === 'pending_verification') {
    return (
      <section className="upi-panel upi-panel-done" aria-live="polite">
        <div className="upi-status-mark"><Clock3 size={20} /></div>
        <div>
          <span className="eyebrow">Payment verification pending</span>
          <h2>Thanks â€” weâ€™re checking that payment.</h2>
          <p>Reference <strong>{instructions.utr}</strong> is with us. We match it against the bank statement, usually within a few working hours, and email you the moment the order is confirmed.</p>
        </div>
      </section>
    );
  }

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const dataUrl = await toProofDataUrl(file);
      setProof(dataUrl);
      setProofName(file.name);
    } catch (cause) {
      setProof(null); setProofName('');
      setError(cause instanceof Error ? cause.message : 'That image could not be read.');
    }
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await api.orders.submitUpi(orderId, { utr: utr.trim(), proofDataUrl: proof }, token || undefined);
      notify('Reference submitted. Weâ€™ll confirm your payment shortly.');
      await Promise.all([client.invalidateQueries({ queryKey: ['order', orderId] }), client.invalidateQueries({ queryKey: ['order', orderId, 'upi'] })]);
      onSubmitted?.();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const copy = (value: string, label: string) => {
    navigator.clipboard?.writeText(value).then(() => notify(`${label} copied.`), () => notify(`Copy this ${label}: ${value}`));
  };

  return (
    <section className="upi-panel" aria-labelledby="upi-heading">
      <div className="upi-head">
        <span className="eyebrow">Step 2 Â· Pay by UPI</span>
        <h2 id="upi-heading">Scan and pay {money(instructions.amount)}</h2>
        <p>Open any UPI app, scan this code and pay the exact amount. The code already carries your order number, so the payment is easy to match.</p>
      </div>

      <div className="upi-body">
        <div className="upi-qr">
          {qr ? <img src={qr} alt="UPI payment QR code for this order" width={220} height={220} /> : <div className="upi-qr-empty" role="status">Drawing the codeâ€¦</div>}
          <button type="button" className="upi-copy" onClick={() => copy(instructions.vpa, 'UPI ID')}>
            <Copy size={13} /> {instructions.vpa}
          </button>
        </div>

        <ol className="upi-steps">
          <li><span>1</span>Scan the code or pay to <strong>{instructions.vpa}</strong> ({instructions.payeeName}).</li>
          <li><span>2</span>Pay exactly <strong>{money(instructions.amount)}</strong> â€” the amount is fixed in the code.</li>
          <li><span>3</span>Copy the transaction reference (UTR / RRN) from the appâ€™s confirmation screen.</li>
          <li><span>4</span>Paste it below, optionally attach the screenshot, and submit.</li>
        </ol>
      </div>

      <div className="upi-form">
        <label htmlFor="upi-utr">Transaction reference (UTR / RRN)</label>
        <input
          id="upi-utr"
          value={utr}
          onChange={event => setUtr(event.target.value.replace(/\D/g, '').slice(0, 12))}
          maxLength={12}
          inputMode="numeric"
          autoComplete="off"
          placeholder="402318764512"
          aria-describedby="upi-utr-hint"
        />
        <p id="upi-utr-hint" className="upi-hint">Exactly 12 digits, from the payment details in your UPI app. The 4-digit UPI PIN reference is not it.</p>
        <p className="upi-warning"><AlertTriangle size={14} /> Pay the exact amount shown. A different amount cannot be confirmed, and we match every reference against the bank statement before the order is accepted.</p>

        <div className="upi-upload">
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => void pick(event.target.files?.[0])} />
          <button type="button" className="btn btn-ghost" onClick={() => fileInput.current?.click()}>
            {proof ? <Check size={15} /> : <Upload size={15} />} {proof ? 'Screenshot attached' : 'Attach screenshot (optional)'}
          </button>
          {proofName && <span className="upi-file">{proofName}</span>}
        </div>

        {error && <p className="form-error-banner" role="alert">{error}</p>}

        <button type="button" className="btn btn-primary upi-submit" disabled={busy || utr.trim().length < 6} onClick={() => void submit()}>
          {busy ? 'SUBMITTINGâ€¦' : 'I HAVE PAID â€” SUBMIT REFERENCE'}
        </button>

        <div className="upi-assurance"><ShieldCheck size={15} /><span>Your order is reserved now; it is confirmed as soon as we match the payment.</span></div>
        <div className="upi-warning"><AlertCircle size={14} /><span>Paid from a different UPI ID than usual? Mention it in an email to us with your order number.</span></div>
      </div>
    </section>
  );
}

'use client';

import { RouteLink } from '@/components/ui/route-link';
import { Footer } from '@/components/storefront/footer';
import { useUi } from '@/components/providers/app-providers';
import { useStorefrontData } from '@/components/providers/storefront-data';

export function ReturnsPolicyPage() {
  const { settings } = useStorefrontData();
  const contactEmail = settings.contactEmail;
  const { transition: onTransition } = useUi();
  return <>
    <main className="policy-page">
      <div className="breadcrumbs"><RouteLink href="/" onClick={onTransition}>Home</RouteLink><span>/</span><span>Returns &amp; refunds</span></div>
      <span className="eyebrow">The details matter</span>
      <h1>Returns &amp; refunds</h1>

      <div className="policy-lede">
        <p>If a piece is not right, you can send it back within seven days of delivery. This page explains what qualifies, how to start a return, and how the money comes back to you for each payment method we accept.</p>

        <p><strong>The window.</strong> Seven days from the day the parcel is delivered, not from the day you ordered. Start the return by writing to {contactEmail} with your order number and a photograph of the piece. We will reply with the return address and the next step.</p>

        <p><strong>What qualifies.</strong> The piece must be unworn, unwashed, free of perfume, deodorant and stains, and in its original packaging with tags attached. Try it on indoors, the way you would in a fitting room.</p>

        <p><strong>What does not qualify.</strong> Final-sale pieces, custom or bulk orders, and anything marked as non-returnable on its product page. Innerwear and accessories cannot be returned for hygiene reasons. A piece that has been altered, washed or damaged after delivery cannot be accepted.</p>

        <p><strong>Wrong, damaged or missing item.</strong> Tell us within 48 hours of delivery with photographs of the parcel and the piece. We cover the return shipping and send the correct piece or refund it in full, including any delivery fee you paid.</p>

        <p><strong>Changed your mind.</strong> The return shipping is yours unless the piece was wrong or damaged. We can arrange a pickup where our courier covers your pincode; otherwise we will share the return address and you can send it back with any tracked service. Keep the tracking number until the refund is complete.</p>

        <p><strong>Exchanges.</strong> If the fit is wrong, tell us the size you need when you write in. Exchanges depend on live stock. If your size is unavailable we will refund instead, unless you would rather wait for a restock.</p>

        <p><strong>How refunds are paid — UPI.</strong> If you paid by UPI scan and pay, the refund goes back to the same UPI ID the payment came from. We send it once the returned piece reaches us and passes inspection, usually within two business days of arrival, and it appears in your UPI app shortly after. We cannot send a UPI refund to a different person&rsquo;s UPI ID, because that is how payment fraud happens. If the original UPI ID is closed, we will ask you for bank details instead.</p>

        <p><strong>How refunds are paid — cash on delivery.</strong> If you paid the courier in cash, we refund by bank transfer. When you write in, send the account holder&rsquo;s name, account number and IFSC, and the name on the order so we can match it. Bank transfers usually land within three to five business days of inspection.</p>

        <p><strong>What is refunded.</strong> The price you paid for the returned piece, plus the delivery fee if the whole order is returned or if the fault was ours. If only part of an order comes back, the delivery fee is not refunded. Discounts applied to the order are adjusted proportionally.</p>

        <p><strong>Cancellations.</strong> You can cancel before the parcel is dispatched by writing to us, and we refund in full. Once dispatched, treat it as a return. If we cancel because a piece sold out or the address is not serviceable, you receive a full refund with no return needed.</p>

        <p><strong>If a refund is late.</strong> Write to {contactEmail} with the order number and the date the return was delivered. We will trace it and reply with the reference for the transfer.</p>

        <p><strong>One more thing.</strong> We will never ask for your UPI PIN, card number, CVV or a one-time password to process a refund. Anyone who does is not us.</p>
      </div>

      <p className="policy-lede"><small>Questions about a specific order? Write to {contactEmail} with the order number and we will pick it up from there.</small></p>
    </main>
    <Footer />
  </>;
}

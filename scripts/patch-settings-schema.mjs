// 1 — the UPI block leaves Settings; it lives in Payments, where the QR preview is.
// 2 — the order contact schema stops applying the *input* rule to stored data: an address typed before validation tightened was making the
//     Orders page and the dashboard fail their own response contract.
import { readFileSync, writeFileSync } from 'node:fs';

/* ── settings: drop the duplicated payment fields ── */
const settingsPath = 'components/admin/settings.tsx';
let settings = readFileSync(settingsPath, 'utf8');
const upiBlock = settings.match(/<label className="admin-check"><input type="checkbox" checked=\{draft\.upiEnabled\}[\s\S]*?<\/label><label>Payee name on the UPI app[\s\S]*?<\/label>/);
if (!upiBlock) throw new Error('UPI block not found in settings');
settings = settings.replace(upiBlock[0], '');
writeFileSync(settingsPath, settings, 'utf8');
console.log('settings: removed', upiBlock[0].length, 'chars of duplicated UPI fields');

/* ── schemas: separate the input rule from the stored shape ── */
const schemaPath = 'lib/api/schemas.ts';
let schemas = readFileSync(schemaPath, 'utf8');
schemas = schemas.replace(
  "export const contactSchema = z.object({ name: z.string().trim().min(2).max(120), phone: phoneSchema, email: accountEmailSchema });",
  `/**
 * A contact as it was stored when the order was placed. Deliberately lenient about the address: an order taken before the account rules
 * tightened (or a typo a customer confirmed) must not make every order unreadable.
 */
export const contactSchema = z.object({ name: z.string().trim().min(2).max(120), phone: phoneSchema, email: z.string().trim().min(1).max(254) });

/** What a new order must carry — the same shape, with the account e-mail rule applied. */
export const contactInputSchema = z.object({ name: z.string().trim().min(2).max(120), phone: phoneSchema, email: accountEmailSchema });`,
);
schemas = schemas.replace('  contact: contactSchema,\n  shippingAddress: addressSchema,', '  contact: contactInputSchema,\n  shippingAddress: addressSchema,');
writeFileSync(schemaPath, schemas, 'utf8');
console.log('schemas: contact split into stored and input');

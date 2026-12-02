/**
 * E-mail rules for customer accounts.
 *
 * The shop signs customers in with a Gmail address, and a wrong domain was getting through: `name@gmial.com` and `name@gmail` both looked
 * plausible enough to a loose regex. This module is the single place that decides what counts as an address, it is shared by the browser and
 * the server, and it repairs the typos people actually make instead of rejecting them.
 */

/** Domains an account may use. Change this one line to accept more providers. */
export const ALLOWED_EMAIL_DOMAINS = ['gmail.com'] as const;

const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** The misspellings of `gmail.com` that people actually type, mapped to the real thing. */
const DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com', 'gmailcom': 'gmail.com', 'gmaill.com': 'gmail.com', 'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com', 'gmail.in': 'gmail.com', 'gmeil.com': 'gmail.com', 'gmail.om': 'gmail.com',
  'gmaail.com': 'gmail.com', 'gmail.co.in': 'gmail.com', 'gmail.cpm': 'gmail.com', 'gmail.clm': 'gmail.com', 'gmail.conm': 'gmail.com',
  'googlemail.com': 'gmail.com', 'gmail.com.': 'gmail.com',
};

/** Trims, lower-cases and repairs the domain of an address. Safe on partial input. */
export function normaliseEmail(raw: string): string {
  const value = raw.trim().toLowerCase().replace(/\s+/g, '');
  const at = value.lastIndexOf('@');
  if (at === -1) return value;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1).replace(/\.+$/, '');
  return `${local}@${DOMAIN_TYPOS[domain] ?? domain}`;
}

/** '' when the address is acceptable for an account, otherwise the sentence to show under the field. */
export function emailProblem(raw: string): string {
  const value = normaliseEmail(raw);
  if (!value) return 'Enter your email address.';
  const at = value.lastIndexOf('@');
  if (at < 1) return 'Enter a valid Gmail address, e.g. name@gmail.com.';
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(local)) return 'The part before @ can use letters, numbers, dots, underscores or hyphens.';
  if (!domain.includes('.')) return 'Enter a valid Gmail address, e.g. name@gmail.com.';
  if (!domain.split('.').every(label => DOMAIN_LABEL.test(label))) return 'Enter a valid Gmail address, e.g. name@gmail.com.';
  if (!ALLOWED_EMAIL_DOMAINS.includes(domain as (typeof ALLOWED_EMAIL_DOMAINS)[number])) {
    return `For now accounts use ${ALLOWED_EMAIL_DOMAINS.map(domain => `@${domain}`).join(' or ')}. Enter a Gmail address.`;
  }
  if (local.length > 64 || value.length > 254) return 'That address is too long.';
  return '';
}

export const isValidAccountEmail = (raw: string) => emailProblem(raw) === '';

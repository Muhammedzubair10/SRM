// Search sheet: mark it as a nested scroll area, and repair the shipping line that was double-encoded in this file.
import { readFileSync, writeFileSync } from 'node:fs';

for (const path of ['components/storefront/search-overlay.tsx', 'components/storefront/side-menu.tsx']) {
  let text = readFileSync(path, 'utf8');
  text = text.replace('<section className="search-panel" aria-label="Search products">', '<section className="search-panel" aria-label="Search products" data-lenis-prevent>');
  text = text.replace(/Complimentary shipping over .{1,6}1,499/, 'Complimentary shipping over \u20b91,499');
  writeFileSync(path, text, 'utf8');
  const line = text.split('\n').find(entry => entry.includes('Complimentary shipping'));
  console.log(path, '->', line?.trim().slice(0, 90));
}

/**
 * SRM wordmark. The emblem is an inline SVG (gold gradient "S" ribbon) so it stays sharp at any size and needs no image request; the
 * wordmark is live text so it keeps the existing gradient/sheen styling and scales with the surrounding type scale.
 */
export function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <span className={`brand-mark ${small ? 'brand-mark-small' : ''}`} aria-label="SRM">
      <span>
        <svg className="brand-mark-emblem" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="srm-emblem-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#e6cfa6" />
              <stop offset="0.45" stopColor="#a47f4d" />
              <stop offset="1" stopColor="#e6cfa6" />
            </linearGradient>
          </defs>
          <path d="M18.6 9.1A6.9 6.9 0 0 0 5.4 9.1" fill="none" stroke="url(#srm-emblem-gold)" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M5.4 14.9a6.9 6.9 0 0 0 13.2 0" fill="none" stroke="url(#srm-emblem-gold)" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="12" cy="12" r="1.55" fill="url(#srm-emblem-gold)" />
        </svg>
        SRM
      </span>
      <i />
    </span>
  );
}

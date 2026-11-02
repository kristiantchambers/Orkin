/** Custom Orkin wordmark: a moon ring cut by a waterline, set beside an editorial serif. */
export function OrkinMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="orkin-mark">
      <defs>
        <linearGradient id="om-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e9f0f5" />
          <stop offset="1" stopColor="#86d6cb" />
        </linearGradient>
        <clipPath id="om-above">
          <rect x="0" y="0" width="32" height="19.2" />
        </clipPath>
      </defs>
      {/* the full ring, faint below the waterline as a reflection */}
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="url(#om-g)" strokeOpacity="0.35" strokeWidth="1.4" />
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="url(#om-g)" strokeWidth="1.6" clipPath="url(#om-above)" />
      {/* crescent */}
      <path d="M19.4 8.6a7 7 0 1 0 0 10.6a5.6 5.6 0 1 1 0-10.6z" fill="url(#om-g)" opacity="0.9" clipPath="url(#om-above)" />
      {/* waterline */}
      <path d="M3 19.6c3 0 3-1 6-1s3 1 6 1 3-1 6-1 3 1 6 1 3-1 2.5-1" fill="none" stroke="#86d6cb" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M8 23.2c2.2 0 2.2-.7 4.4-.7s2.2.7 4.4.7 2.2-.7 4.4-.7" fill="none" stroke="#86d6cb" strokeOpacity="0.45" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ large = false }: { large?: boolean }) {
  return (
    <span className={`wordmark${large ? ' wordmark--large' : ''}`}>
      <OrkinMark size={large ? 64 : 28} />
      <span className="wordmark__text">Orkin</span>
    </span>
  );
}

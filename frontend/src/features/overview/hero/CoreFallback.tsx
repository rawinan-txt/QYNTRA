/** Static stand-in when WebGL is unavailable, software-only, fails, or loses its context. */
export function CoreFallback() {
  return (
    <svg viewBox="0 0 400 300" className="h-full w-full" aria-hidden="true" data-gq-hero-fallback="">
      <defs>
        <linearGradient id="gq-core-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4F8CFF" />
          <stop offset="0.5" stopColor="#38D9E6" />
          <stop offset="1" stopColor="#A78BFA" />
        </linearGradient>
        <radialGradient id="gq-core-r" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#4F8CFF" stopOpacity="0.22" />
          <stop offset="1" stopColor="#4F8CFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="200" cy="150" rx="170" ry="120" fill="url(#gq-core-r)" />
      <g fill="none" stroke="url(#gq-core-g)" strokeLinecap="round">
        <ellipse cx="200" cy="150" rx="130" ry="46" strokeWidth="1.5" opacity="0.8" transform="rotate(-18 200 150)" />
        <ellipse cx="200" cy="150" rx="130" ry="46" strokeWidth="1.2" opacity="0.55" transform="rotate(42 200 150)" />
        <ellipse cx="200" cy="150" rx="130" ry="46" strokeWidth="1" opacity="0.4" transform="rotate(102 200 150)" />
        <ellipse cx="200" cy="150" rx="165" ry="22" strokeWidth="0.8" opacity="0.25" strokeDasharray="2 6" />
      </g>
    </svg>
  )
}

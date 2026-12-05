/**
 * Static stand-in for the Golden Particle Core: shown while the WebGL chunk loads, and when WebGL is unavailable,
 * software-only, fails or loses its context. Same coin, same emblem, a fixed three-quarter pose. Pure inline SVG.
 */
const R = 108
// Octagon with inradius 0.40·R (flat sides on the axes), matching the shader's emblem.
const OCT = Array.from({ length: 8 }, (_, k) => {
  const a = Math.PI / 8 + (k * Math.PI) / 4
  const c = (0.4 * R) / Math.cos(Math.PI / 8)
  return `${(c * Math.cos(a)).toFixed(2)},${(c * Math.sin(a)).toFixed(2)}`
}).join(' ')

export function CoinFallback() {
  return (
    <svg viewBox="0 0 400 300" className="h-full w-full" aria-hidden="true" data-gq-hero-fallback="" preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id="gq-coin-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#D4AF5F" stopOpacity="0.22" />
          <stop offset="1" stopColor="#D4AF5F" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="gq-coin-edge" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B8873A" />
          <stop offset="0.45" stopColor="#5E4115" />
          <stop offset="1" stopColor="#2A1C08" />
        </linearGradient>
        <linearGradient id="gq-coin-rim" x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#FFF0C2" />
          <stop offset="0.35" stopColor="#E2BC6A" />
          <stop offset="0.7" stopColor="#9C7228" />
          <stop offset="1" stopColor="#E9C77C" />
        </linearGradient>
        <radialGradient id="gq-coin-field" cx="0.32" cy="0.28" r="0.85">
          <stop offset="0" stopColor="#7A5A22" />
          <stop offset="0.55" stopColor="#3B290D" />
          <stop offset="1" stopColor="#1E1406" />
        </radialGradient>
        <linearGradient id="gq-coin-relief" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF3CF" />
          <stop offset="0.45" stopColor="#E7C477" />
          <stop offset="1" stopColor="#A87C2E" />
        </linearGradient>
        <linearGradient id="gq-coin-sheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0.3" stopColor="#FFF6DA" stopOpacity="0" />
          <stop offset="0.45" stopColor="#FFF6DA" stopOpacity="0.16" />
          <stop offset="0.6" stopColor="#FFF6DA" stopOpacity="0" />
        </linearGradient>
        <mask id="gq-coin-cut">
          <rect x="-200" y="-200" width="400" height="400" fill="#fff" />
          <line x1={0.05 * R} y1={0.05 * R} x2={0.62 * R} y2={0.62 * R} stroke="#000" strokeWidth={0.2 * R} />
        </mask>
      </defs>
      <ellipse cx="200" cy="150" rx="185" ry="140" fill="url(#gq-coin-glow)" />
      <g transform="translate(200 150)">
        {/* Edge: the coin's thickness, seen past the face in a three-quarter pose. */}
        <ellipse cx="13" cy="0" rx={R * 0.88} ry={R} fill="url(#gq-coin-edge)" />
        <ellipse cx="13" cy="0" rx={R * 0.88} ry={R} fill="none" stroke="#C99A4A" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="1 2.2" />
        <g transform={`scale(0.88 1)`}>
          <circle r={R} fill="url(#gq-coin-rim)" />
          <circle r={R * 0.865} fill="#2A1C08" opacity="0.65" />
          <circle r={R * 0.84} fill="url(#gq-coin-field)" />
          <circle r={R * 0.79} fill="none" stroke="#E2BC6A" strokeWidth={R * 0.022} strokeLinecap="round" strokeDasharray={`0.1 ${((2 * Math.PI * R * 0.79) / 84 - 0.1).toFixed(3)}`} />
          <circle r={R * 0.735} fill="none" stroke="#120B03" strokeOpacity="0.7" strokeWidth="1" />
          <circle r={R * 0.67} fill="none" stroke="#120B03" strokeOpacity="0.6" strokeWidth={R * 0.05} strokeDasharray={`0.8 ${((2 * Math.PI * R * 0.67) / 60 - 0.8).toFixed(3)}`} />
          <g fill="none" stroke="url(#gq-coin-relief)" strokeLinejoin="miter">
            <polygon points={OCT} strokeWidth={0.144 * R} mask="url(#gq-coin-cut)" />
            <line x1={0.13 * R} y1={0.13 * R} x2={0.53 * R} y2={0.53 * R} strokeWidth={0.124 * R} strokeLinecap="round" />
          </g>
          <rect x={-0.053 * R} y={-0.053 * R} width={0.106 * R} height={0.106 * R} transform="rotate(45)" fill="url(#gq-coin-relief)" />
          <circle r={R} fill="url(#gq-coin-sheen)" />
        </g>
      </g>
    </svg>
  )
}

import React from "react";

/**
 * Official CareerVerse AI orbital gradient logo:
 * Magenta-purple-blue gradient sphere with white "C", orbital swoosh ring, and accent dots.
 */
export default function CareerVerseLogo({ size = 32, className = "" }) {
  const uid = React.useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      style={{ flexShrink: 0, display: "inline-block" }}
    >
      <defs>
        <linearGradient id={`cv-sphere-${uid}`} x1="10" y1="50" x2="54" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#d92672" />
          <stop offset="48%" stopColor="#7c3aed" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id={`cv-ring-${uid}`} x1="8" y1="52" x2="56" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e11d74" />
          <stop offset="50%" stopColor="#7c3aed" />
          <stop offset="100%" stopColor="#1d74e8" />
        </linearGradient>
      </defs>

      {/* Top orbital dots */}
      <circle cx="31" cy="5.5" r="2.6" fill="#3b5bdb" />
      <circle cx="38" cy="6.2" r="1.5" fill="#4f46e5" />

      {/* Bottom orbital dots */}
      <circle cx="25.5" cy="58" r="1.5" fill="#db2777" />
      <circle cx="32.5" cy="58.5" r="2.5" fill="#e11d74" />

      {/* Outer subtle swoosh arc */}
      <path
        d="M 10 34 C 9 20, 18 11, 27 8.5"
        stroke={`url(#cv-ring-${uid})`}
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M 54 30 C 55 44, 46 53, 37 55.5"
        stroke={`url(#cv-ring-${uid})`}
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />

      {/* Main gradient sphere */}
      <circle cx="32" cy="32" r="20.5" fill={`url(#cv-sphere-${uid})`} />

      {/* Orbital ring wrapping sphere */}
      <path
        d="M 13.5 39.5 C 5.5 47.5, 11 54.5, 22 48.5 C 33 42.5, 45 31.5, 51.5 22.5 C 57.5 14, 51.5 9.5, 43 15.5"
        stroke={`url(#cv-ring-${uid})`}
        strokeWidth="3.1"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M 15.5 46.5 C 24 44.5, 37.5 35.5, 47.5 24.5"
        stroke="#ffffff"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />

      {/* Bold white C */}
      <path
        d="M 38.8 26.2 A 8.4 8.4 0 1 0 38.8 37.8"
        stroke="#ffffff"
        strokeWidth="5.4"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

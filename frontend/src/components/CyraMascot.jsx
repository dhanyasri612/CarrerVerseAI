import React, { useId } from "react";

/**
 * Reusable CareerVerse AI Companion ("Cyra") 3D-shaded mascot.
 * White & pearl-silver body, deep navy visor, bright cyan expressive eyes,
 * blue/violet accent lighting, and CareerVerse 'C' chest emblem.
 */
export default function CyraMascot({
  size = 96,
  isSpeaking = false,
  className = "",
  style = {},
}) {
  const uid = useId().replace(/:/g, "");

  return (
    <svg
      width={size}
      height={Math.round(size * 1.08)}
      viewBox="0 0 230 250"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
      role="img"
      aria-label="Cyra AI Career Companion"
    >
      <defs>
        <linearGradient id={`cyraBody_${uid}`} x1="40" y1="20" x2="190" y2="230" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="60%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </linearGradient>
        <linearGradient id={`cyraVisor_${uid}`} x1="65" y1="62" x2="165" y2="118" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0B1220" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id={`cyraAccent_${uid}`} x1="80" y1="140" x2="150" y2="210" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
        <radialGradient id={`cyraGlow_${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity={isSpeaking ? "0.7" : "0.45"} />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Ground Shadow */}
      <ellipse cx="115" cy="236" rx="56" ry="9" fill="#0F172A" fillOpacity="0.18" />

      {/* Antenna */}
      <rect x="111" y="16" width="8" height="22" rx="4" fill="#94A3B8" />
      <circle cx="115" cy="14" r="8" fill={`url(#cyraAccent_${uid})`} />
      <circle cx="115" cy="14" r="16" fill={`url(#cyraGlow_${uid})`} />

      {/* Ear Pods */}
      <rect x="34" y="72" width="16" height="38" rx="8" fill="#1E293B" />
      <rect x="38" y="80" width="6" height="22" rx="3" fill="#38BDF8" />
      <rect x="180" y="72" width="16" height="38" rx="8" fill="#1E293B" />
      <rect x="186" y="80" width="6" height="22" rx="3" fill="#38BDF8" />

      {/* Head Shell */}
      <rect
        x="46"
        y="36"
        width="138"
        height="100"
        rx="44"
        fill={`url(#cyraBody_${uid})`}
        stroke="#CBD5E1"
        strokeWidth="2"
      />

      {/* Deep Navy Visor */}
      <rect x="62" y="54" width="106" height="64" rx="28" fill={`url(#cyraVisor_${uid})`} />
      <rect x="66" y="57" width="98" height="14" rx="7" fill="#FFFFFF" fillOpacity="0.09" />

      {/* Bright Cyan Expressive Eyes */}
      <path d="M84 85C84 78.5 94 78.5 94 85" stroke="#38BDF8" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M136 85C136 78.5 146 78.5 146 85" stroke="#38BDF8" strokeWidth="5.5" strokeLinecap="round" />

      {/* Friendly Smile / Speaking Indicator */}
      {isSpeaking ? (
        <ellipse cx="115" cy="98" rx="10" ry="5.5" fill="#38BDF8" />
      ) : (
        <path d="M104 97C109 103 121 103 126 97" stroke="#60A5FA" strokeWidth="4" strokeLinecap="round" />
      )}

      {/* Neck */}
      <rect x="96" y="134" width="38" height="14" rx="6" fill="#334155" />

      {/* Left & Right Arms */}
      <rect
        x="36"
        y="152"
        width="22"
        height="54"
        rx="11"
        transform="rotate(14 36 152)"
        fill={`url(#cyraBody_${uid})`}
        stroke="#CBD5E1"
        strokeWidth="1.5"
      />
      <rect
        x="172"
        y="158"
        width="22"
        height="54"
        rx="11"
        transform="rotate(-14 172 158)"
        fill={`url(#cyraBody_${uid})`}
        stroke="#CBD5E1"
        strokeWidth="1.5"
      />

      {/* Torso */}
      <rect
        x="58"
        y="144"
        width="114"
        height="82"
        rx="32"
        fill={`url(#cyraBody_${uid})`}
        stroke="#CBD5E1"
        strokeWidth="2"
      />

      {/* CareerVerse 'C' Emblem */}
      <circle cx="115" cy="184" r="21" fill="#0F172A" fillOpacity="0.06" />
      <path
        d="M126 175C123.3 171.8 119.3 170 115 170C106.7 170 100 176.3 100 184C100 191.7 106.7 198 115 198C119.4 198 123.5 196.1 126.2 192.9"
        stroke={`url(#cyraAccent_${uid})`}
        strokeWidth="6.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

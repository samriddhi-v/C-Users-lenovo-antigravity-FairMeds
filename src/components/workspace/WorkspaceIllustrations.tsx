import React from 'react';

interface ArtProps {
  reduceMotion?: boolean;
  className?: string;
}

/** Apothecary bottles and a brass leaf for the pharmacy workspace. */
export const PharmacyWorkspaceArt: React.FC<ArtProps> = ({
  reduceMotion = false,
  className = '',
}) => (
  <svg
    viewBox="0 0 280 180"
    className={className}
    role="img"
    aria-label="Apothecary bottles and a botanical leaf"
    fill="none"
  >
    <defs>
      <linearGradient id="pharmBottle" x1="40" y1="30" x2="120" y2="170" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F7F1E6" />
        <stop offset="100%" stopColor="#D0B17B" />
      </linearGradient>
      <linearGradient id="pharmLeaf" x1="150" y1="20" x2="250" y2="150" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#A7B5A0" />
        <stop offset="100%" stopColor="#315B4B" />
      </linearGradient>
    </defs>
    <ellipse cx="150" cy="158" rx="92" ry="12" fill="#244536" fillOpacity="0.18" />
    <path
      d="M168 148 C168 78, 214 62, 236 28 C214 70, 168 86, 168 148 Z"
      fill="url(#pharmLeaf)"
      className={reduceMotion ? '' : 'fm-float-drift'}
    />
    <path d="M176 132 C196 96, 214 78, 228 48" stroke="#D0B17B" strokeWidth="2" strokeLinecap="round" />
    <rect x="46" y="62" width="46" height="86" rx="16" fill="url(#pharmBottle)" />
    <rect x="58" y="40" width="22" height="26" rx="6" fill="#FFFCF6" />
    <rect x="52" y="96" width="34" height="16" rx="4" fill="#B96F58" fillOpacity="0.85" />
    <rect x="108" y="78" width="38" height="70" rx="14" fill="#FFFCF6" fillOpacity="0.92" />
    <rect x="118" y="58" width="18" height="24" rx="5" fill="#315B4B" />
    <rect x="114" y="108" width="26" height="12" rx="3" fill="#A7B5A0" />
    <circle cx="214" cy="46" r="10" fill="#D0B17B" className={reduceMotion ? '' : 'fm-soft-glow'} />
  </svg>
);

/** A reviewed prescription note and a locality marker for patients. */
export const PatientWorkspaceArt: React.FC<ArtProps> = ({
  reduceMotion = false,
  className = '',
}) => (
  <svg
    viewBox="0 0 280 180"
    className={className}
    role="img"
    aria-label="A medicine note and a place marker"
    fill="none"
  >
    <defs>
      <linearGradient id="patientCard" x1="40" y1="30" x2="180" y2="160" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFCF6" />
        <stop offset="100%" stopColor="#E7EFE4" />
      </linearGradient>
    </defs>
    <ellipse cx="150" cy="158" rx="88" ry="12" fill="#315B4B" fillOpacity="0.12" />
    <rect x="38" y="36" width="128" height="108" rx="18" fill="url(#patientCard)" stroke="#A7B5A0" />
    <rect x="54" y="54" width="72" height="8" rx="4" fill="#315B4B" fillOpacity="0.8" />
    <rect x="54" y="72" width="96" height="6" rx="3" fill="#A7B5A0" />
    <rect x="54" y="86" width="84" height="6" rx="3" fill="#D0B17B" />
    <rect x="54" y="108" width="48" height="16" rx="8" fill="#315B4B" />
    <path
      d="M196 132 C196 96, 214 78, 230 62 C246 78, 264 96, 264 132 C248 132, 236 118, 230 108 C224 118, 212 132, 196 132 Z"
      fill="#B96F58"
      className={reduceMotion ? '' : 'fm-float-slow'}
    />
    <circle cx="230" cy="96" r="8" fill="#FFFCF6" />
  </svg>
);

/** A dispensary cupboard for the clinic workspace. */
export const ClinicWorkspaceArt: React.FC<ArtProps> = ({
  reduceMotion = false,
  className = '',
}) => (
  <svg
    viewBox="0 0 280 180"
    className={className}
    role="img"
    aria-label="A clinic dispensary cupboard and a small plant"
    fill="none"
  >
    <defs>
      <linearGradient id="clinicWood" x1="36" y1="28" x2="180" y2="160" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#3E6A56" />
        <stop offset="100%" stopColor="#244536" />
      </linearGradient>
    </defs>
    <ellipse cx="146" cy="160" rx="96" ry="11" fill="#244536" fillOpacity="0.16" />
    <rect x="36" y="34" width="150" height="118" rx="16" fill="url(#clinicWood)" />
    <rect x="48" y="48" width="58" height="40" rx="8" fill="#FFFCF6" fillOpacity="0.92" />
    <rect x="114" y="48" width="58" height="40" rx="8" fill="#F3EDE2" />
    <rect x="48" y="98" width="124" height="38" rx="8" fill="#1C382C" fillOpacity="0.35" />
    <circle cx="77" cy="68" r="4" fill="#D0B17B" />
    <circle cx="143" cy="68" r="4" fill="#D0B17B" />
    <rect x="102" y="112" width="16" height="6" rx="3" fill="#D0B17B" />
    <path
      d="M214 146 C214 112, 232 96, 248 70 C240 98, 228 108, 220 124"
      stroke="#A7B5A0"
      strokeWidth="3"
      strokeLinecap="round"
      className={reduceMotion ? '' : 'fm-float-drift'}
    />
    <ellipse cx="236" cy="78" rx="16" ry="10" fill="#A7B5A0" transform="rotate(-28 236 78)" />
    <ellipse cx="252" cy="92" rx="14" ry="8" fill="#315B4B" transform="rotate(18 252 92)" />
    <rect x="242" y="128" width="18" height="16" rx="4" fill="#B96F58" />
  </svg>
);

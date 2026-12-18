import React from 'react';

export const FairMedsLogoMark: React.FC<{
  className?: string;
  variant?: 'badge' | 'light';
}> = ({ className = 'w-8 h-8', variant = 'badge' }) => (
  <svg
    viewBox="0 0 44 44"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="fmLogoBg" x1="4" y1="4" x2="40" y2="40" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1E3B2E" />
        <stop offset="55%" stopColor="#2B5242" />
        <stop offset="100%" stopColor="#3B6B58" />
      </linearGradient>
      <linearGradient id="fmLeafCenter" x1="22" y1="8" x2="22" y2="33" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#DCE6D7" />
        <stop offset="100%" stopColor="#8FA48A" />
      </linearGradient>
      <linearGradient id="fmLeafGold" x1="22" y1="18" x2="34" y2="31" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F1D8A5" />
        <stop offset="100%" stopColor="#C8A262" />
      </linearGradient>
    </defs>

    {variant === 'badge' ? (
      <>
        <rect width="44" height="44" rx="12" fill="url(#fmLogoBg)" />
        <rect
          x="1"
          y="1"
          width="42"
          height="42"
          rx="11"
          stroke="#D0B17B"
          strokeOpacity="0.28"
          strokeWidth="1"
        />
      </>
    ) : (
      <circle cx="22" cy="22" r="20" fill="#FFFCF6" fillOpacity="0.14" stroke="#D0B17B" strokeOpacity="0.35" />
    )}

    {/* Center upright apothecary leaf */}
    <path
      d="M22 8.5 C15.5 13.8, 14.5 22.8, 22 31.5 C29.5 22.8, 28.5 13.8, 22 8.5 Z"
      fill="url(#fmLeafCenter)"
    />
    {/* Left warm-white botanical petal */}
    <path
      d="M10.5 22.8 C13.8 17.5, 19.8 17.5, 22 29.8 C16.6 29.8, 12.2 27.2, 10.5 22.8 Z"
      fill="#FFFCF6"
      fillOpacity="0.94"
    />
    {/* Right muted-brass botanical petal */}
    <path
      d="M33.5 22.8 C30.2 17.5, 24.2 17.5, 22 29.8 C27.4 29.8, 31.8 27.2, 33.5 22.8 Z"
      fill="url(#fmLeafGold)"
    />
    {/* Delicate central apothecary stem + cross vein */}
    <path
      d="M22 13 V34.5"
      stroke={variant === 'badge' ? '#1E3B2E' : '#244536'}
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <path
      d="M19.5 20.5 H24.5"
      stroke={variant === 'badge' ? '#1E3B2E' : '#244536'}
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
);

export const LandingHeroIllustration: React.FC<{ reduceMotion?: boolean }> = ({
  reduceMotion = false,
}) => (
  <svg
    viewBox="0 0 600 470"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-full h-auto drop-shadow-[0_18px_35px_rgba(36,69,54,0.12)]"
    role="img"
    aria-label="Botanical illustration of connected Indian pharmacies and medicine care"
  >
    <defs>
      <linearGradient id="heroForestDeep" x1="120" y1="20" x2="540" y2="430" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1D3A2D" />
        <stop offset="50%" stopColor="#284E3E" />
        <stop offset="100%" stopColor="#3B6654" />
      </linearGradient>
      <linearGradient id="heroForestMid" x1="180" y1="60" x2="560" y2="390" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#315B4B" stopOpacity="0.65" />
        <stop offset="100%" stopColor="#1E3A2D" stopOpacity="0.15" />
      </linearGradient>
      <linearGradient id="heroTerracotta" x1="330" y1="245" x2="560" y2="430" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#C87D64" />
        <stop offset="55%" stopColor="#B96F58" />
        <stop offset="100%" stopColor="#9A533E" />
      </linearGradient>
      <radialGradient id="heroBrassSphere" cx="35%" cy="30%" r="65%">
        <stop offset="0%" stopColor="#FFF2D0" />
        <stop offset="45%" stopColor="#DFBF84" />
        <stop offset="85%" stopColor="#B88E4A" />
        <stop offset="100%" stopColor="#9C7334" />
      </radialGradient>
      <radialGradient id="heroBrassGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#F5DFB0" stopOpacity="0.65" />
        <stop offset="60%" stopColor="#D0B17B" stopOpacity="0.22" />
        <stop offset="100%" stopColor="#D0B17B" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="heroLeafSage" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#C8D5C4" />
        <stop offset="100%" stopColor="#7E9478" />
      </linearGradient>
      <linearGradient id="heroLeafLight" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#DCE6D8" />
        <stop offset="100%" stopColor="#9DB097" />
      </linearGradient>
      <linearGradient id="heroBlisterBg" x1="350" y1="270" x2="500" y2="395" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFCF6" />
        <stop offset="100%" stopColor="#EDE4D4" />
      </linearGradient>
      <filter id="heroSoftShadow" x="-15%" y="-15%" width="130%" height="135%">
        <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#183024" floodOpacity="0.24" />
      </filter>
      <filter id="heroCardShadow" x="-15%" y="-15%" width="135%" height="140%">
        <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#1B3427" floodOpacity="0.28" />
      </filter>
    </defs>

    {/* Subtle warm parchment ambient halo behind composition */}
    <ellipse cx="320" cy="240" rx="260" ry="205" fill="#EAE3D7" fillOpacity="0.55" />

    {/* Main organic Deep Forest botanical arch */}
    <path
      d="M158 50 C252 14, 444 14, 526 94 C584 152, 578 318, 514 388 C448 458, 240 452, 152 390 C76 336, 86 112, 158 50 Z"
      fill="url(#heroForestDeep)"
    />

    {/* Layered subtle inner botanical canopy wave */}
    <path
      d="M210 74 C310 38, 466 64, 524 162 C558 220, 528 320, 446 356 C352 398, 200 340, 174 236 C154 158, 172 88, 210 74 Z"
      fill="url(#heroForestMid)"
    />

    {/* Warm Terracotta organic fold */}
    <path
      d="M332 276 C392 224, 502 232, 548 294 C580 338, 538 410, 466 426 C392 442, 290 346, 332 276 Z"
      fill="url(#heroTerracotta)"
      fillOpacity="0.92"
    />

    {/* 3D Shaded Golden Brass Spheres + Ambient Halo */}
    <circle
      cx="228"
      cy="126"
      r="64"
      fill="url(#heroBrassGlow)"
      className={reduceMotion ? '' : 'fm-soft-glow'}
    />
    <circle
      cx="228"
      cy="126"
      r="32"
      fill="url(#heroBrassSphere)"
      filter="url(#heroSoftShadow)"
      className={reduceMotion ? '' : 'fm-float-slow'}
    />
    <circle
      cx="464"
      cy="104"
      r="16"
      fill="url(#heroBrassSphere)"
      filter="url(#heroSoftShadow)"
      className={reduceMotion ? '' : 'fm-float-slow'}
    />
    <circle
      cx="238"
      cy="358"
      r="14"
      fill="url(#heroBrassSphere)"
      filter="url(#heroSoftShadow)"
    />
    <circle cx="192" cy="304" r="6" fill="#F5DFB0" fillOpacity="0.85" />
    <circle cx="496" cy="212" r="5" fill="#F5DFB0" fillOpacity="0.7" />

    {/* Left Foreground Layered Botanical Branch with Leaf Venation */}
    <g className={reduceMotion ? '' : 'fm-float-drift'}>
      <path
        d="M74 416 C126 318, 138 228, 174 126"
        stroke="#B5C5AF"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M114 352 C134 294, 152 246, 178 188"
        stroke="#8EA388"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.75"
      />

      {/* Top tip leaf */}
      <g>
        <path
          d="M174 134 C146 96, 154 62, 184 68 C200 90, 194 118, 174 134 Z"
          fill="url(#heroLeafLight)"
        />
        <path d="M175 128 C172 108, 176 88, 182 74" stroke="#456B59" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      </g>

      {/* Left upper leaf */}
      <g>
        <path
          d="M152 178 C102 152, 74 168, 86 202 C108 214, 138 202, 152 178 Z"
          fill="url(#heroLeafSage)"
        />
        <path d="M148 180 C126 178, 108 184, 92 196" stroke="#315B4B" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
      </g>

      {/* Right mid leaf */}
      <g>
        <path
          d="M154 218 C198 190, 232 204, 224 236 C200 250, 172 240, 154 218 Z"
          fill="url(#heroLeafLight)"
        />
        <path d="M160 220 C182 214, 200 218, 216 230" stroke="#315B4B" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
      </g>

      {/* Left mid-lower leaf */}
      <g>
        <path
          d="M134 258 C84 248, 60 274, 78 302 C106 308, 128 288, 134 258 Z"
          fill="url(#heroLeafSage)"
        />
        <path d="M130 262 C110 268, 94 278, 82 294" stroke="#315B4B" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
      </g>

      {/* Right lower leaf */}
      <g>
        <path
          d="M124 316 C168 302, 198 318, 188 346 C164 354, 140 338, 124 316 Z"
          fill="url(#heroLeafSage)"
          opacity="0.92"
        />
        <path d="M128 318 C150 318, 168 324, 182 338" stroke="#315B4B" strokeWidth="1.1" strokeLinecap="round" opacity="0.5" />
      </g>
    </g>

    {/* Right Upper Botanical Sprig */}
    <g opacity="0.95">
      <path
        d="M548 64 C502 104, 468 144, 424 180"
        stroke="#C8D6C3"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M478 122 C464 86, 478 60, 502 70 C508 94, 496 112, 478 122 Z"
        fill="url(#heroLeafLight)"
      />
      <path
        d="M452 154 C488 152, 512 172, 496 194 C474 194, 458 176, 452 154 Z"
        fill="url(#heroLeafSage)"
      />
      <path
        d="M510 92 C536 90, 554 106, 542 124 C524 126, 514 110, 510 92 Z"
        fill="url(#heroLeafLight)"
        opacity="0.88"
      />
    </g>

    {/* Connected Independent Pharmacies Network Constellation */}
    <g>
      {/* Glowing connection paths */}
      <line x1="294" y1="184" x2="412" y2="152" stroke="#F5DFB0" strokeOpacity="0.45" strokeWidth="4" />
      <line x1="294" y1="184" x2="412" y2="152" stroke="#D0B17B" strokeWidth="2" strokeDasharray="5 4" />

      <line x1="294" y1="184" x2="356" y2="264" stroke="#F5DFB0" strokeOpacity="0.45" strokeWidth="4" />
      <line x1="294" y1="184" x2="356" y2="264" stroke="#D0B17B" strokeWidth="2" strokeDasharray="5 4" />

      <line x1="412" y1="152" x2="356" y2="264" stroke="#FFFCF6" strokeOpacity="0.65" strokeWidth="1.8" />

      {/* Node 1: Flagship Pharmacy Storefront */}
      <g filter="url(#heroSoftShadow)">
        <circle cx="294" cy="184" r="32" fill="#FFFCF6" stroke="#D0B17B" strokeWidth="2.5" />
        <circle cx="294" cy="184" r="27" fill="#F3EDE2" fillOpacity="0.55" />
        {/* Store awning + walls */}
        <path d="M279 179 H309 L305 170 H283 Z" fill="#244536" />
        <path d="M282 179 V195 H306 V179" stroke="#315B4B" strokeWidth="2" strokeLinejoin="round" fill="#FFFCF6" />
        <rect x="290" y="185" width="8" height="10" rx="1" fill="#D0B17B" />
        <circle cx="318" cy="162" r="5" fill="#315B4B" stroke="#FFFCF6" strokeWidth="1.5" />
      </g>

      {/* Node 2: Partner Pharmacy */}
      <g filter="url(#heroSoftShadow)">
        <circle cx="412" cy="152" r="27" fill="#FFFCF6" stroke="#A7B5A0" strokeWidth="2.2" />
        <path d="M400 148 H424 L421 141 H403 Z" fill="#315B4B" />
        <rect x="402" y="148" width="20" height="13" rx="1.5" stroke="#315B4B" strokeWidth="1.8" fill="#FFFCF6" />
        <rect x="409" y="153" width="6" height="8" fill="#B96F58" />
      </g>

      {/* Node 3: Verified Local Pharmacy */}
      <g filter="url(#heroSoftShadow)">
        <circle cx="356" cy="264" r="28" fill="#FFFCF6" stroke="#D0B17B" strokeWidth="2.2" />
        <path d="M344 260 H368 L365 253 H347 Z" fill="#244536" />
        <rect x="346" y="260" width="20" height="13" rx="1.5" stroke="#315B4B" strokeWidth="1.8" fill="#FFFCF6" />
        <rect x="353" y="265" width="6" height="8" fill="#A7B5A0" />
      </g>
    </g>

    {/* Shaded Apothecary Medicine Blister Card */}
    <g
      transform="rotate(-24 440 342)"
      filter="url(#heroCardShadow)"
      className={reduceMotion ? '' : 'fm-float-slow'}
    >
      <rect
        x="376"
        y="300"
        width="126"
        height="82"
        rx="16"
        fill="url(#heroBlisterBg)"
        stroke="#DDD5C7"
        strokeWidth="2"
      />
      <rect
        x="383"
        y="307"
        width="112"
        height="68"
        rx="11"
        stroke="#D0B17B"
        strokeOpacity="0.35"
        strokeDasharray="3 3"
      />
      {/* Pill blisters with highlight & inner depth */}
      {[
        { cx: 403, cy: 325, c1: '#E9CE99', c2: '#C29A5B' },
        { cx: 439, cy: 325, c1: '#D58C75', c2: '#A85B44' },
        { cx: 475, cy: 325, c1: '#E9CE99', c2: '#C29A5B' },
        { cx: 403, cy: 356, c1: '#D58C75', c2: '#A85B44' },
        { cx: 439, cy: 356, c1: '#E9CE99', c2: '#C29A5B' },
        { cx: 475, cy: 356, c1: '#BDD0B6', c2: '#7F9679' },
      ].map((pill, i) => (
        <g key={i}>
          <circle cx={pill.cx} cy={pill.cy} r="11" fill="#EAE3D7" stroke="#D2C8B6" strokeWidth="1" />
          <circle cx={pill.cx} cy={pill.cy} r="8" fill={pill.c2} />
          <circle cx={pill.cx - 1.5} cy={pill.cy - 1.5} r="5.5" fill={pill.c1} />
          <ellipse cx={pill.cx - 2.5} cy={pill.cy - 3} rx="2.5" ry="1.3" fill="#FFFCF6" fillOpacity="0.7" />
        </g>
      ))}
    </g>
  </svg>
);

export const FeatureMotifGraphic: React.FC<{
  kind: 'stock' | 'rescue' | 'discovery' | 'suppliers' | 'pool';
}> = ({ kind }) => {
  return (
    <svg viewBox="0 0 80 68" fill="none" className="w-16 h-14 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={`featGrad-${kind}`} x1="10" y1="8" x2="70" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#315B4B" />
          <stop offset="100%" stopColor="#244536" />
        </linearGradient>
      </defs>

      {/* Organic corner sage/terracotta botanical accent */}
      <path
        d="M22 14 C40 4, 68 8, 72 30 C76 50, 52 62, 32 56 C16 50, 8 24, 22 14 Z"
        fill={kind === 'rescue' ? '#B96F58' : '#A7B5A0'}
        fillOpacity={kind === 'rescue' ? '0.2' : '0.28'}
      />
      <circle cx="58" cy="18" r="10" fill="#D0B17B" fillOpacity="0.28" />

      {kind === 'stock' && (
        <>
          <rect x="14" y="18" width="34" height="34" rx="8" fill="#FFFCF6" stroke="#315B4B" strokeWidth="2" />
          <path d="M22 33 H40 M22 40 H34 M31 24 V30 M28 27 H34" stroke="#315B4B" strokeWidth="2" strokeLinecap="round" />
          <circle cx="50" cy="46" r="10" fill="url(#featGrad-stock)" />
          <path d="M46 46 L49 49 L55 43" stroke="#D0B17B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}

      {kind === 'rescue' && (
        <>
          <rect x="16" y="14" width="28" height="38" rx="7" fill="#FFFCF6" stroke="#315B4B" strokeWidth="2" />
          <rect x="23" y="10" width="14" height="6" rx="2" fill="#D0B17B" stroke="#315B4B" strokeWidth="1.5" />
          <path d="M23 26 H37 M23 33 H33" stroke="#315B4B" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="48" cy="43" r="11" fill="#FFFCF6" stroke="#B96F58" strokeWidth="2" />
          <path d="M48 38 V43.5 L51.5 45.5" stroke="#B96F58" strokeWidth="2" strokeLinecap="round" />
        </>
      )}

      {kind === 'discovery' && (
        <>
          <rect x="14" y="22" width="22" height="12" rx="6" transform="rotate(-32 14 22)" fill="#FFFCF6" stroke="#315B4B" strokeWidth="2" />
          <circle cx="40" cy="34" r="14" fill="#FFFCF6" stroke="#315B4B" strokeWidth="2" />
          <path d="M50 44 L60 54" stroke="#244536" strokeWidth="3" strokeLinecap="round" />
          <path d="M35 34 H45 M40 29 V39" stroke="#D0B17B" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}

      {kind === 'suppliers' && (
        <>
          <rect x="12" y="18" width="40" height="30" rx="8" fill="#FFFCF6" stroke="#315B4B" strokeWidth="2" />
          <circle cx="24" cy="32" r="5.5" fill="#A7B5A0" />
          <path d="M34 29 H46 M34 36 H43" stroke="#315B4B" strokeWidth="2" strokeLinecap="round" />
          <circle cx="52" cy="18" r="9.5" fill="#315B4B" />
          <path d="M48.5 18 L51 20.5 L56 15.5" stroke="#FFFCF6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}

      {kind === 'pool' && (
        <>
          <circle cx="38" cy="34" r="17" stroke="#DDD5C7" strokeWidth="5" fill="#FFFCF6" />
          <path d="M38 17 A17 17 0 1 1 22 40" stroke="#315B4B" strokeWidth="5" strokeLinecap="round" />
          <path d="M22 40 A17 17 0 0 1 38 17" stroke="#B96F58" strokeWidth="5" strokeLinecap="round" strokeDasharray="3 5" />
          <circle cx="38" cy="34" r="7" fill="#D0B17B" />
        </>
      )}
    </svg>
  );
};

export const BotanicalEmptyIllustration: React.FC = () => (
  <svg viewBox="0 0 160 120" fill="none" className="w-32 h-24 mx-auto" aria-hidden="true">
    <ellipse cx="80" cy="96" rx="52" ry="11" fill="#EAE3D7" />
    <circle cx="80" cy="54" r="38" fill="#A7B5A0" fillOpacity="0.16" />
    {/* Apothecary botanical sprig */}
    <path d="M80 92 C80 68, 82 46, 80 24" stroke="#315B4B" strokeWidth="2.2" strokeLinecap="round" />
    <path
      d="M80 44 C60 32, 44 40, 50 58 C60 62, 72 54, 80 44 Z"
      fill="#A7B5A0"
      fillOpacity="0.65"
      stroke="#315B4B"
      strokeWidth="1.6"
    />
    <path d="M77 45 C67 45, 58 49, 53 55" stroke="#315B4B" strokeWidth="1" opacity="0.6" />
    <path
      d="M80 60 C100 48, 116 56, 110 74 C100 78, 88 70, 80 60 Z"
      fill="#D0B17B"
      fillOpacity="0.48"
      stroke="#315B4B"
      strokeWidth="1.6"
    />
    <path d="M83 61 C93 61, 102 65, 107 71" stroke="#315B4B" strokeWidth="1" opacity="0.6" />
    <path
      d="M80 30 C72 20, 74 12, 80 12 C86 12, 88 20, 80 30 Z"
      fill="#D0B17B"
      stroke="#315B4B"
      strokeWidth="1.4"
    />
  </svg>
);

export const UploadMotifIllustration: React.FC<{
  variant?: 'invoice' | 'prescription';
}> = ({ variant = 'invoice' }) => (
  <svg viewBox="0 0 116 88" fill="none" className="w-24 h-18 mx-auto" aria-hidden="true">
    {/* Soft organic botanical halo */}
    <circle cx="64" cy="40" r="30" fill="#A7B5A0" fillOpacity="0.24" />
    <circle cx="38" cy="50" r="18" fill="#D0B17B" fillOpacity="0.18" />

    {/* Left botanical leaf sprig */}
    <path d="M22 68 C22 50, 26 38, 34 26" stroke="#315B4B" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
    <path d="M26 48 C14 44, 12 52, 18 58 C23 58, 26 54, 26 48 Z" fill="#A7B5A0" stroke="#315B4B" strokeWidth="1.2" />

    {/* Right botanical leaf sprig */}
    <path d="M94 64 C94 48, 90 36, 84 26" stroke="#315B4B" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
    <path d="M90 46 C100 42, 104 49, 98 55 C93 55, 90 51, 90 46 Z" fill="#A7B5A0" stroke="#315B4B" strokeWidth="1.2" />

    {/* Document sheet */}
    <rect x="34" y="14" width="46" height="56" rx="8" fill="#FFFCF6" stroke="#315B4B" strokeWidth="2" />
    {variant === 'prescription' ? (
      <>
        <text
          x="43"
          y="33"
          fill="#244536"
          fontSize="14"
          fontWeight="700"
          fontFamily="Fraunces, Georgia, serif"
        >
          Rx
        </text>
        <path d="M42 42 H70 M42 49 H66 M42 56 H58" stroke="#A7B5A0" strokeWidth="2.2" strokeLinecap="round" />
      </>
    ) : (
      <>
        <path d="M42 26 H72 M42 35 H68 M42 44 H64 M42 53 H56" stroke="#A7B5A0" strokeWidth="2.2" strokeLinecap="round" />
      </>
    )}

    {/* Action badge */}
    <circle cx="76" cy="58" r="13" fill="#315B4B" stroke="#FFFCF6" strokeWidth="2" />
    <path
      d="M76 63 V53 M72 57 L76 53 L80 57"
      stroke="#D0B17B"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const GreetingBotanicalBackdrop: React.FC = () => (
  <svg
    viewBox="0 0 380 160"
    fill="none"
    className="h-full w-auto opacity-85 pointer-events-none select-none"
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="greetGoldOrb" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#F5DFB0" stopOpacity="0.65" />
        <stop offset="100%" stopColor="#D0B17B" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="greetLeaf1" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#C1D0BC" />
        <stop offset="100%" stopColor="#7C967A" />
      </linearGradient>
    </defs>

    <circle cx="295" cy="52" r="76" fill="url(#greetGoldOrb)" />
    <circle cx="338" cy="112" r="44" fill="#A7B5A0" fillOpacity="0.22" />

    {/* Sweeping botanical branch */}
    <path d="M188 156 C238 110, 262 66, 304 12" stroke="#315B4B" strokeOpacity="0.34" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M276 156 C306 122, 330 88, 358 46" stroke="#315B4B" strokeOpacity="0.24" strokeWidth="1.8" strokeLinecap="round" />

    {/* Shaded leaves */}
    <path d="M262 60 C222 46, 200 62, 214 84 C236 86, 252 76, 262 60 Z" fill="url(#greetLeaf1)" fillOpacity="0.72" />
    <path d="M254 64 C238 64, 226 70, 218 78" stroke="#315B4B" strokeOpacity="0.4" strokeWidth="1" />

    <path d="M248 94 C286 84, 306 100, 290 122 C268 124, 254 110, 248 94 Z" fill="#315B4B" fillOpacity="0.28" />
    <path d="M286 34 C318 26, 338 44, 324 64 C302 66, 290 50, 286 34 Z" fill="url(#greetLeaf1)" fillOpacity="0.7" />
    <path d="M326 84 C354 74, 372 88, 360 108 C340 110, 330 98, 326 84 Z" fill="#B96F58" fillOpacity="0.28" />

    {/* Golden pollen berries */}
    <circle cx="298" cy="78" r="4" fill="#D0B17B" fillOpacity="0.85" />
    <circle cx="348" cy="34" r="3.5" fill="#B96F58" fillOpacity="0.55" />
    <circle cx="222" cy="118" r="3" fill="#D0B17B" fillOpacity="0.7" />
  </svg>
);

export const ApothecaryMortarDivider: React.FC<{ className?: string }> = ({
  className = 'w-12 h-12',
}) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <circle cx="32" cy="32" r="28" fill="#EAE3D7" fillOpacity="0.7" />
    <path d="M39 14 L46 21 L35 32 L29 26 Z" fill="#D0B17B" stroke="#315B4B" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M16 30 H48 C47 42, 40 49, 32 49 C24 49, 17 42, 16 30 Z" fill="#FFFCF6" stroke="#315B4B" strokeWidth="1.8" />
    <path d="M23 49 H41" stroke="#315B4B" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M24 27 C20 20, 24 15, 29 19 C28 24, 26 26, 24 27 Z" fill="#A7B5A0" stroke="#315B4B" strokeWidth="1.2" />
  </svg>
);

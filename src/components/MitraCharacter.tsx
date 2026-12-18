import React, { useId } from 'react';

export type MitraExpression = 'idle' | 'listening' | 'thinking' | 'responding' | 'success';

interface MitraCharacterProps {
  expression?: MitraExpression;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  reduceMotion?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 28,
  sm: 40,
  md: 52,
  lg: 78,
  xl: 124,
};

/**
 * Botanical firefly companion character for FairMeds ("Mitra").
 * Features layered translucent veined wings, segmented glowing amber lantern,
 * fuzzy botanical leaf collar, and expressive face + arm poses.
 */
export const MitraCharacter: React.FC<MitraCharacterProps> = ({
  expression = 'idle',
  size = 'md',
  reduceMotion = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const px = SIZE_MAP[size];

  const isIdle = expression === 'idle';
  const isListening = expression === 'listening';
  const isThinking = expression === 'thinking';
  const isResponding = expression === 'responding';
  const isSuccess = expression === 'success';

  const bodyTransform = isThinking
    ? 'rotate(-5 40 42)'
    : isListening
    ? 'rotate(4 40 42) translate(0, -1.5)'
    : isSuccess
    ? 'translate(0, -2.5)'
    : undefined;

  const leftWingAngle = isResponding
    ? -12
    : isSuccess
    ? -18
    : isThinking
    ? 4
    : isListening
    ? -6
    : 0;

  const rightWingAngle = -leftWingAngle;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`Mitra companion (${expression})`}
      className={`shrink-0 ${!reduceMotion && isIdle ? 'fm-float-slow' : ''} ${className}`}
    >
      <defs>
        <radialGradient id={`mitraAura-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFF0B8" stopOpacity="0.96" />
          <stop offset="48%" stopColor="#E4C178" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#D0B17B" stopOpacity="0" />
        </radialGradient>

        <radialGradient id={`mitraLantern-${uid}`} cx="45%" cy="42%" r="58%">
          <stop offset="0%" stopColor="#FFF8DA" />
          <stop offset="52%" stopColor="#F0CF82" />
          <stop offset="100%" stopColor="#C39447" />
        </radialGradient>

        <linearGradient id={`mitraHead-${uid}`} x1="40" y1="16" x2="40" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#467C65" />
          <stop offset="65%" stopColor="#2F5B48" />
          <stop offset="100%" stopColor="#214334" />
        </linearGradient>

        <linearGradient id={`mitraWing-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#DCE7D7" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#93AA91" stopOpacity="0.72" />
        </linearGradient>
      </defs>

      {/* Listening acoustic botanical ripples */}
      {isListening && (
        <g>
          <circle
            cx="40"
            cy="42"
            r="34"
            stroke="#D0B17B"
            strokeWidth="1.6"
            strokeDasharray="5 4"
            opacity="0.75"
            className={reduceMotion ? '' : 'fm-pulse-ring'}
          />
          <path
            d="M11 32 C7 38, 7 46, 11 52"
            stroke="#D0B17B"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.85"
          />
          <path
            d="M69 32 C73 38, 73 46, 69 52"
            stroke="#D0B17B"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.85"
          />
        </g>
      )}

      {/* Thinking floating golden pollen motes */}
      {isThinking && (
        <g className={reduceMotion ? '' : 'fm-soft-glow'}>
          <circle cx="15" cy="22" r="2.6" fill="#D0B17B" />
          <circle cx="65" cy="18" r="2.1" fill="#E9CE99" />
          <circle cx="67" cy="48" r="2.3" fill="#A7B5A0" />
          <circle cx="17" cy="54" r="1.8" fill="#D0B17B" />
        </g>
      )}

      {/* Success radiant sparkles + tiny sprout */}
      {isSuccess && (
        <g className={reduceMotion ? '' : 'fm-soft-glow'}>
          <path d="M16 18 L17.5 22 L21.5 23.5 L17.5 25 L16 29 L14.5 25 L10.5 23.5 L14.5 22 Z" fill="#E8C782" />
          <path d="M64 20 L65 23 L68 24 L65 25 L64 28 L63 25 L60 24 L63 23 Z" fill="#E8C782" />
          <path d="M55 13 C57 8, 63 8, 64 12 C60 15, 57 15, 55 13 Z" fill="#8FB08D" stroke="#244536" strokeWidth="1" />
        </g>
      )}

      {/* Soft apothecary lantern halo */}
      <circle
        cx="40"
        cy="56"
        r={isSuccess || isResponding ? 25 : 21}
        fill={`url(#mitraAura-${uid})`}
        className={!reduceMotion ? 'fm-soft-glow' : ''}
      />

      <g transform={bodyTransform}>
        {/* Botanical Wings (Upper + Lower Pair) */}
        <g
          transform={`rotate(${leftWingAngle} 33 38)`}
          className={!reduceMotion && (isResponding || isSuccess) ? 'fm-wing-flutter' : ''}
        >
          {/* Upper Left Wing */}
          <path
            d="M34 38 C20 22, 6 24, 9 36 C11 43, 25 45, 34 40 Z"
            fill={`url(#mitraWing-${uid})`}
            stroke="#2D5242"
            strokeWidth="1.3"
          />
          <path d="M31 38 C22 33, 15 33, 11 35" stroke="#2D5242" strokeWidth="0.9" strokeLinecap="round" opacity="0.55" />
          <path d="M27 36 C24 31, 20 29, 17 29" stroke="#2D5242" strokeWidth="0.8" strokeLinecap="round" opacity="0.45" />
          {/* Lower Left Wing */}
          <path
            d="M33 42 C21 43, 13 50, 17 56 C21 60, 30 53, 34 45 Z"
            fill={`url(#mitraWing-${uid})`}
            fillOpacity="0.82"
            stroke="#2D5242"
            strokeWidth="1.15"
          />
        </g>

        <g
          transform={`rotate(${rightWingAngle} 47 38)`}
          className={!reduceMotion && (isResponding || isSuccess) ? 'fm-wing-flutter' : ''}
        >
          {/* Upper Right Wing */}
          <path
            d="M46 38 C60 22, 74 24, 71 36 C69 43, 55 45, 46 40 Z"
            fill={`url(#mitraWing-${uid})`}
            stroke="#2D5242"
            strokeWidth="1.3"
          />
          <path d="M49 38 C58 33, 65 33, 69 35" stroke="#2D5242" strokeWidth="0.9" strokeLinecap="round" opacity="0.55" />
          <path d="M53 36 C56 31, 60 29, 63 29" stroke="#2D5242" strokeWidth="0.8" strokeLinecap="round" opacity="0.45" />
          {/* Lower Right Wing */}
          <path
            d="M47 42 C59 43, 67 50, 63 56 C59 60, 50 53, 46 45 Z"
            fill={`url(#mitraWing-${uid})`}
            fillOpacity="0.82"
            stroke="#2D5242"
            strokeWidth="1.15"
          />
        </g>

        {/* Segmented Glowing Firefly Abdomen Lantern */}
        <g>
          <path
            d="M29 48 C28 59, 33 69, 40 69 C47 69, 52 59, 51 48 Z"
            fill={`url(#mitraLantern-${uid})`}
            stroke="#7A5B22"
            strokeWidth="1.3"
          />
          {/* Subtle lantern segment arcs */}
          <path d="M31 55 Q40 58 49 55" stroke="#9B7532" strokeWidth="1" strokeOpacity="0.4" fill="none" />
          <path d="M33 62 Q40 64.5 47 62" stroke="#9B7532" strokeWidth="1" strokeOpacity="0.4" fill="none" />
          {/* Specular lantern highlight */}
          <ellipse cx="37" cy="56" rx="3.2" ry="5.5" fill="#FFFDF0" fillOpacity="0.65" />
        </g>

        {/* Botanical Antennae with Golden Pollen Tips */}
        <path
          d={isListening ? 'M33 21 C29 12, 23 11, 21 13' : 'M33 22 C30 14, 25 13, 22 16'}
          stroke="#244536"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx={isListening ? 21 : 22} cy={isListening ? 13 : 16} r="2.6" fill="#E4C178" stroke="#7A5B22" strokeWidth="0.9" />

        <path
          d={isListening ? 'M47 21 C51 12, 57 11, 59 13' : 'M47 22 C50 14, 55 13, 58 16'}
          stroke="#244536"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx={isListening ? 59 : 58} cy={isListening ? 13 : 16} r="2.6" fill="#E4C178" stroke="#7A5B22" strokeWidth="0.9" />

        {/* Torso + Leaf-Petal Botanical Collar */}
        <path
          d="M30 40 C30 48, 34 51, 40 51 C46 51, 50 48, 50 40 Z"
          fill="#26483B"
          stroke="#1B352A"
          strokeWidth="1.2"
        />
        <path
          d="M27 38 L34 45 L40 41 L46 45 L53 38 C49 42, 31 42, 27 38 Z"
          fill="#639076"
          stroke="#244536"
          strokeWidth="1"
          strokeLinejoin="round"
        />

        {/* Expressive Arm Poses */}
        {isIdle && (
          <>
            <path d="M29 42 C26 46, 30 50, 35 48" stroke="#244536" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M51 42 C54 46, 50 50, 45 48" stroke="#244536" strokeWidth="3.2" strokeLinecap="round" />
          </>
        )}
        {isListening && (
          <>
            <path d="M29 42 C23 44, 21 39, 24 36" stroke="#244536" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M51 42 C55 46, 51 50, 46 48" stroke="#244536" strokeWidth="3.2" strokeLinecap="round" />
          </>
        )}
        {isThinking && (
          <>
            <path d="M29 42 C25 46, 29 50, 34 48" stroke="#244536" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M51 42 C54 40, 49 34, 44 37" stroke="#244536" strokeWidth="3.2" strokeLinecap="round" />
          </>
        )}
        {(isResponding || isSuccess) && (
          <>
            <path
              d={isSuccess ? 'M29 41 C22 36, 18 30, 21 26' : 'M29 42 C23 41, 19 37, 22 34'}
              stroke="#244536"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d={isSuccess ? 'M51 41 C58 36, 62 30, 59 26' : 'M51 42 C57 41, 61 37, 58 34'}
              stroke="#244536"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Rounded Botanical Head */}
        <rect
          x="24"
          y="18"
          width="32"
          height="24"
          rx="12"
          fill={`url(#mitraHead-${uid})`}
          stroke="#1E3B2E"
          strokeWidth="1.4"
        />

        {/* Soft Warm Cheek Blush */}
        <ellipse cx="29" cy="34" rx="2.6" ry="1.4" fill="#D9957E" fillOpacity="0.45" />
        <ellipse cx="51" cy="34" rx="2.6" ry="1.4" fill="#D9957E" fillOpacity="0.45" />

        {/* Facial Expressions */}
        {isIdle && (
          <>
            <circle cx="33.5" cy="29.5" r="2.7" fill="#1B2A23" />
            <circle cx="46.5" cy="29.5" r="2.7" fill="#1B2A23" />
            <circle cx="34.4" cy="28.5" r="1" fill="#FFFCF6" />
            <circle cx="47.4" cy="28.5" r="1" fill="#FFFCF6" />
            <path d="M36.5 34.5 Q40 37.2 43.5 34.5" stroke="#FFFCF6" strokeWidth="1.6" strokeLinecap="round" />
          </>
        )}

        {isListening && (
          <>
            <circle cx="33.5" cy="29" r="3" fill="#1B2A23" />
            <circle cx="46.5" cy="29" r="3" fill="#1B2A23" />
            <circle cx="34.5" cy="28" r="1.2" fill="#FFFCF6" />
            <circle cx="47.5" cy="28" r="1.2" fill="#FFFCF6" />
            <circle cx="32.5" cy="30.2" r="0.55" fill="#F5DFB0" />
            <circle cx="45.5" cy="30.2" r="0.55" fill="#F5DFB0" />
            <ellipse cx="40" cy="35" rx="2" ry="1.5" fill="#F5DFB0" />
          </>
        )}

        {isThinking && (
          <>
            <circle cx="33.5" cy="29" r="2.6" fill="#1B2A23" />
            <circle cx="46.5" cy="29" r="2.6" fill="#1B2A23" />
            <circle cx="34.6" cy="28" r="1" fill="#FFFCF6" />
            <circle cx="47.6" cy="28" r="1" fill="#FFFCF6" />
            <path d="M31 24.5 Q33.5 23 36 24.5" stroke="#A7B5A0" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M37 35 Q40 34.5 43 35.5" stroke="#F5DFB0" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}

        {isResponding && (
          <>
            <circle cx="33.5" cy="29" r="2.9" fill="#1B2A23" />
            <circle cx="46.5" cy="29" r="2.9" fill="#1B2A23" />
            <circle cx="34.5" cy="28" r="1.15" fill="#FFFCF6" />
            <circle cx="47.5" cy="28" r="1.15" fill="#FFFCF6" />
            <path
              d="M35.5 33.5 Q40 38.5 44.5 33.5 Z"
              fill="#FFFCF6"
              stroke="#FFFCF6"
              strokeWidth="0.8"
              strokeLinejoin="round"
            />
          </>
        )}

        {isSuccess && (
          <>
            {/* Radiant joyful eyes & bright smile */}
            <path d="M30.5 29.5 Q33.5 25.5 36.5 29.5" stroke="#FFF2C6" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M43.5 29.5 Q46.5 25.5 49.5 29.5" stroke="#FFF2C6" strokeWidth="2.1" strokeLinecap="round" />
            <path
              d="M35.2 33.5 Q40 39 44.8 33.5 Z"
              fill="#FFF2C6"
              stroke="#FFF2C6"
              strokeWidth="0.8"
              strokeLinejoin="round"
            />
          </>
        )}
      </g>
    </svg>
  );
};

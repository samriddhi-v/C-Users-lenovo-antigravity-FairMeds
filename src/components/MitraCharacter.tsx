import React, { useId } from 'react';

export type MitraExpression =
  | 'idle'
  | 'attentive'
  | 'listening'
  | 'thinking'
  | 'responding'
  | 'success';

interface MitraCharacterProps {
  expression?: MitraExpression;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  reduceMotion?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 28,
  sm: 42,
  md: 56,
  lg: 84,
  xl: 138,
};

/**
 * Mitra — FairMeds' signature firefly brand mascot.
 * Uses its OWN warm, stand-out palette intentionally distinct from the app's
 * cool blue-green petrol theme:
 *   • Head: soft warm cream-peach porcelain with rich plum-cocoa ink
 *   • Wings: delicate iridescent lavender-pearl glass with violet veins
 *   • Scarf collar: cheerful berry-coral accent with golden clasp
 *   • Lantern abdomen: radiant butter-ivory blooming into marigold & apricot gold
 *
 * Ensures instant figure-ground pop and recognizable silhouette across both
 * Light and Dark workspaces at every size (28–138px).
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
  const isAttentive = expression === 'attentive';
  const isListening = expression === 'listening';
  const isThinking = expression === 'thinking';
  const isResponding = expression === 'responding';
  const isSuccess = expression === 'success';

  const bodyTransform = isThinking
    ? 'rotate(-4.5 48 52)'
    : isListening
    ? 'rotate(3.5 48 52) translate(0 -1.5)'
    : isAttentive
    ? 'translate(0 -1.2)'
    : isSuccess
    ? 'translate(0 -2.4)'
    : undefined;

  const baseWingLift = isSuccess
    ? 11
    : isResponding
    ? 6
    : isAttentive
    ? 4.5
    : isListening
    ? 3
    : isThinking
    ? -3
    : 0;

  const floatClass = !reduceMotion && (isIdle || isAttentive) ? 'fm-float-slow' : '';
  const leftWingAnim = reduceMotion
    ? ''
    : isResponding || isSuccess
    ? 'fm-wing-left-flutter'
    : 'fm-wing-left-breathe';
  const rightWingAnim = reduceMotion
    ? ''
    : isResponding || isSuccess
    ? 'fm-wing-right-flutter'
    : 'fm-wing-right-breathe';
  const lanternAnim = reduceMotion ? '' : 'fm-lantern-pulse';

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 96 96"
      fill="none"
      shapeRendering="geometricPrecision"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`Mitra firefly (${expression})`}
      className={`shrink-0 ${floatClass} ${className}`}
    >
      <defs>
        {/* Warm golden-peach ambient firefly aura */}
        <radialGradient id={`mAura-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFF2B0" stopOpacity={isAttentive || isResponding || isSuccess ? 0.96 : 0.84} />
          <stop offset="46%" stopColor="#FFC95C" stopOpacity={isAttentive || isResponding || isSuccess ? 0.56 : 0.42} />
          <stop offset="78%" stopColor="#F5A7B8" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#E9C2FF" stopOpacity="0" />
        </radialGradient>

        {/* Radiant honey-marigold-apricot lantern abdomen */}
        <radialGradient id={`mLantern-${uid}`} cx="44%" cy="36%" r="66%">
          <stop offset="0%" stopColor="#FFFDF2" />
          <stop offset="34%" stopColor="#FFE17D" />
          <stop offset="72%" stopColor="#F7A73B" />
          <stop offset="100%" stopColor="#D97324" />
        </radialGradient>

        {/* Soft warm cream-peach porcelain head */}
        <radialGradient id={`mHead-${uid}`} cx="42%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="50%" stopColor="#FFF1D8" />
          <stop offset="86%" stopColor="#FAD5A2" />
          <stop offset="100%" stopColor="#F2BC7D" />
        </radialGradient>

        {/* Opalescent lilac-pearl translucent wings */}
        <linearGradient id={`mWingTop-${uid}`} x1="15%" y1="10%" x2="90%" y2="90%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.97" />
          <stop offset="48%" stopColor="#EFE9FF" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#CEBEF5" stopOpacity="0.82" />
        </linearGradient>

        <linearGradient id={`mWingLow-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F8F5FF" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#D6C7F7" stopOpacity="0.78" />
        </linearGradient>

        {/* Cheerful berry-coral firefly collar scarf */}
        <linearGradient id={`mCollar-${uid}`} x1="30" y1="45" x2="66" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EB6E7A" />
          <stop offset="54%" stopColor="#D24C5D" />
          <stop offset="100%" stopColor="#A63245" />
        </linearGradient>

        {/* Glowing warm marigold antennae droplet */}
        <radialGradient id={`mTip-${uid}`} cx="36%" cy="32%" r="66%">
          <stop offset="0%" stopColor="#FFFDF2" />
          <stop offset="52%" stopColor="#FFD966" />
          <stop offset="100%" stopColor="#E68A28" />
        </radialGradient>
      </defs>

      {/* Listening calm lavender acoustic ripples */}
      {isListening && (
        <g>
          <circle
            cx="48"
            cy="46"
            r="39"
            stroke="#8163D8"
            strokeWidth="2"
            strokeDasharray="6 5"
            opacity="0.8"
            className={reduceMotion ? '' : 'fm-pulse-ring'}
          />
          <path
            d="M11 35 C7 41, 7 50, 11 56"
            stroke="#8163D8"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.9"
          />
          <path
            d="M85 35 C89 41, 89 50, 85 56"
            stroke="#8163D8"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.9"
          />
        </g>
      )}

      {/* Restrained quiet thinking motes (3 tiny warm/lilac dots) */}
      {isThinking && (
        <g>
          <circle
            cx="19"
            cy="24"
            r="2.8"
            fill="#FFD45E"
            stroke="#945B18"
            strokeWidth="0.7"
            className={reduceMotion ? '' : 'fm-mote-drift'}
          />
          <circle
            cx="77"
            cy="21"
            r="2.5"
            fill="#A68BEB"
            stroke="#59408E"
            strokeWidth="0.6"
            className={reduceMotion ? '' : 'fm-mote-drift'}
            style={reduceMotion ? undefined : { animationDelay: '0.6s' }}
          />
          <circle
            cx="79"
            cy="52"
            r="2.2"
            fill="#F48A95"
            className={reduceMotion ? '' : 'fm-mote-drift'}
            style={reduceMotion ? undefined : { animationDelay: '1.2s' }}
          />
        </g>
      )}

      {/* Subtle sparkle accents on success */}
      {isSuccess && (
        <g className={reduceMotion ? '' : 'fm-soft-glow'}>
          <path
            d="M18 19 L19.8 23.4 L24.2 25.2 L19.8 27 L18 31.4 L16.2 27 L11.8 25.2 L16.2 23.4 Z"
            fill="#FFD866"
            stroke="#945B18"
            strokeWidth="0.75"
            strokeLinejoin="round"
          />
          <path
            d="M78 21 L79.2 24 L82.2 25.2 L79.2 26.4 L78 29.4 L76.8 26.4 L73.8 25.2 L76.8 24 Z"
            fill="#EA7A89"
          />
        </g>
      )}

      {/* Warm golden-peach ambient lantern glow */}
      <circle
        cx="48"
        cy="67"
        r={isSuccess || isResponding ? 27 : isAttentive ? 25 : 23}
        fill={`url(#mAura-${uid})`}
        className={lanternAnim}
      />

      <g transform={bodyTransform}>
        {/* ── Left Iridescent Lavender-Pearl Wings ── */}
        <g transform={`rotate(${-baseWingLift} 44 46)`}>
          <g className={leftWingAnim}>
            <path
              d="M44 45 C28 24, 6 24, 7 38 C8 50, 29 53, 44 48 Z"
              fill={`url(#mWingTop-${uid})`}
              stroke="#5A418C"
              strokeWidth="1.55"
              strokeLinejoin="round"
            />
            <path
              d="M36 39 C26 31, 14 31, 12 37"
              stroke="#FFFFFF"
              strokeWidth="1.7"
              strokeLinecap="round"
              opacity="0.8"
            />
            <path d="M40 45 C29 39, 19 39, 11 41" stroke="#785CAE" strokeWidth="1.05" strokeLinecap="round" opacity="0.6" />
            <path d="M35 42 C30 36, 24 33, 19 33" stroke="#785CAE" strokeWidth="0.95" strokeLinecap="round" opacity="0.48" />
            <path
              d="M43 50 C27 50, 16 58, 21 66 C26 72, 38 64, 44 53 Z"
              fill={`url(#mWingLow-${uid})`}
              stroke="#624994"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
          </g>
        </g>

        {/* ── Right Iridescent Lavender-Pearl Wings ── */}
        <g transform={`rotate(${baseWingLift} 52 46)`}>
          <g className={rightWingAnim}>
            <path
              d="M52 45 C68 24, 90 24, 89 38 C88 50, 67 53, 52 48 Z"
              fill={`url(#mWingTop-${uid})`}
              stroke="#5A418C"
              strokeWidth="1.55"
              strokeLinejoin="round"
            />
            <path
              d="M60 39 C70 31, 82 31, 84 37"
              stroke="#FFFFFF"
              strokeWidth="1.7"
              strokeLinecap="round"
              opacity="0.8"
            />
            <path d="M56 45 C67 39, 77 39, 85 41" stroke="#785CAE" strokeWidth="1.05" strokeLinecap="round" opacity="0.6" />
            <path d="M61 42 C66 36, 72 33, 77 33" stroke="#785CAE" strokeWidth="0.95" strokeLinecap="round" opacity="0.48" />
            <path
              d="M53 50 C69 50, 80 58, 75 66 C70 72, 58 64, 52 53 Z"
              fill={`url(#mWingLow-${uid})`}
              stroke="#624994"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
          </g>
        </g>

        {/* ── Signature Glowing Honey-Marigold Firefly Lantern Abdomen ── */}
        <g>
          <path
            d="M34.5 52.5 C31.5 64, 35.5 79.5, 48 83 C60.5 79.5, 64.5 64, 61.5 52.5 C57 55.5, 39 55.5, 34.5 52.5 Z"
            fill={`url(#mLantern-${uid})`}
            stroke="#7C3E14"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
          <path d="M35.5 63.5 Q48 67.5 60.5 63.5" stroke="#A65518" strokeWidth="1.15" strokeOpacity="0.42" fill="none" />
          <path d="M39.2 73 Q48 76.2 56.8 73" stroke="#A65518" strokeWidth="1.15" strokeOpacity="0.42" fill="none" />
          <ellipse cx="48" cy="66.5" rx="7.6" ry="8.8" fill="#FFFDF2" fillOpacity="0.52" />
          <ellipse cx="42.2" cy="62.5" rx="2.9" ry="5.8" transform="rotate(-14 42.2 62.5)" fill="#FFFFFF" fillOpacity="0.86" />
        </g>

        {/* ── Swept Graceful Antennae with Glowing Golden Droplets ── */}
        <path
          d={
            isListening
              ? 'M39 20 C35 10, 27 8.5, 24 11'
              : isAttentive
              ? 'M39 20.5 C35 11.5, 28 10, 25.5 13'
              : 'M39 21 C35.5 13, 29 11.5, 26.5 15'
          }
          stroke="#4A2733"
          strokeWidth="2.15"
          strokeLinecap="round"
        />
        <circle
          cx={isListening ? 24 : isAttentive ? 25.5 : 26.5}
          cy={isListening ? 11 : isAttentive ? 13 : 15}
          r="3.35"
          fill={`url(#mTip-${uid})`}
          stroke="#7C3E14"
          strokeWidth="1.1"
        />

        <path
          d={
            isListening
              ? 'M57 20 C61 10, 69 8.5, 72 11'
              : isAttentive
              ? 'M57 20.5 C61 11.5, 68 10, 70.5 13'
              : 'M57 21 C60.5 13, 67 11.5, 69.5 15'
          }
          stroke="#4A2733"
          strokeWidth="2.15"
          strokeLinecap="round"
        />
        <circle
          cx={isListening ? 72 : isAttentive ? 70.5 : 69.5}
          cy={isListening ? 11 : isAttentive ? 13 : 15}
          r="3.35"
          fill={`url(#mTip-${uid})`}
          stroke="#7C3E14"
          strokeWidth="1.1"
        />

        {/* ── Cheerful Berry-Coral Firefly Scarf Collar ── */}
        <path
          d="M32 45.5 C35 51, 41.5 54, 48 54 C54.5 54, 61 51, 64 45.5 C59.5 48.5, 53 49.5, 48 49.5 C43 49.5, 36.5 48.5, 32 45.5 Z"
          fill={`url(#mCollar-${uid})`}
          stroke="#6A1E2E"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path
          d="M35.5 47.2 Q48 51.6 60.5 47.2"
          stroke="#FFD6DC"
          strokeWidth="1.15"
          strokeLinecap="round"
          opacity="0.78"
          fill="none"
        />
        <circle cx="48" cy="51.8" r="2.7" fill="#FFE88C" stroke="#8A4B14" strokeWidth="1.05" />

        {/* Subtle dainty tucked little feet */}
        <path d="M37 51.5 C35.5 54.5, 36 56.5, 38.2 56.8" stroke="#4A2733" strokeWidth="2.1" strokeLinecap="round" />
        <path d="M59 51.5 C60.5 54.5, 60 56.5, 57.8 56.8" stroke="#4A2733" strokeWidth="2.1" strokeLinecap="round" />

        {/* ── Sculpted Teardrop Warm Cream-Peach Head ── */}
        <path
          d="M48 16.5 C34.5 16.5, 26.5 24.5, 26.5 34.5 C26.5 44.5, 35.5 49.5, 48 49.5 C60.5 49.5, 69.5 44.5, 69.5 34.5 C69.5 24.5, 61.5 16.5, 48 16.5 Z"
          fill={`url(#mHead-${uid})`}
          stroke="#4E2B36"
          strokeWidth="1.8"
        />

        {/* Delicate forehead porcelain sheen */}
        <path
          d="M36 22.5 C41 19.6, 55 19.6, 60 22.5"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          opacity="0.92"
        />

        {/* Pretty soft rose-coral cheek blush */}
        <ellipse cx="33.5" cy="39.2" rx="4" ry="2.05" fill="#F28B82" fillOpacity="0.48" />
        <ellipse cx="62.5" cy="39.2" rx="4" ry="2.05" fill="#F28B82" fillOpacity="0.48" />

        {/* ── Expressive Velvety Plum-Espresso Eyes & Friendly Smile ── */}
        {isIdle && (
          <>
            <ellipse cx="39.5" cy="33.5" rx="3.5" ry="3.9" fill="#2D1620" />
            <ellipse cx="56.5" cy="33.5" rx="3.5" ry="3.9" fill="#2D1620" />
            <circle cx="38.3" cy="32" r="1.45" fill="#FFFFFF" />
            <circle cx="55.3" cy="32" r="1.45" fill="#FFFFFF" />
            <circle cx="40.9" cy="35" r="0.72" fill="#FFE6A3" />
            <circle cx="57.9" cy="35" r="0.72" fill="#FFE6A3" />
            <path d="M43.6 39.8 Q48 43.4 52.4 39.8" stroke="#3E1E2A" strokeWidth="2.1" strokeLinecap="round" />
          </>
        )}

        {isAttentive && (
          <>
            <ellipse cx="39.5" cy="33" rx="3.8" ry="4.25" fill="#2D1620" />
            <ellipse cx="56.5" cy="33" rx="3.8" ry="4.25" fill="#2D1620" />
            <circle cx="38.2" cy="31.3" r="1.6" fill="#FFFFFF" />
            <circle cx="55.2" cy="31.3" r="1.6" fill="#FFFFFF" />
            <circle cx="41" cy="34.8" r="0.82" fill="#FFE6A3" />
            <circle cx="58" cy="34.8" r="0.82" fill="#FFE6A3" />
            <path d="M43.2 39.8 Q48 43.8 52.8 39.8" stroke="#3E1E2A" strokeWidth="2.15" strokeLinecap="round" />
          </>
        )}

        {isListening && (
          <>
            <ellipse cx="39.5" cy="32.8" rx="3.85" ry="4.15" fill="#2D1620" />
            <ellipse cx="56.5" cy="32.8" rx="3.85" ry="4.15" fill="#2D1620" />
            <circle cx="38.2" cy="31.1" r="1.55" fill="#FFFFFF" />
            <circle cx="55.2" cy="31.1" r="1.55" fill="#FFFFFF" />
            <circle cx="40.9" cy="34.5" r="0.78" fill="#E3D2FF" />
            <circle cx="57.9" cy="34.5" r="0.78" fill="#E3D2FF" />
            <ellipse cx="48" cy="40.8" rx="2.45" ry="2" fill="#3E1E2A" />
          </>
        )}

        {isThinking && (
          <>
            <ellipse cx="40" cy="32.5" rx="3.4" ry="3.75" fill="#2D1620" />
            <ellipse cx="57" cy="32.5" rx="3.4" ry="3.75" fill="#2D1620" />
            <circle cx="39.1" cy="31.2" r="1.4" fill="#FFFFFF" />
            <circle cx="56.1" cy="31.2" r="1.4" fill="#FFFFFF" />
            <path d="M35.5 27 Q39.5 25 43.5 26.8" stroke="#6E4658" strokeWidth="1.65" strokeLinecap="round" />
            <path d="M44 40.4 Q48 39.5 52 40.8" stroke="#3E1E2A" strokeWidth="2.05" strokeLinecap="round" />
          </>
        )}

        {isResponding && (
          <>
            <ellipse cx="39.5" cy="33" rx="3.65" ry="4.05" fill="#2D1620" />
            <ellipse cx="56.5" cy="33" rx="3.65" ry="4.05" fill="#2D1620" />
            <circle cx="38.3" cy="31.4" r="1.5" fill="#FFFFFF" />
            <circle cx="55.3" cy="31.4" r="1.5" fill="#FFFFFF" />
            <circle cx="40.9" cy="34.6" r="0.78" fill="#FFE6A3" />
            <circle cx="57.9" cy="34.6" r="0.78" fill="#FFE6A3" />
            <path
              d="M42.4 39.2 Q48 45.4 53.6 39.2 Z"
              fill="#3E1E2A"
              stroke="#3E1E2A"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <path d="M45.2 42 Q48 43.6 50.8 42" stroke="#F49A9A" strokeWidth="1.4" strokeLinecap="round" opacity="0.9" />
          </>
        )}

        {isSuccess && (
          <>
            <path d="M35.2 34.2 Q39.5 28.8 43.8 34.2" stroke="#2D1620" strokeWidth="2.65" strokeLinecap="round" />
            <path d="M52.2 34.2 Q56.5 28.8 60.8 34.2" stroke="#2D1620" strokeWidth="2.65" strokeLinecap="round" />
            <path
              d="M42 39.4 Q48 45.8 54 39.4 Z"
              fill="#3E1E2A"
              stroke="#3E1E2A"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <path d="M45 42.3 Q48 44 51 42.3" stroke="#F49A9A" strokeWidth="1.45" strokeLinecap="round" opacity="0.95" />
          </>
        )}
      </g>
    </svg>
  );
};

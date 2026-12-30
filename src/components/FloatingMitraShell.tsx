import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Maximize2,
  Minimize2,
  Minus,
  X,
} from 'lucide-react';
import { MitraCharacter, type MitraExpression } from './MitraCharacter';

const DEFAULT_STORAGE_KEY = 'fairmeds_mitra_anchor_v1';
const DRAG_THRESHOLD_PX = 6;
const DESKTOP_BREAKPOINT = 640;

interface AnchorPreference {
  side: 'left' | 'right';
  /** Normalized vertical ratio within the safe movable range [0..1] (1 = bottom). */
  yRatio: number;
}

interface Point {
  x: number;
  y: number;
}

interface ViewportBox {
  width: number;
  height: number;
  offsetTop: number;
}

function readViewport(): ViewportBox {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 800, offsetTop: 0 };
  }
  const vv = window.visualViewport;
  return {
    width: vv ? Math.round(vv.width) : window.innerWidth,
    height: vv ? Math.round(vv.height) : window.innerHeight,
    offsetTop: vv ? Math.round(vv.offsetTop) : 0,
  };
}

function getSafeMargins(viewport: ViewportBox) {
  const isMobile = viewport.width < DESKTOP_BREAKPOINT;
  return {
    isMobile,
    edgeX: isMobile ? 12 : 20,
    windowMarginX: isMobile ? 8 : 20,
    topSafe: isMobile ? 64 : 76,
    bottomSafe: isMobile ? 16 : 20,
    avatarSize: isMobile ? 58 : 64,
  };
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function loadAnchor(storageKey: string): AnchorPreference {
  if (typeof window === 'undefined') return { side: 'right', yRatio: 1 };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { side: 'right', yRatio: 1 };
    const parsed = JSON.parse(raw) as Partial<AnchorPreference>;
    const side = parsed.side === 'left' || parsed.side === 'right' ? parsed.side : 'right';
    const yRatio =
      typeof parsed.yRatio === 'number' && Number.isFinite(parsed.yRatio)
        ? clamp(parsed.yRatio, 0, 1)
        : 1;
    return { side, yRatio };
  } catch {
    return { side: 'right', yRatio: 1 };
  }
}

function saveAnchor(storageKey: string, anchor: AnchorPreference) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(anchor));
  } catch {
    // Ignore storage errors (private mode / quota).
  }
}

function computeAvatarPoint(anchor: AnchorPreference, viewport: ViewportBox): Point {
  const m = getSafeMargins(viewport);
  const minX = m.edgeX;
  const maxX = Math.max(minX, viewport.width - m.avatarSize - m.edgeX);
  const minY = viewport.offsetTop + m.topSafe;
  const maxY = Math.max(
    minY,
    viewport.offsetTop + viewport.height - m.avatarSize - m.bottomSafe
  );
  return {
    x: anchor.side === 'left' ? minX : maxX,
    y: minY + (maxY - minY) * clamp(anchor.yRatio, 0, 1),
  };
}

function computeWindowSize(
  viewport: ViewportBox,
  expanded: boolean,
  mobileTall: boolean
): { w: number; h: number } {
  const m = getSafeMargins(viewport);
  if (m.isMobile) {
    const w = Math.max(280, viewport.width - m.windowMarginX * 2);
    const maxAvailH = Math.max(280, viewport.height - m.topSafe - m.bottomSafe);
    const desiredH = mobileTall
      ? maxAvailH
      : Math.min(540, Math.round(viewport.height * 0.72));
    return { w, h: clamp(desiredH, Math.min(280, maxAvailH), maxAvailH) };
  }
  const maxAvailW = Math.max(320, viewport.width - m.windowMarginX * 2);
  const targetW = expanded ? 560 : 412;
  const w = Math.min(targetW, maxAvailW);

  const maxAvailH = Math.max(320, viewport.height - m.topSafe - m.bottomSafe);
  const targetH = expanded ? 680 : 610;
  const h = Math.min(targetH, maxAvailH);
  return { w, h };
}

function clampWindowPoint(point: Point, w: number, h: number, viewport: ViewportBox): Point {
  const m = getSafeMargins(viewport);
  const minX = m.windowMarginX;
  const maxX = Math.max(minX, viewport.width - w - m.windowMarginX);
  const minY = viewport.offsetTop + m.topSafe;
  const maxY = Math.max(minY, viewport.offsetTop + viewport.height - h - m.bottomSafe);
  return {
    x: clamp(point.x, minX, maxX),
    y: clamp(point.y, minY, maxY),
  };
}

function computeAnchoredWindowPoint(
  anchor: AnchorPreference,
  w: number,
  h: number,
  viewport: ViewportBox
): Point {
  const m = getSafeMargins(viewport);
  if (m.isMobile) {
    return clampWindowPoint(
      {
        x: m.windowMarginX,
        y: viewport.offsetTop + viewport.height - h - m.bottomSafe,
      },
      w,
      h,
      viewport
    );
  }
  const avatarPt = computeAvatarPoint(anchor, viewport);
  const avatarCenterY = avatarPt.y + m.avatarSize / 2;
  const x = anchor.side === 'left' ? m.windowMarginX : viewport.width - w - m.windowMarginX;
  const y =
    avatarCenterY >= viewport.offsetTop + viewport.height / 2
      ? avatarPt.y + m.avatarSize - h
      : avatarPt.y;
  return clampWindowPoint({ x, y }, w, h, viewport);
}

export interface FloatingMitraShellProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  expanded?: boolean;
  onExpandedChange?: (next: boolean) => void;
  dialogId: string;
  ariaLabel: string;
  avatarLabel: string;
  avatarTooltip: string;
  expression: MitraExpression;
  reduceMotion?: boolean;
  badgeCount?: number;
  badgeAriaLabel?: string;
  storageKey?: string;
  headerContent: React.ReactNode;
  headerActions?: React.ReactNode;
  subHeader?: React.ReactNode;
  minimizeLabel?: string;
  closeLabel?: string;
  expandLabel?: string;
  compactLabel?: string;
  dragHintLabel?: string;
  children: React.ReactNode;
}

export const FloatingMitraShell: React.FC<FloatingMitraShellProps> = ({
  open,
  onOpenChange,
  expanded = false,
  onExpandedChange,
  dialogId,
  ariaLabel,
  avatarLabel,
  avatarTooltip,
  expression,
  reduceMotion = false,
  badgeCount = 0,
  badgeAriaLabel,
  storageKey = DEFAULT_STORAGE_KEY,
  headerContent,
  headerActions,
  subHeader,
  minimizeLabel = 'Minimize Mitra',
  closeLabel = 'Close Mitra',
  expandLabel = 'Expand assistant window',
  compactLabel = 'Compact assistant window',
  dragHintLabel = 'Drag to move Mitra',
  children,
}) => {
  const [viewport, setViewport] = useState<ViewportBox>(() => readViewport());
  const [anchor, setAnchor] = useState<AnchorPreference>(() => loadAnchor(storageKey));
  const [mobileTall, setMobileTall] = useState(false);

  // Live drag coordinates (null when resting at computed position)
  const [avatarDragPt, setAvatarDragPt] = useState<Point | null>(null);
  const [windowPos, setWindowPos] = useState<Point | null>(null);
  const [isAvatarDragging, setIsAvatarDragging] = useState(false);
  const [isWindowDragging, setIsWindowDragging] = useState(false);

  const avatarDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressAvatarClickRef = useRef(false);

  const windowDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  // Keep viewport accurate across resize, orientation change, and mobile visualViewport keyboard resize.
  useEffect(() => {
    const sync = () => {
      setViewport(readViewport());
    };
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', sync);
      vv.addEventListener('scroll', sync);
    }
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      if (vv) {
        vv.removeEventListener('resize', sync);
        vv.removeEventListener('scroll', sync);
      }
    };
  }, []);

  // Re-clamp custom open window position whenever viewport or expanded state changes.
  useLayoutEffect(() => {
    if (!open || !windowPos) return;
    const { w, h } = computeWindowSize(viewport, expanded, mobileTall);
    const clamped = clampWindowPoint(windowPos, w, h, viewport);
    if (clamped.x !== windowPos.x || clamped.y !== windowPos.y) {
      setWindowPos(clamped);
    }
  }, [viewport, expanded, mobileTall, open, windowPos]);

  // Close/minimize via Escape key while open.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const persistAnchorFromPoint = useCallback(
    (pt: Point, boxW: number, boxH: number) => {
      const m = getSafeMargins(viewport);
      const centerX = pt.x + boxW / 2;
      const side: 'left' | 'right' = centerX < viewport.width / 2 ? 'left' : 'right';
      const minY = viewport.offsetTop + m.topSafe;
      const maxY = Math.max(
        minY,
        viewport.offsetTop + viewport.height - boxH - m.bottomSafe
      );
      const yRatio = maxY > minY ? clamp((pt.y - minY) / (maxY - minY), 0, 1) : 1;
      const next: AnchorPreference = { side, yRatio };
      setAnchor(next);
      saveAnchor(storageKey, next);
      return next;
    },
    [viewport, storageKey]
  );

  // When opening, clear stale custom window offset so it re-anchors smartly to the current avatar corner.
  const openFromAvatar = useCallback(() => {
    setWindowPos(null);
    onOpenChange(true);
  }, [onOpenChange]);

  const collapseToAvatar = useCallback(() => {
    setIsWindowDragging(false);
    setWindowPos(null);
    onOpenChange(false);
  }, [onOpenChange]);

  // ── Collapsed Avatar Pointer Drag ──────────────────────────────────────────
  const m = getSafeMargins(viewport);
  const avatarRestPt = computeAvatarPoint(anchor, viewport);
  const avatarPt = avatarDragPt ?? avatarRestPt;

  const onAvatarPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic events.
    }
    avatarDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: avatarPt.x,
      originY: avatarPt.y,
      moved: false,
    };
    suppressAvatarClickRef.current = false;
  };

  const onAvatarPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = avatarDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
      setIsAvatarDragging(true);
    }
    if (!drag.moved) return;

    const minX = m.edgeX;
    const maxX = Math.max(minX, viewport.width - m.avatarSize - m.edgeX);
    const minY = viewport.offsetTop + m.topSafe;
    const maxY = Math.max(
      minY,
      viewport.offsetTop + viewport.height - m.avatarSize - m.bottomSafe
    );
    setAvatarDragPt({
      x: clamp(drag.originX + dx, minX, maxX),
      y: clamp(drag.originY + dy, minY, maxY),
    });
  };

  const finishAvatarPointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = avatarDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    avatarDragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture release errors.
    }

    if (drag.moved) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const minX = m.edgeX;
      const maxX = Math.max(minX, viewport.width - m.avatarSize - m.edgeX);
      const minY = viewport.offsetTop + m.topSafe;
      const maxY = Math.max(
        minY,
        viewport.offsetTop + viewport.height - m.avatarSize - m.bottomSafe
      );
      const finalPt: Point = {
        x: clamp(drag.originX + dx, minX, maxX),
        y: clamp(drag.originY + dy, minY, maxY),
      };
      suppressAvatarClickRef.current = true;
      persistAnchorFromPoint(finalPt, m.avatarSize, m.avatarSize);
    }
    setAvatarDragPt(null);
    setIsAvatarDragging(false);
  };

  const onAvatarClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (suppressAvatarClickRef.current) {
      suppressAvatarClickRef.current = false;
      e.preventDefault();
      return;
    }
    openFromAvatar();
  };

  // ── Open Window Header Pointer Drag ────────────────────────────────────────
  const { w: winW, h: winH } = computeWindowSize(viewport, expanded, mobileTall);
  const resolvedWindowPt =
    windowPos ?? computeAnchoredWindowPoint(anchor, winW, winH, viewport);

  const onHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, select, label, [data-no-drag]')) {
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors.
    }
    windowDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: resolvedWindowPt.x,
      originY: resolvedWindowPt.y,
      moved: false,
    };
  };

  const onHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = windowDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
      setIsWindowDragging(true);
    }
    if (!drag.moved) return;

    const nextPt = clampWindowPoint(
      {
        x: m.isMobile ? m.windowMarginX : drag.originX + dx,
        y: drag.originY + dy,
      },
      winW,
      winH,
      viewport
    );
    setWindowPos(nextPt);
  };

  const finishHeaderPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = windowDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    windowDragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture release errors.
    }
    if (drag.moved) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const finalPt = clampWindowPoint(
        {
          x: m.isMobile ? m.windowMarginX : drag.originX + dx,
          y: drag.originY + dy,
        },
        winW,
        winH,
        viewport
      );
      setWindowPos(finalPt);
      persistAnchorFromPoint(finalPt, winW, winH);
    }
    setIsWindowDragging(false);
  };

  const hasBadge = badgeCount > 0;
  const badgeText = badgeCount > 99 ? '99+' : String(badgeCount);

  return (
    <>
      {/* Collapsed Floating Draggable Avatar */}
      {!open && (
        <button
          type="button"
          data-fm-help-fab="true"
          data-fm-dragging={isAvatarDragging ? 'true' : undefined}
          onPointerDown={onAvatarPointerDown}
          onPointerMove={onAvatarPointerMove}
          onPointerUp={finishAvatarPointer}
          onPointerCancel={finishAvatarPointer}
          onClick={onAvatarClick}
          aria-expanded={open}
          aria-controls={dialogId}
          aria-label={
            hasBadge && badgeAriaLabel
              ? `${avatarLabel} — ${badgeAriaLabel}`
              : hasBadge
              ? `${avatarLabel} (${badgeText} items need attention)`
              : avatarLabel
          }
          title={avatarTooltip}
          style={{
            left: `${avatarPt.x}px`,
            top: `${avatarPt.y}px`,
            width: `${m.avatarSize}px`,
            height: `${m.avatarSize}px`,
            background: 'linear-gradient(135deg, #351E3E 0%, #5B2E58 55%, #7D3B5E 100%)',
            boxShadow: isAvatarDragging
              ? '0 18px 38px -10px rgba(45, 22, 48, 0.58)'
              : '0 10px 26px -8px rgba(45, 22, 48, 0.42), 0 0 0 1px rgba(248, 206, 118, 0.45)',
            transition:
              isAvatarDragging || reduceMotion
                ? 'none'
                : 'left 260ms cubic-bezier(0.22, 1, 0.36, 1), top 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms ease',
          }}
          className={`fixed z-40 rounded-full flex items-center justify-center border-2 border-[#F7D179] ring-1 ring-[#351E3E]/20 dark:ring-[#FFF3D6]/20 touch-none select-none cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E7A93E] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fm-bg)] ${
            isAvatarDragging ? 'scale-[1.06]' : 'hover:scale-[1.05]'
          } ${reduceMotion ? '' : 'fm-modal-in'}`}
        >
          {/* Warm cream-to-blossom-lavender inner medallion for unmistakable pop */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-[3.5px] rounded-full bg-gradient-to-br from-[#FFFDF9] via-[#F7EEFF] to-[#FFEFD4] shadow-[inset_0_1px_2px_rgba(255,255,255,0.92),inset_0_-1.5px_3px_rgba(74,39,61,0.12)] ring-1 ring-[#4E2B36]/15"
          />
          <span aria-hidden="true" className="fm-help-sparkle" />

          <span className="relative flex items-center justify-center">
            <MitraCharacter
              expression={expression}
              size={m.isMobile ? 'sm' : 'md'}
              reduceMotion={reduceMotion}
              className={m.isMobile ? 'w-[46px] h-[46px]' : 'w-[50px] h-[50px]'}
            />
          </span>

          {hasBadge && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[#9E2A2B] text-white border-2 border-[var(--fm-surface)] text-[10px] font-bold leading-none flex items-center justify-center tabular-nums shadow-sm"
            >
              {badgeText}
            </span>
          )}
        </button>
      )}

      {/* Expandable Floating Assistant Window */}
      {open && (
        <aside
          id={dialogId}
          role="dialog"
          data-fm-help-panel="true"
          data-fm-reduce-motion={reduceMotion ? 'true' : undefined}
          aria-modal="false"
          aria-label={ariaLabel}
          style={{
            left: `${resolvedWindowPt.x}px`,
            top: `${resolvedWindowPt.y}px`,
            width: `${winW}px`,
            height: `${winH}px`,
            boxShadow: 'var(--fm-shadow-modal)',
            transition:
              isWindowDragging || reduceMotion
                ? 'none'
                : 'width 200ms cubic-bezier(0.22, 1, 0.36, 1), height 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-[var(--fm-border-strong)] ring-1 ring-black/10 dark:ring-white/10 bg-[var(--fm-surface-elevated)] text-[var(--fm-text)]"
        >
          {/* Draggable Petrol & Blue-Green Header */}
          <div
            onPointerDown={onHeaderPointerDown}
            onPointerMove={onHeaderPointerMove}
            onPointerUp={finishHeaderPointer}
            onPointerCancel={finishHeaderPointer}
            style={{ background: 'var(--fm-gradient-mitra)' }}
            className="relative px-3 py-2.5 sm:px-3.5 sm:py-3 border-b border-white/10 shrink-0 select-none touch-none cursor-grab active:cursor-grabbing flex items-center justify-between gap-2 overflow-hidden"
          >
            {/* Subtle cyan radial accent */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full opacity-20"
              style={{
                background: 'radial-gradient(circle, #78cbd6 0%, transparent 70%)',
              }}
            />

            <div className="relative flex items-center gap-2 min-w-0 flex-1">
              <span
                title={dragHintLabel}
                aria-hidden="true"
                className="text-[#B8D7DC]/80 shrink-0 -ml-1 flex items-center"
              >
                <GripVertical className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">{headerContent}</div>
            </div>

            <div className="relative flex items-center gap-0.5 shrink-0" data-no-drag>
              {headerActions}

              {m.isMobile ? (
                <button
                  type="button"
                  onClick={() => setMobileTall((t) => !t)}
                  aria-label={mobileTall ? compactLabel : expandLabel}
                  title={mobileTall ? compactLabel : expandLabel}
                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-[#E0EFF1] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
                >
                  {mobileTall ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>
              ) : (
                onExpandedChange && (
                  <button
                    type="button"
                    onClick={() => onExpandedChange(!expanded)}
                    aria-label={expanded ? compactLabel : expandLabel}
                    title={expanded ? compactLabel : expandLabel}
                    className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-[#E0EFF1] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
                  >
                    {expanded ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>
                )
              )}

              <button
                type="button"
                onClick={collapseToAvatar}
                aria-label={minimizeLabel}
                title={minimizeLabel}
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-[#E0EFF1] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={collapseToAvatar}
                aria-label={closeLabel}
                title={closeLabel}
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-[#E0EFF1] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {subHeader}

          {/* Main scrollable body + suggestions + composer */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {children}
          </div>
        </aside>
      )}
    </>
  );
};

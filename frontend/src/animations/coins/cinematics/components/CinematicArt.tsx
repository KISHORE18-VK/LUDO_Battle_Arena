/* Small hand-drawn SVG sigils and role props for the cinematic overlays.
 * Everything is original, currentColor-driven and pure geometry so it scales
 * crisply from tiny mobile boards to desktop without any image assets. */

import type { HouseSigilId, RolePropId } from "../houseCinematicIdentity";

export interface HouseSigilProps {
  readonly sigil: HouseSigilId;
  readonly className?: string;
}

export function HouseSigil({ sigil, className }: HouseSigilProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-sigil={sigil}
    >
      {sigil === "valkyrie-wings" && (
        <>
          <path d="M30 33C22 18 12 12 4 13c5 4 8 9 10 15-4-2-8-2-11 0 6 1 10 5 13 11 4-3 9-4 14-3" fill="currentColor" fillOpacity="0.22" />
          <path d="M34 33c8-15 18-21 26-20-5 4-8 9-10 15 4-2 8-2 11 0-6 1-10 5-13 11-4-3-9-4-14-3" fill="currentColor" fillOpacity="0.22" />
          <circle cx="32" cy="27" r="6" fill="var(--cine-bg, #180a10)" />
          <path d="M32 19l3 6-3 3-3-3z" fill="currentColor" />
          <path d="M22 45l10-8 10 8M32 37v15M26 52h12" />
          <circle cx="32" cy="27" r="2" fill="currentColor" stroke="none" />
        </>
      )}
      {sigil === "drakonis-dragon" && (
        <>
          <path d="M8 28c10-12 25-17 42-14-7 3-11 7-13 12 5-1 9 0 13 3-7 0-12 3-16 8-7-4-15-4-22-2" fill="currentColor" fillOpacity="0.2" />
          <path d="M26 34c-2 8 2 14 11 17l-4-8 8 4-3-8 7 2c-4-5-9-8-15-9" fill="currentColor" fillOpacity="0.28" />
          <path d="M45 15l-3 7 4 2-5 6" />
          <path d="M18 42c-4 2-7 6-8 11M47 36c3 3 5 7 5 12" />
          <circle cx="34" cy="25" r="1.8" fill="currentColor" stroke="none" />
        </>
      )}
      {sigil === "northwolf-wolf" && (
        <>
          <path d="M14 14l10 10 8-5 8 5 10-10-2 18c0 10-7 18-16 20-9-2-16-10-16-20z" fill="currentColor" fillOpacity="0.2" />
          <path d="M20 30l7 3M44 30l-7 3M32 34v6l-4 3h8l-4-3" />
          <path d="M25 44c4 3 10 3 14 0" />
          <circle cx="25" cy="31" r="1.8" fill="currentColor" stroke="none" />
          <circle cx="39" cy="31" r="1.8" fill="currentColor" stroke="none" />
          <path d="M11 52l8-4M53 52l-8-4M32 17v8" />
        </>
      )}
      {sigil === "eldergrove-tree" && (
        <>
          <circle cx="32" cy="22" r="13" fill="currentColor" fillOpacity="0.18" />
          <circle cx="20" cy="27" r="8" fill="currentColor" fillOpacity="0.14" />
          <circle cx="44" cy="27" r="8" fill="currentColor" fillOpacity="0.14" />
          <path d="M32 52V30M32 38l-8-6M32 42l9-7" />
          <path d="M22 52c3-4 6-5 10-4 4-1 7 0 10 4" />
          <path d="M17 56c4 4 10 4 15 0 5 4 11 4 15 0" />
          <path d="M26 18c0-5 3-9 6-11 3 2 6 6 6 11" />
          <circle cx="24" cy="34" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="42" cy="36" r="1.5" fill="currentColor" stroke="none" />
        </>
      )}
      {sigil === "arcanum-star" && (
        <>
          <ellipse cx="32" cy="32" rx="26" ry="10" transform="rotate(-24 32 32)" />
          <ellipse cx="32" cy="32" rx="26" ry="10" transform="rotate(36 32 32)" />
          <path d="M32 5l5.5 17.5L55 28l-14 9 3 20-12-12-12 12 3-20-14-9 17.5-5.5z" fill="currentColor" fillOpacity="0.2" />
          <circle cx="32" cy="32" r="4" fill="currentColor" stroke="none" />
          <circle cx="52" cy="16" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="11" cy="46" r="1.4" fill="currentColor" stroke="none" />
        </>
      )}
      {sigil === "ironclad-anvil" && (
        <>
          <path d="M10 22h40l-4 8H34c0 6 4 10 10 12H20c6-2 10-6 10-12H14z" fill="currentColor" fillOpacity="0.2" />
          <path d="M20 46h24l-3 8H23z" fill="currentColor" fillOpacity="0.26" />
          <circle cx="32" cy="27" r="5" />
          <path d="M32 24v6M29 27h6" />
          <path d="M6 40c4-5 8-5 12 0M46 40c4-5 8-5 12 0" />
          <path d="M4 56c5-6 11-6 16 0 5-6 11-6 16 0 5-6 11-6 16 0" />
        </>
      )}
    </svg>
  );
}

export interface RolePropProps {
  readonly prop: RolePropId;
  readonly className?: string;
}

export function RoleProp({ prop, className }: RolePropProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-prop={prop}
    >
      {prop === "sword" && (
        <>
          <path d="M50 8L26 32l6 6L56 14l2-8z" fill="currentColor" fillOpacity="0.26" />
          <path d="M14 50l12-12M18 38l8 8M11 53l5-5" />
          <path d="M44 20l-4-4" />
        </>
      )}
      {prop === "tome" && (
        <>
          <path d="M8 16c8-4 16-4 24 0v34c-8-4-16-4-24 0z" fill="currentColor" fillOpacity="0.18" />
          <path d="M56 16c-8-4-16-4-24 0v34c8-4 16-4 24 0z" fill="currentColor" fillOpacity="0.26" />
          <path d="M32 16v34M14 24c4-1 8-1 12 0M14 31c4-1 8-1 12 0M38 24c4-1 8-1 12 0M38 31c4-1 8-1 12 0" />
          <path d="M32 8l3 6-3 6-3-6z" fill="currentColor" fillOpacity="0.5" />
        </>
      )}
      {prop === "crown" && (
        <>
          <path d="M10 44L6 18l14 11L32 8l12 21 14-11-4 26z" fill="currentColor" fillOpacity="0.24" />
          <path d="M12 44h40l-2 10H14z" fill="currentColor" fillOpacity="0.34" />
          <circle cx="32" cy="34" r="3" fill="currentColor" stroke="none" />
          <circle cx="20" cy="36" r="2" fill="currentColor" stroke="none" />
          <circle cx="44" cy="36" r="2" fill="currentColor" stroke="none" />
          <path d="M32 8v-4" />
        </>
      )}
      {prop === "vial" && (
        <>
          <path d="M25 10h14M27 10v14L15 45c-2 5 1 10 7 10h20c6 0 9-5 7-10L37 24V10" fill="currentColor" fillOpacity="0.16" />
          <path d="M21 39c7 4 15 4 22 0l4 8c1 3-1 6-4 6H21c-3 0-5-3-4-6z" fill="currentColor" fillOpacity="0.32" />
          <circle cx="27" cy="43" r="2" fill="currentColor" stroke="none" />
          <circle cx="37" cy="47" r="1.5" fill="currentColor" stroke="none" />
          <path d="M22 8h20" />
        </>
      )}
    </svg>
  );
}

/* Small hand-drawn SVG sigils and role props for the cinematic overlays.
 * Everything is original, currentColor-driven and pure geometry so it scales
 * crisply from tiny mobile boards to desktop without any image assets. */

import type {
  HouseCinematicIdentity,
  HouseSigilId,
  RolePropId,
} from "../houseCinematicIdentity";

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

/* House realm silhouettes for the capture theatre backdrop. Each house gets
 * its own landmark skyline (mead hall, volcano, ice keep, world tree,
 * observatory, forge-bastion) drawn as low-contrast SVG so the house theme
 * stays legible behind the character coins at every board size. */

export interface HouseRealmProps {
  readonly house: HouseCinematicIdentity;
  readonly className?: string;
}

export function HouseRealm({ house, className }: HouseRealmProps) {
  const p = house.palette;
  return (
    <svg
      className={className}
      viewBox="0 0 260 160"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      focusable="false"
      data-realm={house.houseId}
    >
      {house.houseId === "VALKYRIE" && (
        <g>
          <circle cx="195" cy="38" r="28" fill={p.glow} fillOpacity="0.28" />
          <circle cx="195" cy="38" r="38" fill="none" stroke={p.accent} strokeWidth="1.5" strokeDasharray="3 7" opacity="0.55" />
          <path d="M0 150 L38 96 L58 118 L96 72 L128 122 L158 92 L196 130 L228 86 L260 134 L260 160 L0 160 Z" fill={p.primary} fillOpacity="0.28" />
          {/* winged mead hall */}
          <g fill={p.primary} fillOpacity="0.66">
            <path d="M92 150 V88 H164 V150 Z" />
            <path d="M84 92 L128 54 L172 92 Z" />
            <path d="M104 150 V108 H116 V150 Z M140 150 V108 H152 V150 Z" />
            <path d="M70 88 C52 72 34 72 20 80 C40 82 52 92 58 104 C44 100 32 104 24 112 C48 108 70 114 88 124 Z" />
            <path d="M186 88 C204 72 222 72 236 80 C216 82 204 92 198 104 C212 100 224 104 232 112 C208 108 186 114 168 124 Z" />
            {/* winged mead hall with a rune pennant (no cross finial) */}
            <path d="M128 54 V24" stroke={p.accent} strokeWidth="3" fill="none" />
            <path d="M129 25 C137 28 142 25 148 20 L148 34 C141 39 135 37 129 39 Z" fill={p.accent} />
            <path d="M136 31 L142 29" stroke={p.primary} strokeWidth="2" fill="none" />
          </g>
          {/* cloud banks */}
          <g fill={p.secondary} fillOpacity="0.22">
            <ellipse cx="42" cy="142" rx="50" ry="15" />
            <ellipse cx="220" cy="146" rx="54" ry="14" />
            <ellipse cx="130" cy="155" rx="72" ry="11" />
          </g>
        </g>
      )}

      {house.houseId === "DRAKONIS" && (
        <g>
          <circle cx="48" cy="42" r="26" fill={p.accent} fillOpacity="0.16" />
          {/* volcano */}
          <path d="M8 160 L74 66 L94 90 L118 52 L168 160 Z" fill={p.primary} fillOpacity="0.38" />
          <path d="M74 66 L88 92 L104 84 L118 52 L106 96 L92 110 L82 98 Z" fill={p.accent} fillOpacity="0.7" />
          <path d="M110 72 C112 92 122 100 120 124 C132 112 128 90 124 80 Z" fill={p.glow} fillOpacity="0.8" />
          <g fill="#6b7c99" fillOpacity="0.3">
            <circle cx="112" cy="44" r="14" />
            <circle cx="134" cy="30" r="20" />
            <circle cx="162" cy="36" r="12" />
            <circle cx="92" cy="32" r="9" />
          </g>
          {/* dragon wing arches */}
          <path d="M168 130 C190 84 226 66 260 58 L260 86 C232 88 206 102 188 132 Z" fill={p.primary} fillOpacity="0.3" />
          <path d="M184 160 L214 104 L226 122 L242 92 L260 138 L260 160 Z" fill={p.ink} fillOpacity="0.55" />
          <path d="M200 31 L216 48 L207 50 L224 74 L198 58 L206 53 Z" fill={p.accent} fillOpacity="0.8" />
        </g>
      )}

      {house.houseId === "NORTHWOLF" && (
        <g>
          <path d="M0 160 L46 88 L78 124 L122 62 L166 122 L204 80 L260 160 Z" fill={p.primary} fillOpacity="0.32" />
          <path d="M122 62 L106 88 L118 84 L126 96 L136 82 L146 86 Z" fill="#ffffff" fillOpacity="0.42" />
          <path d="M46 88 L34 110 L46 106 L52 118 L62 104 Z" fill="#ffffff" fillOpacity="0.36" />
          <path d="M204 80 L192 102 L204 98 L212 108 L222 94 Z" fill="#ffffff" fillOpacity="0.36" />
          {/* tundra pines + ice keep */}
          <g fill={p.primary} fillOpacity="0.72">
            <path d="M22 160 L38 118 L54 160 Z M14 160 L38 132 L62 160 Z" />
            <path d="M226 160 L242 114 L258 160 Z M216 160 L242 130 L260 154 Z" />
            <path d="M142 160 V110 L156 98 L170 110 V160 Z M134 112 L156 90 L178 112 Z" />
            <path d="M156 90 V74 M150 80 H162" stroke={p.glow} strokeWidth="2.6" fill="none" />
          </g>
          <g fill="none" stroke={p.glow} strokeWidth="3" opacity="0.4" strokeLinecap="round">
            <path d="M24 42 C52 18 78 46 106 30 C130 16 148 30 168 26" />
            <path d="M150 54 C176 36 204 44 232 30" />
          </g>
        </g>
      )}

      {house.houseId === "ELDERGROVE" && (
        <g>
          <circle cx="206" cy="46" r="30" fill={p.accent} fillOpacity="0.2" />
          {/* world tree */}
          <path d="M112 160 C118 128 116 108 104 92 L118 84 C126 98 128 108 132 126 C136 106 142 92 154 80 L164 90 C150 104 148 128 150 160 Z" fill="#6b4a25" fillOpacity="0.72" />
          <g fill={p.primary} fillOpacity="0.46">
            <circle cx="132" cy="56" r="46" />
            <circle cx="88" cy="74" r="32" />
            <circle cx="178" cy="72" r="35" />
            <circle cx="114" cy="38" r="28" />
            <circle cx="156" cy="36" r="26" />
          </g>
          <g fill={p.secondary} fillOpacity="0.5">
            <circle cx="104" cy="62" r="10" />
            <circle cx="144" cy="50" r="12" />
            <circle cx="176" cy="72" r="9" />
            <circle cx="78" cy="84" r="9" />
          </g>
          {/* hanging vines + mushrooms */}
          <g fill="none" stroke={p.secondary} strokeWidth="3" opacity="0.65" strokeLinecap="round">
            <path d="M74 94 Q70 118 82 132 M192 90 Q198 114 188 128 M126 98 Q122 112 130 122" />
          </g>
          <g fill={p.accent} fillOpacity="0.7">
            <path d="M28 160 C28 140 44 132 52 132 C60 132 76 140 76 160 Z" />
            <path d="M204 160 C204 142 218 134 226 134 C234 134 248 142 248 160 Z" />
          </g>
        </g>
      )}

      {house.houseId === "ARCANUM" && (
        <g>
          <circle cx="58" cy="46" r="24" fill={p.primary} fillOpacity="0.4" />
          <ellipse cx="58" cy="46" rx="40" ry="10" fill="none" stroke={p.accent} strokeWidth="2.5" opacity="0.6" transform="rotate(-18 58 46)" />
          <circle cx="212" cy="36" r="10" fill={p.secondary} fillOpacity="0.4" />
          {/* observatory towers + crystal spires */}
          <g fill={p.primary} fillOpacity="0.5">
            <path d="M74 160 V98 H116 V160 Z" />
            <path d="M64 100 A31 31 0 0 1 126 100 Z" />
            <path d="M148 160 V112 L164 78 L180 112 V160 Z" />
            <path d="M190 160 V124 H232 V160 Z M184 126 L211 102 L238 126 Z" />
            <path d="M126 160 L138 124 L150 160 Z" />
          </g>
          <g stroke={p.glow} strokeWidth="1.6" opacity="0.65" fill="none">
            <path d="M84 122 H106 M84 136 H106 M156 122 V150" />
            <path d="M150 158 L164 116 L178 158 Z" />
          </g>
          {/* constellation */}
          <g fill={p.accent}>
            <circle cx="30" cy="86" r="2.2" />
            <circle cx="20" cy="64" r="1.6" />
            <circle cx="42" cy="22" r="1.8" />
            <circle cx="214" cy="18" r="2" />
            <circle cx="240" cy="46" r="1.6" />
            <circle cx="238" cy="72" r="2" />
          </g>
          <path d="M30 86 L20 64 L42 22 M214 18 L238 46 L238 72" fill="none" stroke={p.accent} strokeWidth="1.2" opacity="0.5" />
        </g>
      )}

      {house.houseId === "IRONCLAD" && (
        <g>
          {/* forge-bastion + chimney */}
          <path d="M0 160 L0 128 L30 128 L30 88 H58 L58 58 H86 V160 Z" fill={p.primary} fillOpacity="0.4" />
          <path d="M86 160 V106 H142 V160 Z M78 108 L114 82 L150 108 Z" fill={p.primary} fillOpacity="0.56" />
          <path d="M168 160 V118 L204 104 L240 118 V160 Z" fill={p.primary} fillOpacity="0.38" />
          <g fill="#7f8794" fillOpacity="0.36">
            <circle cx="58" cy="42" r="11" />
            <circle cx="72" cy="28" r="15" />
            <circle cx="94" cy="22" r="11" />
            <circle cx="112" cy="16" r="7" />
          </g>
          {/* flame in the forge mouth */}
          <path d="M100 158 C94 140 102 132 104 118 C112 130 116 138 112 150 C118 144 120 136 120 130 C128 144 128 150 124 158 Z" fill={p.glow} fillOpacity="0.85" />
          {/* gear + waves */}
          <g fill="none" stroke={p.accent} strokeWidth="4" opacity="0.45">
            <circle cx="208" cy="64" r="18" strokeDasharray="7 5" />
            <circle cx="208" cy="64" r="7" />
            <path d="M0 148 C32 136 64 160 96 148 C128 136 160 160 192 148 C224 136 244 154 260 146 L260 160 L0 160 Z" fill={p.accent} fillOpacity="0.24" stroke="none" />
          </g>
        </g>
      )}
    </svg>
  );
}

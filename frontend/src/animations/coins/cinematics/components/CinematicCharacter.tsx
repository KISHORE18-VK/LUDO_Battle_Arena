/* Original chartobi house-character art for the capture theatre.
 *
 * Each of the 24 roster entries has a recognisable silhouette inside the
 * character coin: house skin/hair/armour, house headgear and the role's prop
 * motif. The art is pure SVG so the same asset scales from a 320px mobile board
 * to a desktop arena and can switch between the caster (`cast`) and jailed,
 * crying (`caged`) expressions without loading anything at runtime. */

import type { CharacterRole } from "../../characterRegistry";
import type { HouseId } from "@/types";
import type { HouseCinematicIdentity } from "../houseCinematicIdentity";

export type CinematicCharacterMood = "cast" | "caged";

export interface CinematicCharacterProps {
  readonly house: HouseCinematicIdentity;
  readonly role: CharacterRole;
  readonly mood: CinematicCharacterMood;
  readonly className?: string;
}

const SKIN: Readonly<Record<HouseId, string>> = {
  VALKYRIE: "#ffe0c4",
  DRAKONIS: "#5d93e2",
  NORTHWOLF: "#e8b98e",
  ELDERGROVE: "#d4e4a8",
  ARCANUM: "#eadcff",
  IRONCLAD: "#f1c29b",
};

const HAIR: Readonly<Record<HouseId, string>> = {
  VALKYRIE: "#f6c453",
  DRAKONIS: "#173a70",
  NORTHWOLF: "#6d4a2d",
  ELDERGROVE: "#8a4b2b",
  ARCANUM: "#d9ccff",
  IRONCLAD: "#e87424",
};

const INK = "#1b1026";
const FANG = "#fff3cf";
const IRON = "#8892a3";
const SILVER = "#dfe8f5";

function HairBack({ houseId, hair }: { houseId: HouseId; hair: string }) {
  if (houseId === "DRAKONIS" || houseId === "IRONCLAD") return null;
  if (houseId === "NORTHWOLF") {
    return (
      <path
        d="M47 68 C38 86 42 102 54 110 L61 100 L58 64 Z M113 68 C122 86 118 102 106 110 L99 100 L102 64 Z"
        fill={hair}
      />
    );
  }
  return (
    <path
      d="M47 64 C37 86 39 108 51 124 L62 112 L58 65 Z M113 64 C123 86 121 108 109 124 L98 112 L102 65 Z"
      fill={hair}
    />
  );
}

function Shoulders({
  house,
  role,
}: {
  house: HouseCinematicIdentity;
  role: CharacterRole;
}) {
  const p = house.palette;
  const id = house.houseId;
  const cloak =
    id === "DRAKONIS"
      ? p.ink
      : id === "ARCANUM"
        ? "#2a1850"
        : id === "ELDERGROVE"
          ? "#5c4728"
          : id === "NORTHWOLF"
            ? p.primary
            : id === "IRONCLAD"
              ? p.ink
              : "#8e1f2c";

  return (
    <g>
      {/* cloak + torso silhouette */}
      <path
        d="M16 162 C20 135 45 119 66 114 L94 114 C115 119 140 135 144 162 Z"
        fill={cloak}
      />
      <path
        d="M54 118 C46 128 42 144 42 162 L118 162 C118 144 114 128 106 118 L94 115 L66 115 Z"
        fill={p.primary}
      />
      {/* house-specific armour treatment */}
      {id === "VALKYRIE" && (
        <>
          <path d="M60 119 L80 140 L100 119 L94 116 L66 116 Z" fill={SILVER} />
          <path d="M80 128 L86 139 L80 151 L74 139 Z" fill={p.accent} />
          <path d="M62 122 L46 136 M98 122 L114 136" stroke={p.accent} strokeWidth="3" />
          <circle cx="80" cy="140" r="4" fill={p.glow} />
        </>
      )}
      {id === "DRAKONIS" && (
        <>
          <path d="M44 130 C55 124 64 127 67 136 C57 133 50 136 47 143 Z" fill={p.accent} />
          <path d="M116 130 C105 124 96 127 93 136 C103 133 110 136 113 143 Z" fill={p.accent} />
          {[52, 65, 95, 108].map((x) => (
            <path
              key={x}
              d={`M${x} 147 q6 8 12 0`}
              fill="none"
              stroke={p.secondary}
              strokeWidth="2.4"
            />
          ))}
          <path d="M74 126 L86 126 L84 158 L76 158 Z" fill={p.secondary} opacity="0.8" />
          <circle cx="80" cy="132" r="5" fill={p.accent} />
        </>
      )}
      {id === "NORTHWOLF" && (
        <>
          {[38, 52, 66, 80, 94, 108, 122].map((x, index) => (
            <circle
              key={x}
              cx={x}
              cy={124 + Math.abs(3 - index) * -1.5}
              r="10"
              fill={index % 2 === 0 ? "#cfd6df" : "#9ba7b6"}
            />
          ))}
          <path d="M80 136 L86 145 L80 155 L74 145 Z" fill={p.accent} />
          <path d="M55 150 Q80 157 105 150" fill="none" stroke={p.accent} strokeWidth="2.6" />
        </>
      )}
      {id === "ELDERGROVE" && (
        <>
          <path d="M42 132 C56 120 70 124 76 131 C63 130 55 137 52 146 Z" fill={p.secondary} />
          <path d="M118 132 C104 120 90 124 84 131 C97 130 105 137 108 146 Z" fill={p.secondary} />
          <path d="M42 132 C56 120 70 124 76 131" fill="none" stroke={p.accent} strokeWidth="2.4" />
          <path d="M118 132 C104 120 90 124 84 131" fill="none" stroke={p.accent} strokeWidth="2.4" />
          <path d="M80 127 L87 140 L80 158 L73 140 Z" fill="#8a6a36" />
          <path d="M80 132 L80 154" stroke={p.accent} strokeWidth="2" />
          <path d="M60 150 Q80 158 100 150" fill="none" stroke={p.secondary} strokeWidth="2.4" />
        </>
      )}
      {id === "ARCANUM" && (
        <>
          <path d="M55 119 L80 144 L105 119 L96 115 L64 115 Z" fill={p.primary} />
          <path d="M80 128 L85 138 L80 150 L75 138 Z" fill={p.accent} />
          <path
            d="M48 140 l2.2 4.4 4.8 .7 -3.5 3.4 .8 4.8 -4.3 -2.3 -4.3 2.3 .8 -4.8 -3.5 -3.4 4.8 -.7 Z"
            fill={p.secondary}
            stroke="none"
          />
          <path
            d="M112 140 l2.2 4.4 4.8 .7 -3.5 3.4 .8 4.8 -4.3 -2.3 -4.3 2.3 .8 -4.8 -3.5 -3.4 4.8 -.7 Z"
            fill={p.secondary}
            stroke="none"
          />
          <path d="M60 122 L68 146 M100 122 L92 146" stroke={p.accent} strokeWidth="2.4" />
        </>
      )}
      {id === "IRONCLAD" && (
        <>
          <path d="M28 142 C26 127 38 118 52 121 C56 130 52 143 43 150 Z" fill={IRON} />
          <path d="M132 142 C134 127 122 118 108 121 C104 130 108 143 117 150 Z" fill={IRON} />
          <path d="M36 134 L49 144 M124 134 L111 144" stroke={p.accent} strokeWidth="2.6" />
          <path d="M62 125 L80 148 L98 125 L92 120 L68 120 Z" fill="#b8662a" />
          <circle cx="80" cy="134" r="6" fill={p.glow} />
          <circle cx="80" cy="134" r="2.6" fill={FANG} stroke="none" />
          <circle cx="61" cy="147" r="2.2" fill={FANG} stroke="none" />
          <circle cx="99" cy="147" r="2.2" fill={FANG} stroke="none" />
        </>
      )}
      {/* role trim */}
      {role === "ruler" && (
        <path
          d="M58 117 Q80 129 102 117"
          fill="none"
          stroke={p.accent}
          strokeWidth="4"
        />
      )}
      {role === "healer" && (
        <path
          d="M87 118 L98 162"
          fill="none"
          stroke="#6b4324"
          strokeWidth="5"
          opacity="0.85"
        />
      )}
    </g>
  );
}

function Eyes({
  mood,
  house,
  role,
}: {
  mood: CinematicCharacterMood;
  house: HouseCinematicIdentity;
  role: CharacterRole;
}) {
  const p = house.palette;
  const id = house.houseId;
  const lash = INK;

  if (mood === "caged") {
    return (
      <g>
        {/* sad, squeezed-shut eyes */}
        <path d="M59 76 Q68 69 76 76" fill="none" stroke={lash} strokeWidth="3.2" />
        <path d="M84 76 Q92 69 101 76" fill="none" stroke={lash} strokeWidth="3.2" />
        <path d="M58 64 Q66 60 74 65" fill="none" stroke={lash} strokeWidth="2.6" />
        <path d="M102 64 Q94 60 86 65" fill="none" stroke={lash} strokeWidth="2.6" />
        {/* streaming tears */}
        <path
          d="M59 78 C55 84 56 91 59 94 C63 91 63 84 59 78 Z"
          fill="#a7efff"
          stroke="#4eaee0"
          strokeWidth="1.6"
        />
        <path
          d="M101 78 C97 84 98 91 101 94 C105 91 105 84 101 78 Z"
          fill="#a7efff"
          stroke="#4eaee0"
          strokeWidth="1.6"
        />
        <path d="M58 96 C56 101 57 105 59 108 C62 105 61 100 58 96 Z" fill="#7fe0ff" stroke="none" />
        <path d="M102 98 C100 103 101 107 103 110 C106 107 105 102 102 98 Z" fill="#7fe0ff" stroke="none" />
        {/* wailing mouth */}
        <ellipse cx="80" cy="94" rx="9" ry="10.5" fill="#38152c" stroke={lash} strokeWidth="2.6" />
        <ellipse cx="80" cy="99" rx="5.2" ry="3.8" fill="#ff8098" stroke="none" />
        <path d="M73 88 Q80 85 87 88" fill="none" stroke="#fff1e6" strokeWidth="2" />
      </g>
    );
  }

  const iris =
    id === "DRAKONIS"
      ? p.accent
      : id === "ARCANUM"
        ? p.glow
        : id === "ELDERGROVE"
          ? "#4c8a35"
          : id === "IRONCLAD"
            ? "#f0a12a"
            : p.primary;

  return (
    <g>
      {/* focused, determined brows */}
      <path d="M57 64 L75 69" fill="none" stroke={lash} strokeWidth="3.2" />
      <path d="M103 64 L85 69" fill="none" stroke={lash} strokeWidth="3.2" />
      {/* eyes */}
      <ellipse cx="68" cy="76" rx="8.2" ry="8.8" fill="#fff8ec" stroke={lash} strokeWidth="2.2" />
      <ellipse cx="92" cy="76" rx="8.2" ry="8.8" fill="#fff8ec" stroke={lash} strokeWidth="2.2" />
      {id === "DRAKONIS" ? (
        <>
          <ellipse cx="68" cy="76" rx="3" ry="6.2" fill={iris} stroke="none" />
          <ellipse cx="92" cy="76" rx="3" ry="6.2" fill={iris} stroke="none" />
          <ellipse cx="68" cy="76" rx="1.1" ry="5" fill={INK} stroke="none" />
          <ellipse cx="92" cy="76" rx="1.1" ry="5" fill={INK} stroke="none" />
        </>
      ) : (
        <>
          <circle cx="68" cy="76" r="4.8" fill={iris} stroke="none" />
          <circle cx="92" cy="76" r="4.8" fill={iris} stroke="none" />
          <circle cx="68" cy="76" r="2.4" fill={INK} stroke="none" />
          <circle cx="92" cy="76" r="2.4" fill={INK} stroke="none" />
          <circle cx="66.4" cy="74.2" r="1.5" fill="#ffffff" stroke="none" />
          <circle cx="90.4" cy="74.2" r="1.5" fill="#ffffff" stroke="none" />
        </>
      )}
      {role === "ruler" && (
        <>
          <path d="M60 66 L75 69" fill="none" stroke={p.glow} strokeWidth="1.6" opacity="0.9" />
          <path d="M100 66 L85 69" fill="none" stroke={p.glow} strokeWidth="1.6" opacity="0.9" />
        </>
      )}
      {/* nose + confident grin */}
      <path d="M80 82 q2.5 3 -1.5 4.6" fill="none" stroke={INK} strokeWidth="2" />
      {role === "fighter" ? (
        <path d="M69 92 Q80 99 92 90" fill="none" stroke={INK} strokeWidth="2.8" />
      ) : (
        <path d="M71 91 Q80 97 90 90" fill="none" stroke={INK} strokeWidth="2.6" />
      )}
      <circle cx="59" cy="88" r="4" fill="#ff9aa8" stroke="none" opacity="0.28" />
      <circle cx="101" cy="88" r="4" fill="#ff9aa8" stroke="none" opacity="0.28" />
    </g>
  );
}

function Ears({ house }: { house: HouseCinematicIdentity }) {
  const id = house.houseId;
  if (id === "ARCANUM") {
    return (
      <>
        <path d="M50 74 L30 60 L48 88 Z" fill={SKIN[id]} />
        <path d="M110 74 L130 60 L112 88 Z" fill={SKIN[id]} />
        <path d="M46 75 L36 66" fill="none" stroke="#c8a8f0" strokeWidth="2" />
        <path d="M114 75 L124 66" fill="none" stroke="#c8a8f0" strokeWidth="2" />
      </>
    );
  }
  if (id === "NORTHWOLF") {
    return (
      <>
        <path d="M50 72 C40 66 42 54 54 58 Z" fill={SKIN[id]} />
        <path d="M110 72 C120 66 118 54 106 58 Z" fill={SKIN[id]} />
      </>
    );
  }
  if (id === "DRAKONIS") {
    return (
      <>
        <path d="M49 68 L34 62 L46 82 Z" fill={house.palette.primary} />
        <path d="M111 68 L126 62 L114 82 Z" fill={house.palette.primary} />
      </>
    );
  }
  return (
    <>
      <ellipse cx="48" cy="77" rx="5.5" ry="8" fill={SKIN[id]} />
      <ellipse cx="112" cy="77" rx="5.5" ry="8" fill={SKIN[id]} />
      <path d="M48 74 q-2 3 0 6" fill="none" stroke={INK} strokeWidth="1.4" opacity="0.35" />
      <path d="M112 74 q2 3 0 6" fill="none" stroke={INK} strokeWidth="1.4" opacity="0.35" />
    </>
  );
}

function Headgear({
  house,
  role,
  mood,
}: {
  house: HouseCinematicIdentity;
  role: CharacterRole;
  mood: CinematicCharacterMood;
}) {
  const p = house.palette;
  const id = house.houseId;
  const caged = mood === "caged";
  const crownTilt = caged ? "rotate(-13 80 42)" : undefined;

  if (id === "VALKYRIE") {
    return (
      <g>
        {/* long golden fringe + braid */}
        <path
          d="M52 63 C58 44 73 39 80 39 C87 39 102 44 108 63 C98 51 91 51 80 56 C69 51 62 51 52 63 Z"
          fill={HAIR.VALKYRIE}
        />
        <path
          d="M104 82 C116 86 116 98 111 106 C118 114 110 124 104 128 C112 132 104 140 96 141"
          fill="none"
          stroke={HAIR.VALKYRIE}
          strokeWidth="8"
        />
        <circle cx="112" cy="107" r="3.4" fill={p.primary} strokeWidth="1.6" />
        <circle cx="104" cy="129" r="3.4" fill={p.primary} strokeWidth="1.6" />
        {role === "fighter" && (
          <>
            {/* silver winged helm */}
            <path
              d="M50 58 C50 38 66 28 80 28 C94 28 110 38 110 58 L102 64 L94 48 L80 55 L66 48 L58 64 Z"
              fill={SILVER}
            />
            <path d="M80 28 L80 54" fill="none" stroke={p.accent} strokeWidth="3" />
            <path d="M68 37 Q80 31 92 37" fill="none" stroke={p.accent} strokeWidth="2.6" />
            <path d="M80 55 L80 80" fill="none" stroke={SILVER} strokeWidth="5" />
            <path
              d="M54 48 C40 32 26 32 16 40 C29 40 37 47 40 55 C30 53 22 56 16 62 C30 60 43 66 51 73 Z"
              fill={SILVER}
            />
            <path
              d="M106 48 C120 32 134 32 144 40 C131 40 123 47 120 55 C130 53 138 56 144 62 C130 60 117 66 109 73 Z"
              fill={SILVER}
            />
            <path d="M25 43 C35 43 43 50 46 58 M135 43 C125 43 117 50 114 58" fill="none" stroke={p.primary} strokeWidth="2.2" />
            <circle cx="80" cy="41" r="4.6" fill={p.primary} strokeWidth="2" />
          </>
        )}
        {role === "ruler" && (
          <g transform={crownTilt}>
            <path
              d="M56 52 L47 24 L66 38 L80 14 L94 38 L113 24 L104 52 Z"
              fill={p.accent}
            />
            <path d="M58 50 H102 L99 59 H61 Z" fill={p.primary} />
            <circle cx="80" cy="44" r="5" fill={p.glow} strokeWidth="2" />
            <circle cx="66" cy="45" r="3" fill="#fff3cf" strokeWidth="1.6" />
            <circle cx="94" cy="45" r="3" fill="#fff3cf" strokeWidth="1.6" />
            {/* small royal wings */}
            <path d="M55 47 C42 39 33 40 27 45 C37 46 43 51 46 57 Z" fill={SILVER} />
            <path d="M105 47 C118 39 127 40 133 45 C123 46 117 51 114 57 Z" fill={SILVER} />
          </g>
        )}
        {role === "wise" && (
          <>
            <path d="M54 58 Q80 46 106 58" fill="none" stroke={p.accent} strokeWidth="4.5" />
            <path d="M80 52 L85 60 L80 68 L75 60 Z" fill={p.glow} />
            <path d="M104 54 C116 47 124 51 128 58 C119 58 113 63 108 68 Z" fill="#2a2444" />
          </>
        )}
        {role === "healer" && (
          <>
            <path d="M55 58 Q80 48 105 58" fill="none" stroke={p.accent} strokeWidth="4" />
            <path d="M104 54 C114 48 122 51 126 57 C118 57 112 62 108 67 Z" fill={p.glow} />
            <circle cx="80" cy="54" r="4.5" fill={p.glow} strokeWidth="1.8" />
          </>
        )}
      </g>
    );
  }

  if (id === "DRAKONIS") {
    return (
      <g>
        {/* horns + crest ridges */}
        <path
          d="M58 46 C44 38 38 24 42 12 C48 23 58 32 69 38 Z"
          fill="#f3e4bd"
        />
        <path
          d="M102 46 C116 38 122 24 118 12 C112 23 102 32 91 38 Z"
          fill="#f3e4bd"
        />
        <path
          d="M42 20 C48 29 56 36 64 40 M118 20 C112 29 104 36 96 40"
          fill="none"
          stroke="#b79e6a"
          strokeWidth="2"
        />
        <path d="M64 42 L72 32 L80 40 L88 32 L96 42 Z" fill={p.primary} />
        <path d="M73 42 Q80 34 87 42" fill="none" stroke={p.accent} strokeWidth="3" />
        {/* cheek scales */}
        <path d="M52 88 q5 4 10 0 M53 95 q4 3 8 0 M108 88 q-5 4 -10 0 M107 95 q-4 3 -8 0" fill="none" stroke="#a9d2ff" strokeWidth="1.8" opacity="0.7" />
        {role === "ruler" && (
          <g transform={crownTilt}>
            <path d="M58 48 L52 22 L68 35 L80 12 L92 35 L108 22 L102 48 Z" fill={p.accent} />
            <path d="M60 45 H100 L97 55 H63 Z" fill={p.primary} />
            <path d="M80 24 L86 35 L80 45 L74 35 Z" fill={p.secondary} />
            <circle cx="66" cy="39" r="3.4" fill={p.secondary} strokeWidth="1.6" />
            <circle cx="94" cy="39" r="3.4" fill={p.secondary} strokeWidth="1.6" />
          </g>
        )}
        {role === "wise" && (
          <>
            <circle cx="93" cy="76" r="11" fill="#d9f4ff" fillOpacity="0.35" stroke={p.accent} strokeWidth="3.2" />
            <path d="M103 87 L112 101" fill="none" stroke={p.accent} strokeWidth="3.2" />
            <circle cx="116" cy="45" r="3" fill={p.secondary} stroke="none" />
            <circle cx="126" cy="58" r="2" fill={p.secondary} stroke="none" />
          </>
        )}
        {role === "fighter" && (
          <>
            <path d="M49 45 L62 38 L68 46 L53 55 Z" fill={p.accent} />
            <path d="M111 45 L98 38 L92 46 L107 55 Z" fill={p.accent} />
          </>
        )}
        {role === "healer" && (
          <path d="M58 110 Q80 124 102 110 L106 122 Q80 136 54 122 Z" fill={p.secondary} />
        )}
      </g>
    );
  }

  if (id === "NORTHWOLF") {
    return (
      <g>
        {/* wolf-pelt hood with ears */}
        <path
          d="M47 66 C44 43 59 31 80 31 C101 31 116 43 113 66 L104 62 C99 77 95 87 97 99 L93 86 L87 59 L73 59 L67 86 L63 99 C65 87 61 77 56 62 Z"
          fill="#7f8b9a"
        />
        <path d="M48 42 L36 20 L60 32 Z" fill="#9da9b8" />
        <path d="M112 42 L124 20 L100 32 Z" fill="#9da9b8" />
        <path d="M46 37 L42 27 L53 34 Z" fill="#d8c3c9" strokeWidth="1.4" />
        <path d="M114 37 L118 27 L107 34 Z" fill="#d8c3c9" strokeWidth="1.4" />
        {/* shaggy fringe */}
        <path
          d="M56 58 C63 47 70 51 76 57 C82 48 90 50 98 58 C94 46 88 42 80 42 C72 42 62 46 56 58 Z"
          fill={HAIR.NORTHWOLF}
        />
        {role === "ruler" && (
          <g transform={crownTilt}>
            <path
              d="M58 41 C48 31 47 18 54 10 M56 29 C48 25 43 19 43 12 M60 24 C55 19 53 14 54 9"
              fill="none"
              stroke="#d6c39d"
              strokeWidth="3.4"
            />
            <path
              d="M102 41 C112 31 113 18 106 10 M104 29 C112 25 117 19 117 12 M100 24 C105 19 107 14 106 9"
              fill="none"
              stroke="#d6c39d"
              strokeWidth="3.4"
            />
            <path d="M56 44 L61 30 L72 37 L80 24 L88 37 L99 30 L104 44 Z" fill={IRON} />
            <path d="M58 43 H102 L100 51 H60 Z" fill="#4a4f58" />
            <circle cx="80" cy="40" r="4.4" fill={p.glow} strokeWidth="1.8" />
            <circle cx="68" cy="42" r="2.2" fill={p.accent} stroke="none" />
            <circle cx="92" cy="42" r="2.2" fill={p.accent} stroke="none" />
          </g>
        )}
        {role === "wise" && (
          <>
            <path d="M54 57 Q80 48 106 57" fill="none" stroke="#d6c39d" strokeWidth="4" />
            <path d="M80 51 L85 58 L80 66 L75 58 Z" fill={FANG} />
            <path d="M93 58 L97 72 L91 68 Z" fill={FANG} />
          </>
        )}
        {role === "fighter" && (
          <>
            <path d="M48 53 L58 30 L66 44 Z" fill={p.accent} />
            <path d="M112 53 L102 30 L94 44 Z" fill={p.accent} />
            <path d="M56 57 Q80 48 104 57" fill="none" stroke={p.accent} strokeWidth="3" />
          </>
        )}
        {role === "healer" && (
          <>
            <path d="M56 58 Q80 49 104 58" fill="none" stroke={p.glow} strokeWidth="3.4" />
            <path d="M94 52 C100 44 110 44 114 50 C106 52 101 58 98 64 Z" fill="#9fd77b" />
          </>
        )}
      </g>
    );
  }

  if (id === "ELDERGROVE") {
    return (
      <g>
        {/* leafy fringe + twig antlers */}
        <path
          d="M52 62 C57 44 70 39 80 39 C90 39 103 44 108 62 C100 52 92 53 80 59 C68 53 60 52 52 62 Z"
          fill={HAIR.ELDERGROVE}
        />
        <path
          d="M58 46 C49 36 49 23 55 15 M55 31 C48 27 44 21 45 14 M61 27 C56 22 55 17 56 11"
          fill="none"
          stroke="#6b4a25"
          strokeWidth="3.2"
        />
        <path
          d="M102 46 C111 36 111 23 105 15 M105 31 C112 27 116 21 115 14 M99 27 C104 22 105 17 104 11"
          fill="none"
          stroke="#6b4a25"
          strokeWidth="3.2"
        />
        <path d="M45 24 C36 20 36 12 42 10 C48 12 50 18 45 24 Z" fill={p.secondary} />
        <path d="M115 24 C124 20 124 12 118 10 C112 12 110 18 115 24 Z" fill={p.secondary} />
        {/* crown of leaves / blossoms */}
        <path d="M53 53 Q80 38 107 53" fill="none" stroke="#7a9a3a" strokeWidth="5" />
        {[58, 68, 80, 92, 102].map((x, index) => (
          <path
            key={x}
            d={`M${x} 50 q${index % 2 === 0 ? -8 : 8} -10 ${index % 2 === 0 ? -4 : 4} -16 q${index % 2 === 0 ? 10 : -10} 6 4 16 Z`}
            fill={index % 2 === 0 ? p.secondary : "#7fb648"}
          />
        ))}
        <circle cx="80" cy="42" r="5.5" fill={p.accent} />
        <circle cx="59" cy="46" r="4" fill={p.accent} />
        <circle cx="101" cy="46" r="4" fill={p.accent} />
        <circle cx="80" cy="42" r="2" fill="#fff3cf" stroke="none" />
        {role === "ruler" && (
          <g transform={crownTilt}>
            <path d="M55 48 L48 20 L65 33 L80 10 L95 33 L112 20 L105 48 Z" fill={p.accent} />
            <path d="M58 46 H102 L100 55 H60 Z" fill="#a97c22" />
            <circle cx="80" cy="40" r="5" fill={p.glow} strokeWidth="1.8" />
            <path d="M72 48 q8 6 16 0" fill="none" stroke={p.secondary} strokeWidth="2.4" />
            <path d="M48 36 C40 32 36 26 38 20 C44 24 48 28 50 34 Z" fill={p.secondary} />
            <path d="M112 36 C120 32 124 26 122 20 C116 24 112 28 110 34 Z" fill={p.secondary} />
          </g>
        )}
        {role === "wise" && (
          <>
            <circle cx="94" cy="75" r="10" fill="#e8ffd6" fillOpacity="0.3" stroke={p.accent} strokeWidth="2.8" />
            <path d="M104 82 L111 93" fill="none" stroke={p.accent} strokeWidth="3" />
            <path d="M54 55 C48 48 54 43 60 49 C64 43 71 46 66 53 Z" fill={p.accent} />
          </>
        )}
        {role === "fighter" && (
          <path d="M54 59 L62 36 L68 51 Z M106 59 L98 36 L92 51 Z" fill="#6f8f3a" />
        )}
        {role === "healer" && (
          <>
            <circle cx="62" cy="48" r="5.5" fill="#fff5e0" />
            <circle cx="62" cy="48" r="2" fill={p.accent} stroke="none" />
            <circle cx="100" cy="50" r="4.5" fill="#ffe3ea" />
            <circle cx="100" cy="50" r="1.6" fill={p.accent} stroke="none" />
          </>
        )}
      </g>
    );
  }

  if (id === "ARCANUM") {
    return (
      <g>
        {/* silver-lavender fringe */}
        <path
          d="M52 64 C56 43 70 38 80 38 C90 38 104 43 108 64 C100 54 94 52 86 58 C81 50 73 51 68 59 C63 53 58 56 52 64 Z"
          fill={HAIR.ARCANUM}
        />
        <path d="M52 64 C48 78 50 92 56 100 M108 64 C112 78 110 92 104 100" fill="none" stroke={HAIR.ARCANUM} strokeWidth="5" />
        {/* starlight diadem */}
        <path d="M55 55 Q80 44 105 55" fill="none" stroke={p.accent} strokeWidth="3.6" />
        <path d="M80 43 L85 53 L80 63 L75 53 Z" fill={p.glow} />
        <circle cx="63" cy="53" r="3" fill={p.accent} strokeWidth="1.4" />
        <circle cx="97" cy="53" r="3" fill={p.accent} strokeWidth="1.4" />
        <circle cx="119" cy="36" r="2.2" fill={p.accent} stroke="none" />
        <circle cx="38" cy="49" r="1.8" fill={p.secondary} stroke="none" />
        {role === "ruler" && (
          <g transform={crownTilt}>
            <path d="M58 49 L52 22 L68 35 L79 8 L86 30 L99 12 L96 36 L108 22 L102 49 Z" fill={p.primary} />
            <path d="M60 46 H100 L98 55 H62 Z" fill={p.accent} />
            <path d="M79 8 L85 27 L80 35 L73 27 Z" fill={p.secondary} />
            <circle cx="66" cy="40" r="3.2" fill={p.secondary} strokeWidth="1.6" />
            <circle cx="93" cy="40" r="3.2" fill={p.secondary} strokeWidth="1.6" />
            <circle cx="80" cy="47" r="3.8" fill={p.glow} strokeWidth="1.8" />
          </g>
        )}
        {role === "wise" && (
          <>
            <circle cx="120" cy="56" r="2.6" fill={p.accent} stroke="none" />
            <path d="M119 56 L131 51 L123 62 Z" fill={p.secondary} />
          </>
        )}
        {role === "fighter" && (
          <>
            <path d="M50 52 L41 38 L56 44 Z" fill={SILVER} />
            <path d="M110 52 L119 38 L104 44 Z" fill={SILVER} />
            <path d="M57 44 L63 32 L69 45 Z" fill={SILVER} />
          </>
        )}
        {role === "healer" && (
          <path d="M96 43 A15 15 0 1 0 110 58 A12 12 0 1 1 96 43 Z" fill={p.accent} />
        )}
      </g>
    );
  }

  // IRONCLAD
  return (
    <g>
      {/* forge beard + moustache */}
      <path
        d="M51 84 C48 100 56 115 68 121 L73 112 L80 123 L87 112 L92 121 C104 115 112 100 109 84 C103 96 95 99 80 99 C65 99 57 96 51 84 Z"
        fill={HAIR.IRONCLAD}
      />
      <path d="M60 101 Q80 112 100 101" fill="none" stroke="#b95718" strokeWidth="2.6" />
      <path d="M74 99 L80 108 L86 99" fill="none" stroke={HAIR.IRONCLAD} strokeWidth="5" />
      {role === "fighter" && (
        <>
          <path d="M51 55 C52 36 65 27 80 27 C95 27 108 36 109 55 L101 61 L94 48 L80 54 L66 48 L59 61 Z" fill={IRON} />
          <path d="M80 27 L80 53" fill="none" stroke="#4d5563" strokeWidth="3" />
          <path d="M56 43 C44 34 35 35 28 41 C38 42 45 48 48 56 Z" fill="#f3e4bd" />
          <path d="M104 43 C116 34 125 35 132 41 C122 42 115 48 112 56 Z" fill="#f3e4bd" />
          <circle cx="80" cy="40" r="4.4" fill={p.glow} strokeWidth="2" />
        </>
      )}
      {role === "ruler" && (
        <g transform={crownTilt}>
          <path d="M54 51 L48 24 L64 35 L80 14 L96 35 L112 24 L106 51 Z" fill={IRON} />
          <path d="M57 49 H103 L100 59 H60 Z" fill="#4d5563" />
          <path d="M80 31 L86 43 L80 51 L74 43 Z" fill={p.glow} />
          <circle cx="66" cy="46" r="3" fill={p.accent} strokeWidth="1.6" />
          <circle cx="94" cy="46" r="3" fill={p.accent} strokeWidth="1.6" />
          <path d="M58 27 L52 18 L58 20 L62 12 L66 20 L72 18 L68 28 Z" fill={p.accent} />
        </g>
      )}
      {role === "wise" && (
        <>
          {/* rune goggles pushed up on the forehead */}
          <circle cx="68" cy="49" r="10" fill="#bfe8ff" fillOpacity="0.35" stroke={p.accent} strokeWidth="3.2" />
          <circle cx="92" cy="49" r="10" fill="#bfe8ff" fillOpacity="0.35" stroke={p.accent} strokeWidth="3.2" />
          <path d="M78 49 H82 M58 49 L50 44 M102 49 L110 44" fill="none" stroke="#6b4a25" strokeWidth="3.4" />
          <path d="M64 46 q4 -3 8 0 M88 46 q4 -3 8 0" fill="none" stroke="#fff" strokeWidth="1.8" />
        </>
      )}
      {role === "healer" && (
        <>
          <path d="M52 52 Q80 36 108 52 L104 60 Q80 48 56 60 Z" fill="#8a5a33" />
          <path d="M72 43 C76 33 88 32 94 40 C86 41 80 45 76 50 Z" fill="#8fbf4d" />
          <circle cx="80" cy="46" r="3.4" fill={p.glow} strokeWidth="1.6" />
        </>
      )}
      {role === "healer" && (
        <path d="M56 88 C54 100 60 109 68 114" fill="none" stroke="#b95718" strokeWidth="2" />
      )}
    </g>
  );
}

export default function CinematicCharacter({
  house,
  role,
  mood,
  className,
}: CinematicCharacterProps) {
  const id = house.houseId;
  const p = house.palette;
  const skin = SKIN[id];
  const hair = HAIR[id];
  const caged = mood === "caged";

  return (
    <svg
      className={[
        "cine-character",
        `cine-character--${id.toLowerCase()}`,
        `cine-character--${role}`,
        `cine-character--${mood}`,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      viewBox="0 0 160 160"
      aria-hidden="true"
      focusable="false"
      data-character-house={id}
      data-character-role={role}
      data-character-mood={mood}
    >
      <g
        stroke={INK}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* soft house-themed aura behind the head */}
        <circle
          cx="80"
          cy="78"
          r="58"
          fill={p.primary}
          fillOpacity="0.18"
          stroke="none"
        />
        {!caged && (
          <circle
            cx="80"
            cy="76"
            r="44"
            fill={p.glow}
            fillOpacity={mood === "cast" ? "0.12" : "0.05"}
            stroke="none"
          />
        )}

        <HairBack houseId={id} hair={hair} />

        {/* house ears/tusks sit under the face */}
        <Ears house={house} />

        <Shoulders house={house} role={role} />

        {/* neck */}
        <rect x="71" y="100" width="18" height="19" rx="7" fill={skin} />

        {/* head */}
        <ellipse cx="80" cy="75" rx="33" ry="32" fill={skin} />
        {id === "DRAKONIS" && (
          <>
            <path d="M58 58 C68 48 92 48 102 58" fill="none" stroke="#3d70bf" strokeWidth="2.4" opacity="0.8" />
            <path d="M61 51 Q80 43 99 51" fill="none" stroke="#a9d2ff" strokeWidth="2.2" opacity="0.7" />
            <ellipse cx="80" cy="83" rx="11" ry="8" fill="#3f74c4" fillOpacity="0.45" stroke="none" />
            <circle cx="77" cy="85" r="1.5" fill={INK} stroke="none" />
            <circle cx="83" cy="85" r="1.5" fill={INK} stroke="none" />
          </>
        )}
        {id === "NORTHWOLF" && (
          <>
            <path d="M72 87 L80 91 L88 87" fill="none" stroke="#5b3a22" strokeWidth="2.2" />
            <circle cx="80" cy="90" r="2.4" fill="#5b3a22" stroke="none" />
          </>
        )}
        {id === "ELDERGROVE" && (
          <>
            <path d="M54 84 q5 4 2 9 M106 84 q-5 4 -2 9" fill="none" stroke="#7fa34a" strokeWidth="2" opacity="0.65" />
            <circle cx="62" cy="60" r="1.6" fill="#7fa34a" stroke="none" />
          </>
        )}
        {id === "IRONCLAD" && (
          <path d="M62 65 Q80 59 98 65" fill="none" stroke="#b97545" strokeWidth="2" opacity="0.6" />
        )}
        {id === "ARCANUM" && (
          <>
            <path d="M63 45 L68 36 L73 44" fill="none" stroke="#c8a8f0" strokeWidth="2" opacity="0.8" />
            <path d="M87 44 L92 36 L97 45" fill="none" stroke="#c8a8f0" strokeWidth="2" opacity="0.8" />
          </>
        )}
        {id === "VALKYRIE" && (
          <path d="M62 60 Q80 53 98 60" fill="none" stroke="#e0a93b" strokeWidth="1.8" opacity="0.45" />
        )}

        <Eyes mood={mood} house={house} role={role} />

        <Headgear house={house} role={role} mood={mood} />

        {/* soot / bruise marks to sell the jail beat */}
        {caged && (
          <>
            <path d="M55 59 L60 63 M60 59 L55 63" fill="none" stroke="#7e5a88" strokeWidth="2" opacity="0.8" />
            <path d="M101 61 L106 65 M106 61 L101 65" fill="none" stroke="#7e5a88" strokeWidth="2" opacity="0.8" />
            <path d="M108 92 q6 5 3 10" fill="none" stroke="#8fcfee" strokeWidth="2" opacity="0.65" />
          </>
        )}
      </g>
    </svg>
  );
}

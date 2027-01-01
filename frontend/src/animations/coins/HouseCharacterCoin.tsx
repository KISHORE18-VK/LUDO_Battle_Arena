import type { KeyboardEvent, MouseEvent } from "react";
import type { TokenView } from "@/types";
import {
  characterForHouseIndex,
  type CharacterDefinition,
} from "./characterRegistry";
import { normalizeDegrees } from "@/features/game/board/boardOrientation";
import "./styles/coinAnimations.css";

/**
 * Interaction/DOM wrapper for one existing board token.
 *
 * The game piece itself is the real 3D GLB miniature rendered by
 * `CharacterCoinLayer` on the WebGL overlay above the board. This SVG `<g>`
 * only keeps the established token contract (`data-testid="token"`, token
 * attributes, `token--<kind>`/state classes, ARIA label, click + keyboard
 * activation), the ground halo/finished ring hooks and the compact number/★
 * badge. It never renders a cartoon image or a flat token disc in place of the
 * character.
 */

/** Token position families already produced by the board layout code. */
export type CharacterCoinPositionKind = "base" | "track" | "lane" | "finished";

/** Halo / finished ring radius in board units; fits inside one 29.5 cell. */
export const CHARACTER_COIN_RING_RADIUS = 13.4;

export interface HouseCharacterCoinProps {
  token: TokenView;
  /** Existing team house index (0..5); resolved through the registry. */
  houseIndex: number;
  /** Existing house/team display name used in the unchanged ARIA label. */
  houseName: string;
  teamId: string;
  /** Existing team colour, used for halo/badge accents. */
  colourHex: string;
  x: number;
  y: number;
  kind: CharacterCoinPositionKind;
  movable?: boolean;
  selected?: boolean;
  captured?: boolean;
  moved?: boolean;
  /** True only when movable AND an activation handler exists. */
  interactive?: boolean;
  /** Receives the pointer position and root SVG for click activation (absent for keyboard). */
  onActivate?: (point?: {
    clientX: number;
    clientY: number;
    ownerSvg: SVGSVGElement | null;
  }) => void;
  /** Dynamic display scale from the token layout (1.0 = full size). */
  scale?: number;
  /** Optional explicit definition; defaults to registry lookup by house + index. */
  character?: CharacterDefinition;
  /**
   * Viewer rotation applied to the parent board rotor (clockwise degrees).
   * The badge glyph counter-rotates so its label stays upright on screen.
   */
  rotationDegrees?: number;
}

const TOKEN_STATE_LABELS: Readonly<Record<TokenView["state"], string>> = {
  BASE: "base",
  MAIN_TRACK: "main track",
  HOME_LANE: "home lane",
  FINISHED: "finished",
};

export default function HouseCharacterCoin({
  token,
  houseIndex,
  houseName,
  teamId,
  colourHex,
  x,
  y,
  kind,
  movable = false,
  selected = false,
  captured = false,
  moved = false,
  interactive = false,
  onActivate,
  scale = 1,
  character,
  rotationDegrees = 0,
}: HouseCharacterCoinProps) {
  const resolved = character ?? characterForHouseIndex(houseIndex, token.index);
  const normalizedRotation = normalizeDegrees(rotationDegrees);
  // Keep the raw negative angle (rather than its 0..360 inverse) so the badge
  // CSS transition interpolates in the exact opposite direction to the board
  // rotor, keeping the glyph upright throughout the rotation animation too.
  const badgeCounterRotation = normalizedRotation === 0 ? null : -normalizedRotation;
  const stateLabel = TOKEN_STATE_LABELS[token.state] ?? token.state.toLowerCase().replace("_", " ");
  const finished = kind === "finished" || token.state === "FINISHED";

  // Scale every visible footprint with the layout so neighbouring coins,
  // their rings and their hit targets stay inside their own slot.
  const ringRadius = CHARACTER_COIN_RING_RADIUS * scale;
  // Generous invisible hit target so movable pieces (and stacked pieces with a
  // smaller visual scale) are easy to tap directly on the board.
  const hitRadius = Math.max(ringRadius * 1.2, 15.5);
  const haloStroke = Math.max(0.45, (selected ? 2.4 : 1.6) * scale);
  const finishedStroke = Math.max(0.45, 1.7 * scale);

  const classes = [
    "token",
    "character-coin",
    `character-coin--${resolved.role}`,
    `token--${kind}`,
    movable ? "token--movable" : "",
    selected ? "token--selected" : "",
    captured ? "token--captured" : "",
    moved ? "token--moved" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const canActivate = interactive && typeof onActivate === "function";
  const badgeLabel = finished ? "★" : String(token.index + 1);

  const handleKeyDown = canActivate
    ? (event: KeyboardEvent<SVGGElement>) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onActivate();
        }
      }
    : undefined;

  return (
    <g
      className={classes}
      data-testid="token"
      data-token-id={token.id}
      data-team-id={teamId}
      data-token-index={token.index}
      data-token-state={token.state}
      data-cell={token.cell ?? undefined}
      data-character-id={resolved.id}
      data-character-role={resolved.role}
      data-character-gender={resolved.gender}
      data-character-species={resolved.species}
      data-character-asset={resolved.assetPath}
      data-character-display-name={resolved.displayName}
      data-animation-idle={resolved.animation.idle}
      data-animation-move={resolved.animation.move}
      data-animation-selected={resolved.animation.selected}
      transform={`translate(${x} ${y})`}
      role={canActivate ? "button" : undefined}
      tabIndex={canActivate ? 0 : undefined}
      aria-label={`${houseName} token ${token.index + 1} (${stateLabel})`}
      onClick={
        canActivate
          ? (event: MouseEvent<SVGGElement>) =>
              onActivate({
                clientX: event.clientX,
                clientY: event.clientY,
                ownerSvg: event.currentTarget.ownerSVGElement,
              })
          : undefined
      }
      onKeyDown={handleKeyDown}
    >
      {/* Invisible hit target over the 3D miniature's footprint. */}
      <circle
        r={ringRadius}
        className={`character-coin__hit${canActivate ? " character-coin__hit--active" : ""}`}
        fill="transparent"
      />
      {canActivate && (
        <circle
          r={hitRadius}
          className="character-coin__tap"
          fill="transparent"
          pointerEvents="all"
        />
      )}
      {(movable || selected) && (
        <circle
          r={ringRadius}
          className={selected ? "token-halo token-halo--selected" : "token-halo"}
          fill="none"
          stroke={selected ? "#ffe9b0" : colourHex}
          strokeWidth={haloStroke}
          pointerEvents="none"
        />
      )}
      {finished && (
        <circle
          r={ringRadius}
          className="character-coin__finished-ring"
          fill="none"
          stroke="#f7d67a"
          strokeWidth={finishedStroke}
          pointerEvents="none"
        />
      )}
      {/* Existing token number / finished star kept as a compact badge. */}
      <g
        className="character-coin__badge"
        pointerEvents="none"
        transform={`translate(${9.6 * scale} ${9.6 * scale}) scale(${scale})`}
      >
        <g
          className="character-coin__badge-upright"
          data-counter-rotation={
            badgeCounterRotation === null ? undefined : String(badgeCounterRotation)
          }
          style={
            badgeCounterRotation === null
              ? undefined
              : {
                  transform: `rotate(${badgeCounterRotation}deg)`,
                  transformBox: "fill-box",
                  transformOrigin: "center",
                }
          }
        >
          <circle
            cx={0}
            cy={0}
            r={4.9}
            fill={colourHex}
            stroke="#fff8e7"
            strokeWidth={1.1}
          />
          <circle cx={0} cy={0} r={4.9} fill="rgba(8,7,20,.16)" />
          <text
            x={0}
            y={1.7}
            textAnchor="middle"
            className={
              finished
                ? "token__label character-coin__badge-label character-coin__badge-label--finished"
                : "token__label character-coin__badge-label"
            }
            fill="#fffdf7"
            fontSize={finished ? 6.6 : 6}
          >
            {badgeLabel}
          </text>
        </g>
      </g>
    </g>
  );
}

/* First-place house victory (full four-role celebration) and compact podium
 * salute for places >= 2.
 *
 * The champion scene gives every role a distinct pose, prop and authored
 * one-liner alongside the house/team name and the house victory declaration.
 * Skippable, non-blocking and free of state mutation. */

import { useMemo, type CSSProperties } from "react";
import { prefersReducedMotion } from "../../../shared/animationUtils";
import type { VictoryCinematicDescriptor } from "../cinematicTypes";
import { cinematicDurationMs } from "../cinematicTypes";
import {
  buildVictoryParticles,
  houseStyleVars,
} from "../cinematicEffects";
import { HouseSigil, RoleProp } from "./CinematicArt";
import { CinematicControls } from "./CinematicControls";
import { HeadingSheen, VictoryAccentFx } from "./CinematicFx";
import { characterFlavourFor } from "../characterFlavour";

export interface VictoryCinematicOverlayProps {
  readonly descriptor: VictoryCinematicDescriptor;
  readonly reducedMotion?: boolean;
  readonly muted: boolean;
  readonly onToggleMuted: () => void;
  readonly onSkip: () => void;
}

export function ordinalLabel(place: number): string {
  const safe = Math.max(1, Math.trunc(Number.isFinite(place) ? place : 1));
  const rem100 = safe % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${safe}th`;
  switch (safe % 10) {
    case 1:
      return `${safe}st`;
    case 2:
      return `${safe}nd`;
    case 3:
      return `${safe}rd`;
    default:
      return `${safe}th`;
  }
}

export default function VictoryCinematicOverlay({
  descriptor,
  reducedMotion = prefersReducedMotion(),
  muted,
  onToggleMuted,
  onSkip,
}: VictoryCinematicOverlayProps) {
  const { house, roles, declaration, tier, place, teamName } = descriptor;
  const champion = tier === "champion";
  const duration = cinematicDurationMs(descriptor, reducedMotion);
  const particles = useMemo(
    () => buildVictoryParticles(descriptor.eventSeq, house.particles, house.slug),
    [descriptor.eventSeq, house.particles, house.slug],
  );

  const style = {
    ...houseStyleVars(house),
    "--cine-duration": `${duration}ms`,
  } as CSSProperties;

  const placeLabel = ordinalLabel(place);
  const accessibleLabel = champion
    ? `${placeLabel} place victory for ${house.name}: ${declaration.text}`
    : `${placeLabel} place podium salute for ${house.name}: ${declaration.text}`;

  return (
    <section
      className={[
        "cinematic-layer",
        "cinematic-layer--victory",
        champion ? "cinematic-layer--champion" : "cinematic-layer--podium",
        `cinematic-layer--house-${house.slug}`,
        `cinematic-layer--tier-${tier}`,
        reducedMotion ? "cinematic-layer--reduced" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={style}
      data-testid="cinematic-victory"
      data-tier={tier}
      data-place={place}
      data-house={house.houseId}
      data-team-id={descriptor.teamId}
      data-event-seq={descriptor.eventSeq}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-duration-ms={duration}
      role="group"
      aria-label={accessibleLabel}
    >
      <div className="cinematic-scrim" aria-hidden="true" />
      <div className="cine-victory-rays" aria-hidden="true" />
      <VictoryAccentFx house={house} eventSeq={descriptor.eventSeq} />
      <div
        className={`cinematic-atmosphere cinematic-atmosphere--${house.atmosphere}`}
        aria-hidden="true"
      />
      <div className="cine-victory-watermark" aria-hidden="true">
        <HouseSigil sigil={house.sigil} />
      </div>

      <div className="cine-particles" aria-hidden="true">
        {particles.map((particle) => (
          <i
            key={particle.id}
            className={`cine-particle cine-particle--${particle.kind} cine-particle--victory`}
            style={particle.style}
          />
        ))}
      </div>

      <header className="cine-victory-header">
        <span className="cine-victory-kicker">
          {champion ? "House Victory" : "Podium Salute"}
        </span>
        <span className="cine-victory-place">{placeLabel} place</span>
        <h3
          className="cine-victory-house"
          data-testid="cinematic-victory-house"
        >
          {house.name}
          <HeadingSheen />
        </h3>
        <p className="cine-victory-sub">
          <span data-testid="cinematic-victory-team">{teamName}</span>
          <i aria-hidden="true">✦</i>
          <span>{house.epithet}</span>
        </p>
      </header>

      <div className="cine-victory-declaration" data-testid="cinematic-declaration">
        <p>
          <span className="cine-quote-mark" aria-hidden="true">
            “
          </span>
          {declaration.text}
          <span className="cine-quote-mark" aria-hidden="true">
            ”
          </span>
        </p>
        <span className="cine-victory-declaration__speaker">
          — House {house.name}
        </span>
      </div>

      {champion && (
        <div
          className="cine-victory-roles"
          data-testid="cinematic-victory-roles"
          aria-label="Roles of the winning house"
        >
          {roles.map((entry, index) => (
            <article
              key={entry.role}
              className={`cine-victory-role cine-victory-role--${entry.role}`}
              style={{ ["--role-index" as string]: index } as CSSProperties}
              data-testid="victory-role"
              data-role={entry.role}
              data-character-id={entry.character.id}
              data-house={house.houseId}
            >
              <span className="cine-victory-role__pose" aria-hidden="true">
                <span className="cine-victory-role__halo" />
                <RoleProp prop={entry.signature.prop} />
              </span>
              <div className="cine-victory-role__copy">
                <div className="cine-victory-role__who">
                  <strong>{entry.character.displayName}</strong>
                  <span>
                    {house.name} {entry.character.roleLabel}
                  </span>
                  <span
                    className="cine-victory-role__class"
                    title={`${characterFlavourFor(house.houseId, entry.role).passiveName}: ${characterFlavourFor(house.houseId, entry.role).passiveText}`}
                  >
                    {characterFlavourFor(house.houseId, entry.role).className} ·{" "}
                    {characterFlavourFor(house.houseId, entry.role).ancestry}
                  </span>
                </div>
                <p
                  className="cine-victory-role__line"
                  data-testid="victory-role-line"
                >
                  <span className="cine-quote-mark" aria-hidden="true">
                    “
                  </span>
                  {entry.line.text}
                  <span className="cine-quote-mark" aria-hidden="true">
                    ”
                  </span>
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      {!champion && (
        <div className="cine-podium-banner" data-testid="cinematic-podium-banner">
          <span className="cine-podium-banner__sigil" aria-hidden="true">
            <HouseSigil sigil={house.sigil} />
          </span>
          <p>{house.victoryCry}</p>
        </div>
      )}

      <footer className="cine-victory-footer">
        <span className="cine-chip">
          {champion ? "All four roles answer the call" : "Honour salute"}
        </span>
        <span className="cine-chip cine-chip--matchup">
          {house.motto}
        </span>
      </footer>

      <CinematicControls
        muted={muted}
        onToggleMuted={onToggleMuted}
        onSkip={onSkip}
      />
    </section>
  );
}

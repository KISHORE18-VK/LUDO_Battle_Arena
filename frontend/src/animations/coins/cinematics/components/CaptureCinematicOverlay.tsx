/* Opponent-capture and friendly-fire cinematic overlay.
 *
 * One coherent 1.2–2.4s beat rendered over the board's own coordinate space:
 *   1. attacker entry + move-name beat
 *   2. role-vs-role clash (the 16-pairing matrix drives shape + outcome)
 *   3. victim reaction / knock-out to base (board-aligned ghost)
 *   4. house atmosphere, particles and camera shake
 *   5. authored dialogue line with identified speaker
 *   6. clean handoff (auto-advance or Skip / Esc)
 *
 * Friendly fire runs through the exact same pipeline with a distinct
 * "ally struck" treatment, rebuke colour grade and the friendly-fire line set.
 * Presentation only: nothing here reads or mutates game state. */

import { useMemo, type CSSProperties } from "react";
import { prefersReducedMotion } from "../../../shared/animationUtils";
import type { CaptureCinematicDescriptor } from "../cinematicTypes";
import { cinematicDurationMs } from "../cinematicTypes";
import { baseSlotPercent, captureCellPercent } from "../cinematicAnchors";
import {
  buildCaptureParticles,
  houseStyleVars,
} from "../cinematicEffects";
import { HouseSigil, RoleProp } from "./CinematicArt";
import { CinematicControls } from "./CinematicControls";

export interface CaptureCinematicOverlayProps {
  readonly descriptor: CaptureCinematicDescriptor;
  readonly reducedMotion?: boolean;
  readonly muted: boolean;
  readonly onToggleMuted: () => void;
  readonly onSkip: () => void;
  /** Viewer-anchored board rotation for board-space staging anchors. */
  readonly rotationDegrees?: number;
}

function readableOutcome(value: string): string {
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
}

export default function CaptureCinematicOverlay({
  descriptor,
  reducedMotion = prefersReducedMotion(),
  muted,
  onToggleMuted,
  onSkip,
  rotationDegrees = 0,
}: CaptureCinematicOverlayProps) {
  const {
    house,
    victimHouse,
    capturer,
    victim,
    signature,
    victimSignature,
    matchup,
    line,
    friendly,
  } = descriptor;

  const duration = cinematicDurationMs(descriptor, reducedMotion);
  const cell = useMemo(
    () => captureCellPercent(descriptor.cell, rotationDegrees),
    [descriptor.cell, rotationDegrees],
  );
  const victimBase = useMemo(
    () => baseSlotPercent(victimHouse.houseId, victim.tokenIndex, rotationDegrees),
    [victimHouse.houseId, victim.tokenIndex, rotationDegrees],
  );
  const attackerBase = useMemo(
    () => baseSlotPercent(house.houseId, capturer.tokenIndex, rotationDegrees),
    [house.houseId, capturer.tokenIndex, rotationDegrees],
  );
  const particles = useMemo(
    () =>
      buildCaptureParticles(
        descriptor.eventSeq,
        cell,
        house.particles,
        friendly,
      ),
    [cell, descriptor.eventSeq, friendly, house.particles],
  );

  const style = {
    ...houseStyleVars(house, victimHouse),
    "--cine-duration": `${duration}ms`,
    "--cine-cell-x": `${cell.left}%`,
    "--cine-cell-y": `${cell.top}%`,
    "--cine-victim-base-x": `${victimBase.left}%`,
    "--cine-victim-base-y": `${victimBase.top}%`,
    "--cine-attacker-base-x": `${attackerBase.left}%`,
    "--cine-attacker-base-y": `${attackerBase.top}%`,
  } as CSSProperties;

  const accessibleLabel = friendly
    ? `Friendly fire capture: ${line.speaker.displayName} strikes ally ${victim.displayName}. ${line.text}`
    : `Capture: ${line.speaker.displayName} defeats ${victim.displayName}. ${line.text}`;

  return (
    <section
      className={[
        "cinematic-layer",
        "cinematic-layer--capture",
        friendly ? "cinematic-layer--friendly" : "cinematic-layer--opponent",
        `cinematic-layer--house-${house.slug}`,
        `cinematic-layer--victim-${victimHouse.slug}`,
        reducedMotion ? "cinematic-layer--reduced" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={style}
      data-testid="cinematic-capture"
      data-kind={descriptor.captureKind}
      data-friendly={friendly ? "true" : "false"}
      data-house={house.houseId}
      data-victim-house={victimHouse.houseId}
      data-house-role={capturer.role}
      data-victim-role={victim.role}
      data-matchup={matchup.id}
      data-event-seq={descriptor.eventSeq}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-duration-ms={duration}
      data-rotation-degrees={String(rotationDegrees)}
      role="group"
      aria-label={accessibleLabel}
    >
      <div className="cinematic-scrim" aria-hidden="true" />
      <div
        className={`cinematic-atmosphere cinematic-atmosphere--${house.atmosphere}`}
        aria-hidden="true"
      />
      <div className="cine-backdrop-sigil" aria-hidden="true">
        <HouseSigil sigil={house.sigil} />
        <HouseSigil sigil={victimHouse.sigil} />
      </div>

      <div className="cine-particles" aria-hidden="true">
        {particles.map((particle) => (
          <i
            key={particle.id}
            className={`cine-particle cine-particle--${particle.kind}`}
            style={particle.style}
          />
        ))}
      </div>

      {/* Board-aligned staging: impact at the authoritative cell, victim
          ghost resolves from there to the victim house base slot. */}
      <div className="cine-anchors" aria-hidden="true">
        <span
          className="cine-site"
          style={{ left: "var(--cine-cell-x)", top: "var(--cine-cell-y)" }}
        >
          <span className="cine-site__ring" />
          <span
            className={`cine-site__shape cine-impact-shape--${matchup.impactShape}`}
          />
        </span>
        <span
          className="cine-ghost cine-ghost--victim"
          style={{
            ["--cine-ghost-tint" as string]: victimHouse.palette.primary,
          }}
        >
          <HouseSigil sigil={victimHouse.sigil} />
        </span>
        <span
          className="cine-ghost cine-ghost--attacker"
          style={{
            ["--cine-ghost-tint" as string]: house.palette.primary,
          }}
        >
          <HouseSigil sigil={house.sigil} />
        </span>
      </div>

      <header className="cinematic-header">
        <span className="cinematic-kicker">
          {friendly ? "Friendly fire · ally struck" : "Capture"}
        </span>
        <span className="cinematic-vs">
          <b style={{ color: house.palette.glow }}>{house.name}</b>
          <em>vs</em>
          <b style={{ color: victimHouse.palette.glow }}>{victimHouse.name}</b>
        </span>
        <span className="cinematic-move">{signature.moveName}</span>
      </header>

      <div className="cinematic-duel">
        <article
          className={`cine-card cine-card--attacker cine-role--${capturer.role}`}
          data-testid="cinematic-attacker"
          data-house={house.houseId}
          data-role={capturer.role}
          data-character-id={capturer.id}
          data-name={capturer.displayName}
        >
          <span className="cine-card__sigil" aria-hidden="true">
            <HouseSigil sigil={house.sigil} />
          </span>
          <span className="cine-card__medallion">
            <RoleProp prop={signature.prop} />
          </span>
          <strong className="cine-card__name">{capturer.displayName}</strong>
          <span className="cine-card__meta">
            {house.name} · {capturer.roleLabel}
          </span>
          <span className="cine-card__tag">{signature.verb}</span>
        </article>

        <div className="cine-clash" aria-hidden="true">
          <span
            className={`cine-clash__shape cine-impact-shape--${matchup.impactShape}`}
          />
          <span className="cine-clash__flash" />
          <span className="cine-clash__title">{matchup.title}</span>
        </div>

        <article
          className={`cine-card cine-card--victim cine-role--${victim.role}`}
          data-testid="cinematic-victim"
          data-house={victimHouse.houseId}
          data-role={victim.role}
          data-character-id={victim.id}
          data-name={victim.displayName}
        >
          <span className="cine-card__sigil" aria-hidden="true">
            <HouseSigil sigil={victimHouse.sigil} />
          </span>
          <span className="cine-card__medallion">
            <RoleProp prop={victimSignature.prop} />
          </span>
          <strong className="cine-card__name">{victim.displayName}</strong>
          <span className="cine-card__meta">
            {victimHouse.name} · {victim.roleLabel}
          </span>
          <span className="cine-card__tag cine-card__tag--victim">
            {friendly ? "ally" : readableOutcome(matchup.victimOutcome)}
          </span>
        </article>
      </div>

      <div className="cine-dialogue" data-testid="cinematic-dialogue">
        <span className="cine-dialogue__portrait" aria-hidden="true">
          <HouseSigil sigil={house.sigil} />
          <RoleProp prop={signature.prop} />
        </span>
        <div className="cine-dialogue__copy">
          <div className="cine-dialogue__speaker" data-testid="cinematic-speaker">
            <strong>{line.speaker.displayName}</strong>
            <span className="cine-dialogue__sep"> — </span>
            <small>
              {line.speaker.houseName} {line.speaker.roleLabel}
            </small>
          </div>
          <p className="cine-dialogue__quote" data-testid="cinematic-line">
            <span className="cine-quote-mark" aria-hidden="true">
              “
            </span>
            {line.text}
            <span className="cine-quote-mark" aria-hidden="true">
              ”
            </span>
          </p>
        </div>
        <span className="cine-dialogue__tail" aria-hidden="true" />
      </div>

      <div className="cine-footer-note" aria-hidden="true">
        <span className="cine-chip">
          {friendly ? "Ally returned to base" : "Returned to base"}
        </span>
        {descriptor.multiVictim && <span className="cine-chip">Multi-capture</span>}
        <span className="cine-chip cine-chip--matchup">{matchup.title}</span>
      </div>

      <CinematicControls
        muted={muted}
        onToggleMuted={onToggleMuted}
        onSkip={onSkip}
      />
    </section>
  );
}

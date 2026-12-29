/* Opponent-capture and friendly-fire cinematic overlay.
 *
 * One coherent 1.2–2.4s beat rendered over the board's own coordinate space:
 *   1. house realms rise behind both combatants
 *   2. character coins flip onto the stage (house armour, role headgear)
 *   3. the attacker — a ruler channels "royal force" — seizes the victim with
 *      telekinetic waves, then locks them in a house-crested jail while dizzy
 *      stars orbit their head and tears fly
 *   4. role-vs-role clash (the 16-pairing matrix drives shape + outcome)
 *   5. board-aligned impact ghost + camera shake + house particles
 *   6. authored dialogue line with identified speaker, kept alongside the
 *      combatants' message plates, plus Skip / Esc and mute controls
 *
 * Friendly fire runs through the exact same pipeline with a distinct
 * "ally struck" treatment, rebuke colour grade and the friendly-fire line set.
 * Presentation only: nothing here reads or mutates game state. */

import { useMemo, type CSSProperties } from "react";
import { prefersReducedMotion } from "../../../shared/animationUtils";
import type { CaptureCinematicDescriptor } from "../cinematicTypes";
import { cinematicDurationMs } from "../cinematicTypes";
import { baseSlotPercent, captureCellPercent } from "../cinematicAnchors";
import { buildCaptureParticles, houseStyleVars } from "../cinematicEffects";
import CinematicCharacter from "./CinematicCharacter";
import { HouseRealm, HouseSigil, RoleProp } from "./CinematicArt";
import { CinematicControls } from "./CinematicControls";
import { CaptureImpactFx } from "./CinematicFx";
import { characterFlavourFor } from "../characterFlavour";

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

const STAR_PATH =
  "M12 1.2 L14.7 9.1 L22.8 12 L14.7 14.9 L12 22.8 L9.3 14.9 L1.2 12 L9.3 9.1 Z";

function SparkleStar({ index }: { index: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d={STAR_PATH}
        fill={index % 2 === 0 ? "#fff6b0" : "#ffffff"}
        stroke={index % 2 === 0 ? "#ffc93c" : "#bfe9ff"}
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.1" fill="#fffdf2" />
    </svg>
  );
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

  const isRoyal = capturer.role === "ruler";
  const forceMode = isRoyal ? "royal-force" : "telekinesis";
  const forceLabel = friendly
    ? "Ally Rebuke"
    : isRoyal
      ? "Royal Force"
      : "Telekinesis";
  const wailText = friendly ? "Oww!" : "Waaah!";
  const attackerFlavour = characterFlavourFor(house.houseId, capturer.role);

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
        isRoyal ? "cinematic-layer--royal-force" : "cinematic-layer--telekinetic",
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
      data-force-mode={forceMode}
      data-cinematic-stage="character-coin-telekinesis-jail"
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

      <div
        className={[
          "cinematic-duel",
          "cine-capture-theatre",
          isRoyal ? "cine-capture-theatre--royal" : "",
          friendly ? "cine-capture-theatre--friendly" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="cine-realms" aria-hidden="true">
          <div
            className="cine-realm cine-realm--attacker"
            data-testid="cinematic-realm-attacker"
            data-house={house.houseId}
          >
            <HouseRealm house={house} className="cine-realm__art" />
            <span className="cine-realm__name">{house.name}</span>
          </div>
          <div
            className="cine-realm cine-realm--victim"
            data-testid="cinematic-realm-victim"
            data-house={victimHouse.houseId}
          >
            <HouseRealm house={victimHouse} className="cine-realm__art" />
            <span className="cine-realm__name">{victimHouse.name}</span>
          </div>
        </div>

        {/* Telekinetic channel: beam, rings and sparks cross from the caster
            coin to the victim coin. Rulers also project a royal crown seal. */}
        <div
          className="cine-telekinesis"
          data-testid="cinematic-telekinesis"
          data-force-mode={forceMode}
          aria-hidden="true"
        >
          <span className="cine-tk__glow" />
          <span className="cine-tk__beam" />
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className={`cine-tk__wave cine-tk__wave--${index + 1}`}
              style={{ ["--wave-i" as string]: String(index) }}
            />
          ))}
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <i
              key={index}
              className={`cine-tk__spark cine-tk__spark--${index + 1}`}
            />
          ))}
          {isRoyal && (
            <span className="cine-tk__royal-seal">
              <RoleProp prop="crown" />
            </span>
          )}
        </div>

        <div className="cine-rig cine-rig--attacker">
          <div
            className="cine-coin cine-coin--attacker"
            data-testid="cinematic-attacker-coin"
            data-house={house.houseId}
            data-role={capturer.role}
            data-character-id={capturer.id}
            data-expression="cast"
          >
            <span className="cine-coin__orbit cine-coin__orbit--a" />
            <span className="cine-coin__orbit cine-coin__orbit--b" />
            <span className="cine-coin__face">
              <span className="cine-coin__rays" />
              <CinematicCharacter
                house={house}
                role={capturer.role}
                mood="cast"
              />
              <span className="cine-coin__gloss" />
            </span>
            <span className="cine-coin__crest" aria-hidden="true">
              <HouseSigil sigil={house.sigil} />
            </span>
            <span className="cine-coin__prop" aria-hidden="true">
              <RoleProp prop={signature.prop} />
            </span>
            {isRoyal && (
              <span className="cine-coin__crown-echo" aria-hidden="true">
                <RoleProp prop="crown" />
              </span>
            )}
          </div>
        </div>

        <div className="cine-theatre__center" aria-hidden="true">
          <div className="cine-clash">
            <span
              className={`cine-clash__shape cine-impact-shape--${matchup.impactShape}`}
            />
            <span className="cine-clash__flash" />
            <span className="cine-clash__title">{matchup.title}</span>
          </div>
          <span className="cine-force-callout">
            <span className="cine-force-callout__kicker">{forceLabel}</span>
            <span className="cine-force-callout__line">
              {isRoyal ? "Royal Decree" : "Mind Over Chain"}
            </span>
          </span>
        </div>

        <div className="cine-victim-rig">
          <div className="cine-victim-motion">
            <div
              className="cine-star-swarm"
              data-testid="cinematic-dizzy-stars"
              aria-hidden="true"
            >
              {[0, 1, 2, 3].map((index) => (
                <span
                  key={index}
                  className={`cine-star cine-star--${index + 1}`}
                  style={{ ["--star-i" as string]: String(index) }}
                >
                  <SparkleStar index={index} />
                </span>
              ))}
            </div>

            <div
              className="cine-coin cine-coin--victim"
              data-testid="cinematic-victim-coin"
              data-house={victimHouse.houseId}
              data-role={victim.role}
              data-character-id={victim.id}
              data-expression="caged"
            >
              <span className="cine-coin__orbit cine-coin__orbit--a" />
              <span className="cine-coin__orbit cine-coin__orbit--b" />
              <span className="cine-coin__face">
                <span className="cine-coin__rays" />
                <CinematicCharacter
                  house={victimHouse}
                  role={victim.role}
                  mood="caged"
                />
                <span className="cine-coin__gloss" />
              </span>
              <span className="cine-coin__crest" aria-hidden="true">
                <HouseSigil sigil={victimHouse.sigil} />
              </span>
              <span className="cine-coin__prop" aria-hidden="true">
                <RoleProp prop={victimSignature.prop} />
              </span>
            </div>
          </div>

          <CaptureImpactFx
            eventSeq={descriptor.eventSeq}
            victimHouse={victimHouse}
            friendly={friendly}
          />

          <div
            className="cine-jail"
            data-testid="cinematic-jail"
            data-victim-house={victimHouse.houseId}
            aria-hidden="true"
          >
            <span className="cine-jail__chain cine-jail__chain--left" />
            <span className="cine-jail__chain cine-jail__chain--right" />
            <span className="cine-jail__roof" />
            <span className="cine-jail__bars">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <i key={index} className="cine-jail__bar" />
              ))}
            </span>
            <span className="cine-jail__floor" />
            <span className="cine-jail__lock">
              <HouseSigil sigil={victimHouse.sigil} />
            </span>
            <span className="cine-jail__plate">
              {friendly ? "ALLY" : "JAIL"}
            </span>
          </div>

          <div
            className="cine-tears"
            data-testid="cinematic-tears"
            aria-hidden="true"
          >
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <i
                key={index}
                className={`cine-tear cine-tear--${index + 1}`}
              />
            ))}
          </div>

          <span
            className="cine-wail"
            data-testid="cinematic-wail"
            aria-hidden="true"
          >
            {wailText}
          </span>
        </div>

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
          <span className="cine-card__medallion" aria-hidden="true">
            <RoleProp prop={signature.prop} />
          </span>
          <span className="cine-card__copy">
            <strong className="cine-card__name">{capturer.displayName}</strong>
            <span className="cine-card__meta">
              {house.name} · {capturer.roleLabel}
            </span>
          </span>
          <span className="cine-card__tag">{signature.verb}</span>
          <span className="cine-card__class" title={`${attackerFlavour.passiveName}: ${attackerFlavour.passiveText}`}>
            {attackerFlavour.className} · {attackerFlavour.ancestry}
          </span>
        </article>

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
          <span className="cine-card__medallion" aria-hidden="true">
            <RoleProp prop={victimSignature.prop} />
          </span>
          <span className="cine-card__copy">
            <strong className="cine-card__name">{victim.displayName}</strong>
            <span className="cine-card__meta">
              {victimHouse.name} · {victim.roleLabel}
            </span>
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
        <span className="cine-chip cine-chip--force">{forceLabel}</span>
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

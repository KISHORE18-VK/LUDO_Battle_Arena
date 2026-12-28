/* Role-vs-role choreography matrix (4 attackers × 4 victims = 16 pairings).
 *
 * The house layer adds colour, props, weather and voice; this matrix defines
 * the universal dramatic logic that makes each pairing readable from the
 * action alone: how the attacker wins, how the victim's role changes the
 * outcome, and what the final impact looks like. */

import {
  CHARACTER_ROLES,
  type CharacterRole,
} from "../characterRegistry";

export type MatchupImpactShape =
  | "slash"
  | "shatter"
  | "shockwave"
  | "crack"
  | "sigil"
  | "star"
  | "ring"
  | "miasma"
  | "crown"
  | "anvil"
  | "petals"
  | "roots";

export type VictimReactionKind =
  | "disarmed"
  | "shattered"
  | "staggered"
  | "overwhelmed"
  | "trapped"
  | "outwitted"
  | "silenced"
  | "countered"
  | "subdued"
  | "outshone"
  | "conscripted"
  | "withered"
  | "outcrafted"
  | "drained";

export interface RoleMatchupProfile {
  readonly id: string;
  readonly attackerRole: CharacterRole;
  readonly victimRole: CharacterRole;
  /** Short headline displayed on the cinematic card. */
  readonly title: string;
  /** One-sentence dramatic logic of the pairing. */
  readonly summary: string;
  /** What the attacker does first (role-driven, house-styled at render). */
  readonly attackerBeat: string;
  /** How the victim's role changes the outcome. */
  readonly victimReaction: string;
  /** The resolving beat that sends the victim to base. */
  readonly finisher: string;
  /** Sprite / shape family for the impact effect. */
  readonly impactShape: MatchupImpactShape;
  readonly victimOutcome: VictimReactionKind;
  /** Camera language layered on top of the attacker's house camera. */
  readonly cameraMove: string;
  /** 1..3 dramatic intensity used for timing / shake scaling. */
  readonly intensity: number;
}

const MATCHUPS: readonly RoleMatchupProfile[] = [
  /* ------------------------------- FIGHTER -------------------------------- */
  {
    id: "fighter-vs-fighter",
    attackerRole: "fighter",
    victimRole: "fighter",
    title: "Clash of Blades",
    summary: "Two warriors meet head-on until the stronger strike breaks the guard.",
    attackerBeat: "Roars a battle cry and drives in with full weight behind the weapon.",
    victimReaction: "The defender braces and trades blows, guard ringing under the assault.",
    finisher: "One final empowered strike knocks the weapon wide and staggers the rival back.",
    impactShape: "slash",
    victimOutcome: "disarmed",
    cameraMove: "impact freeze on the crossed blades, then a fast recoil",
    intensity: 3,
  },
  {
    id: "fighter-vs-wise",
    attackerRole: "fighter",
    victimRole: "wise",
    title: "Shattered Ward",
    summary: "Raw strength breaks the scholar's ward before the spell can finish.",
    attackerBeat: "Charges straight through the first glyph, refusing to slow down.",
    victimReaction: "The wise begins a careful incantation, glowing pages rising to shield them.",
    finisher: "The charge smashes the half-formed ward and sends the spellbook spinning away.",
    impactShape: "shatter",
    victimOutcome: "shattered",
    cameraMove: "shoulder-cam through the shattering ward",
    intensity: 3,
  },
  {
    id: "fighter-vs-ruler",
    attackerRole: "fighter",
    victimRole: "ruler",
    title: "Crown Toppled",
    summary: "A direct charge drowns out the ruler's command and breaks the banner.",
    attackerBeat: "Leaps over the front rank, weapon raised against the standard.",
    victimReaction: "The ruler lifts a hand to command obedience as banners unfurl.",
    finisher: "The charge tears through the banner and forces the ruler to one knee.",
    impactShape: "shockwave",
    victimOutcome: "staggered",
    cameraMove: "low wide angle as the banner tears",
    intensity: 3,
  },
  {
    id: "fighter-vs-healer",
    attackerRole: "fighter",
    victimRole: "healer",
    title: "Momentum Over Remedy",
    summary: "Force overwhelms the remedy before it can take effect.",
    attackerBeat: "Closes the distance in a burst of unstoppable momentum.",
    victimReaction: "The healer raises a glowing remedy, calm hands already working.",
    finisher: "The blow shatters the flask mid-pour and sends the healer tumbling.",
    impactShape: "crack",
    victimOutcome: "overwhelmed",
    cameraMove: "fast push-in snapping to the shattered vial",
    intensity: 2,
  },

  /* --------------------------------- WISE --------------------------------- */
  {
    id: "wise-vs-fighter",
    attackerRole: "wise",
    victimRole: "fighter",
    title: "Redirected Charge",
    summary: "The fighter's charge is turned aside by a rune trap or illusion.",
    attackerBeat: "Draws a single precise glyph and waits with patient timing.",
    victimReaction: "The fighter lowers their shoulder and commits to a roaring charge.",
    finisher: "The trap snaps shut at the last step and the fighter's own momentum hurls them back.",
    impactShape: "sigil",
    victimOutcome: "trapped",
    cameraMove: "still frame on the glyph, then a whip-pan following the fighter",
    intensity: 2,
  },
  {
    id: "wise-vs-wise",
    attackerRole: "wise",
    victimRole: "wise",
    title: "Battle of Minds",
    summary: "A duel of intellect: one counter-spell, prophecy or riddle outsmarts the other.",
    attackerBeat: "Studies the opposing cast and begins a quiet counter-reading.",
    victimReaction: "The rival scholar answers with a layered spell and a confident smile.",
    finisher: "The counter-spell unravels the rival's formula from the inside out.",
    impactShape: "star",
    victimOutcome: "outwitted",
    cameraMove: "orbiting duel framing between two glowing diagrams",
    intensity: 2,
  },
  {
    id: "wise-vs-ruler",
    attackerRole: "wise",
    victimRole: "ruler",
    title: "Exposed Decree",
    summary: "A clever trick exposes or negates the ruler's decree.",
    attackerBeat: "Marks the weak clause in the ruler's decree and reads it aloud.",
    victimReaction: "The ruler issues a sweeping command, sure that none would dare answer.",
    finisher: "The decree's own words unravel into a binding glyph around the throne.",
    impactShape: "ring",
    victimOutcome: "silenced",
    cameraMove: "slow tilt from the decree down to the silenced crown",
    intensity: 2,
  },
  {
    id: "wise-vs-healer",
    attackerRole: "wise",
    victimRole: "healer",
    title: "Turned Remedy",
    summary: "The wise sees through the remedy and turns its own nature against it.",
    attackerBeat: "Identifies the active ingredient with one glance and adjusts the rune.",
    victimReaction: "The healer offers a careful remedy, measured and kind.",
    finisher: "The spell inverts the remedy's nature; its own cure becomes the undoing.",
    impactShape: "miasma",
    victimOutcome: "countered",
    cameraMove: "macro close-up on the changing colour of the remedy",
    intensity: 2,
  },

  /* -------------------------------- RULER --------------------------------- */
  {
    id: "ruler-vs-fighter",
    attackerRole: "ruler",
    victimRole: "fighter",
    title: "Commanded to Kneel",
    summary: "Authority commands the battlefield and subdues the fighter by decree.",
    attackerBeat: "Raises the scepter and speaks a single weighty command.",
    victimReaction: "The fighter snarls and tries to push through the pressure of the voice.",
    finisher: "The decree lands like a falling crown and forces the fighter to kneel.",
    impactShape: "crown",
    victimOutcome: "subdued",
    cameraMove: "high authoritative angle looking down on the bowed fighter",
    intensity: 3,
  },
  {
    id: "ruler-vs-wise",
    attackerRole: "ruler",
    victimRole: "wise",
    title: "Will Over Plan",
    summary: "The ruler's will overrides the scholar's careful plan.",
    attackerBeat: "Declares the scholar's plan forbidden before it can be spoken.",
    victimReaction: "The wise lifts a finger to explain the ten-step strategy.",
    finisher: "A wave of sovereign force scatters the notes and silences the plan.",
    impactShape: "shockwave",
    victimOutcome: "overwhelmed",
    cameraMove: "commanding low-angle push as pages scatter",
    intensity: 2,
  },
  {
    id: "ruler-vs-ruler",
    attackerRole: "ruler",
    victimRole: "ruler",
    title: "Contest of Crowns",
    summary: "A contest of sovereignty; the grander claim and stronger display win.",
    attackerBeat: "Lifts their crown-banner higher as light gathers around the throne.",
    victimReaction: "The rival monarch answers with an equally proud display of rule.",
    finisher: "The rival crown dims, its light drawn into the victor's grander sigil.",
    impactShape: "crown",
    victimOutcome: "outshone",
    cameraMove: "symmetrical duel framing, then a crown-level tilt to the victor",
    intensity: 3,
  },
  {
    id: "ruler-vs-healer",
    attackerRole: "ruler",
    victimRole: "healer",
    title: "Conscripted Aid",
    summary: "Command conscripts the healer or forbids their aid outright.",
    attackerBeat: "Issues a decree binding every gift to the throne's service.",
    victimReaction: "The healer reaches out with a remedy for the fallen.",
    finisher: "The command seals the healer's hands and turns their aid into a royal levy.",
    impactShape: "anvil",
    victimOutcome: "conscripted",
    cameraMove: "stately push-in with a sealing ring closing around the healer",
    intensity: 2,
  },

  /* -------------------------------- HEALER -------------------------------- */
  {
    id: "healer-vs-fighter",
    attackerRole: "healer",
    victimRole: "fighter",
    title: "Sapped Strength",
    summary: "A toxin, fatigue or precise pressure point drains the fighter's power.",
    attackerBeat: "Flicks a single precise drop toward the charging warrior.",
    victimReaction: "The fighter swings hard, already slowing as the toxin takes hold.",
    finisher: "The blade drops from numb fingers as the healer calmly steps past.",
    impactShape: "miasma",
    victimOutcome: "withered",
    cameraMove: "slow-motion drop of the weapon, then a calm side-step",
    intensity: 2,
  },
  {
    id: "healer-vs-wise",
    attackerRole: "healer",
    victimRole: "wise",
    title: "Bitter Antidote",
    summary: "Practical knowledge and a counter-ingredient break the wise's scheme.",
    attackerBeat: "Grinds the exact counter-herb into the air between them.",
    victimReaction: "The wise completes an elaborate scheme with confident precision.",
    finisher: "The counter-ingredient curdles the scheme and leaves the scholar coughing.",
    impactShape: "petals",
    victimOutcome: "outcrafted",
    cameraMove: "close-up on the curdling reaction, then a soft pull-back",
    intensity: 2,
  },
  {
    id: "healer-vs-ruler",
    attackerRole: "healer",
    victimRole: "ruler",
    title: "Uncommandable Decay",
    summary: "The ruler's power is undone by life, decay or the people's remedy.",
    attackerBeat: "Lets a single seed of decay fall toward the throne.",
    victimReaction: "The ruler commands the ailment to stop — and it does not.",
    finisher: "Roots and blossoms pull the crown down into the living earth.",
    impactShape: "roots",
    victimOutcome: "withered",
    cameraMove: "tilt down as the throne sinks under roots",
    intensity: 3,
  },
  {
    id: "healer-vs-healer",
    attackerRole: "healer",
    victimRole: "healer",
    title: "Remedy vs Venom",
    summary: "A duel of remedies and poisons; the more potent craft prevails.",
    attackerBeat: "Uncorks a carefully layered draught and lets it breathe.",
    victimReaction: "The rival healer answers with their own prized cure.",
    finisher: "The stronger craft overwhelms the weaker, turning the cure to vapour.",
    impactShape: "ring",
    victimOutcome: "drained",
    cameraMove: "intimate two-shot over the duelling flasks",
    intensity: 2,
  },
];

function matchupKey(attacker: CharacterRole, victim: CharacterRole): string {
  return `${attacker}-vs-${victim}`;
}

export const ROLE_MATCHUP_MATRIX: Readonly<
  Record<string, RoleMatchupProfile>
> = MATCHUPS.reduce<Record<string, RoleMatchupProfile>>((matrix, profile) => {
  matrix[matchupKey(profile.attackerRole, profile.victimRole)] = profile;
  return matrix;
}, {});

const FALLBACK_MATCHUP: RoleMatchupProfile = ROLE_MATCHUP_MATRIX["fighter-vs-fighter"];

/** Always returns a defined profile for any role pair. */
export function getMatchupProfile(
  attackerRole: CharacterRole,
  victimRole: CharacterRole,
): RoleMatchupProfile {
  const attacker = CHARACTER_ROLES.includes(attackerRole) ? attackerRole : "fighter";
  const victim = CHARACTER_ROLES.includes(victimRole) ? victimRole : "fighter";
  return (
    ROLE_MATCHUP_MATRIX[matchupKey(attacker, victim)] ?? FALLBACK_MATCHUP
  );
}

/** All 16 matrix entries in stable role order (for tests and docs). */
export const ALL_ROLE_MATCHUPS: readonly RoleMatchupProfile[] = MATCHUPS;

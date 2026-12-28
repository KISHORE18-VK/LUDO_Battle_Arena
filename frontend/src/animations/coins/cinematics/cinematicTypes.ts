/* Shared descriptor types for capture, salute and victory cinematics. */

import type { CharacterDefinition, CharacterRole } from "../characterRegistry";
import type {
  HouseCinematicIdentity,
  CharacterCinematicSignature,
} from "./houseCinematicIdentity";
import type { RoleMatchupProfile } from "./roleMatchup";
import type {
  SelectedDialogueLine,
  SelectedVictoryDeclaration,
} from "./captureDialogue";

export type CaptureCinematicKind = "OPPONENT" | "FRIENDLY_FIRE";

export interface CaptureCinematicDescriptor {
  readonly kind: "capture";
  readonly key: string;
  readonly eventSeq: number;
  readonly eventType: "TokenCaptured" | "FriendlyFireCapture";
  readonly friendly: boolean;
  readonly captureKind: CaptureCinematicKind;
  readonly capturer: CharacterDefinition;
  readonly victim: CharacterDefinition;
  readonly capturerTeamId: string;
  readonly victimTeamId: string;
  readonly capturerTeamName: string;
  readonly victimTeamName: string;
  readonly capturerTokenId: string | null;
  readonly victimTokenId: string | null;
  readonly cell: number | null;
  readonly fromProgress: number | null;
  readonly multiVictim: boolean;
  readonly line: SelectedDialogueLine;
  readonly matchup: RoleMatchupProfile;
  readonly house: HouseCinematicIdentity;
  readonly victimHouse: HouseCinematicIdentity;
  readonly signature: CharacterCinematicSignature;
  readonly victimSignature: CharacterCinematicSignature;
  readonly baseDurationMs: number;
}

export interface VictoryRoleParticipation {
  readonly role: CharacterRole;
  readonly character: CharacterDefinition;
  readonly line: SelectedDialogueLine;
  readonly signature: CharacterCinematicSignature;
}

export interface VictoryCinematicDescriptor {
  readonly kind: "victory";
  readonly key: string;
  readonly eventSeq: number;
  /** `champion` is the full four-role celebration; `podium` is a compact salute. */
  readonly tier: "champion" | "podium";
  readonly place: number;
  readonly teamId: string;
  readonly teamName: string;
  readonly house: HouseCinematicIdentity;
  readonly roles: readonly VictoryRoleParticipation[];
  readonly declaration: SelectedVictoryDeclaration;
  readonly sourceTypes: readonly string[];
  readonly baseDurationMs: number;
}

export type CinematicDescriptor =
  | CaptureCinematicDescriptor
  | VictoryCinematicDescriptor;

export const CINEMATIC_TIMING = {
  /** Long enough to read the attacker card, clash, defeat and spoken line. */
  captureMs: 3600,
  friendlyMs: 3400,
  multiCaptureMs: 3000,
  victoryMs: 4600,
  podiumMs: 1900,
  reducedCaptureMs: 2000,
  reducedVictoryMs: 3400,
  reducedPodiumMs: 1700,
  /** Pause between queued cinematics handled by the director. */
  transitionGapMs: 140,
} as const;

export function cinematicDurationMs(
  descriptor: CinematicDescriptor,
  reducedMotion = false,
): number {
  if (descriptor.kind === "capture") {
    const base = descriptor.friendly
      ? CINEMATIC_TIMING.friendlyMs
      : descriptor.multiVictim
        ? CINEMATIC_TIMING.multiCaptureMs
        : CINEMATIC_TIMING.captureMs;
    return reducedMotion ? CINEMATIC_TIMING.reducedCaptureMs : base;
  }
  if (descriptor.tier === "podium") {
    return reducedMotion
      ? CINEMATIC_TIMING.reducedPodiumMs
      : CINEMATIC_TIMING.podiumMs;
  }
  return reducedMotion
    ? CINEMATIC_TIMING.reducedVictoryMs
    : CINEMATIC_TIMING.victoryMs;
}

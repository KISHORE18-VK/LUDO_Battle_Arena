/* Pure resolver turning authoritative EventView[] snapshots into cinematic
 * descriptors. Presentation only: no state or event is mutated.
 *
 * Drives everything from existing engine events:
 *  - TokenCaptured       → opponent capture descriptor
 *  - FriendlyFireCapture → friendly-fire descriptor (betrayal / rebuke tone)
 *  - TeamCompleted (1st) / TeamPlaced (1st) / MatchFinished (winner)
 *                        → one champion victory descriptor per winner
 *  - TeamCompleted / TeamPlaced (place >= 2) → compact podium salute
 *
 * Legacy payload keys are accepted (`team_id` fallback for the victim team,
 * `token_index`/`token_id` fallbacks, token indices derived from the
 * `:token:N` id suffix). */

import type { EventView, HouseId, PlacementRecord } from "@/types";
import {
  CHARACTER_ROLES,
  HOUSE_CHARACTERS,
  characterForToken,
  houseIdForIndex,
  type CharacterDefinition,
  type CharacterRole,
} from "../characterRegistry";
import { HOUSE_BY_ID } from "@/game/board";
import {
  cinematicIdentityForHouse,
  cinematicSignatureFor,
  HOUSE_CINEMATIC_IDENTITIES,
} from "./houseCinematicIdentity";
import {
  getMatchupProfile,
  type RoleMatchupProfile,
} from "./roleMatchup";
import {
  selectCaptureLine,
  selectVictoryDeclaration,
  selectVictoryLine,
} from "./captureDialogue";
import {
  CINEMATIC_TIMING,
  type CaptureCinematicDescriptor,
  type CinematicDescriptor,
  type VictoryCinematicDescriptor,
  type VictoryRoleParticipation,
} from "./cinematicTypes";

export const CAPTURE_EVENT_TYPES = ["TokenCaptured", "FriendlyFireCapture"] as const;
export const VICTORY_EVENT_TYPES = [
  "TeamCompleted",
  "TeamPlaced",
  "MatchFinished",
] as const;

export interface CinematicTeamLike {
  readonly id: string;
  readonly name?: string;
  readonly house_index?: number;
  readonly house_id?: string;
  readonly house_name?: string;
}

export interface ResolveCinematicsInput {
  readonly events: readonly EventView[];
  readonly teams?: readonly CinematicTeamLike[];
  readonly matchId?: string | null;
  /** Include compact podium salutes for places >= 2 (default true). */
  readonly includePodium?: boolean;
}

interface ResolvedTeam {
  readonly id: string;
  readonly name: string;
  readonly houseId: HouseId;
  readonly houseIndex: number;
}

type TeamMap = ReadonlyMap<string, ResolvedTeam>;

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function validHouseId(value: unknown): HouseId | null {
  return typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(HOUSE_CINEMATIC_IDENTITIES, value)
    ? (value as HouseId)
    : null;
}

function normalizeHouseIndex(value: unknown): number | null {
  const numeric = asFiniteNumber(value);
  if (numeric === null) return null;
  const truncated = Math.trunc(numeric);
  const house = HOUSE_BY_ID[houseIdForIndex(truncated)];
  return house ? (truncated % 6 + 6) % 6 : null;
}

function houseIndexForHouseId(houseId: HouseId): number {
  const info = HOUSE_BY_ID[houseId];
  return typeof info?.index === "number" ? info.index : 0;
}

/**
 * Derive the token index from an id ending in `:token:N` (also tolerates
 * `token:N` / `token_N` for legacy fixtures). Returns null when absent.
 */
export function tokenIndexFromTokenId(tokenId: unknown): number | null {
  if (typeof tokenId !== "string") return null;
  const match = /(?::token:|token[:_-]?)(\d+)$/i.exec(tokenId.trim());
  if (!match) return null;
  const value = Number(match[1]);
  // Tokens are fixed to indices 0..3; reject overflow / out-of-range suffixes.
  return Number.isInteger(value) && value >= 0 && value <= 3 ? value : null;
}

function resolveHouseFromPayload(
  payload: Record<string, unknown>,
  keys: readonly string[],
): HouseId | null {
  for (const key of keys) {
    const direct = validHouseId(payload[key]);
    if (direct) return direct;
    if (key.endsWith("house_index") || key === "house_index") {
      const index = normalizeHouseIndex(payload[key]);
      if (index !== null) return houseIdForIndex(index);
    }
  }
  return null;
}

function resolveTeam(
  teamId: string,
  teamMap: TeamMap,
  payload: Record<string, unknown>,
  houseKeys: readonly string[],
  nameKeys: readonly string[],
): ResolvedTeam {
  const known = teamMap.get(teamId);
  const payloadHouseId = resolveHouseFromPayload(payload, houseKeys);
  if (known) {
    const houseId = payloadHouseId ?? known.houseId;
    const identity = cinematicIdentityForHouse(houseId);
    return {
      id: teamId,
      name: known.name || identity.name,
      houseId,
      houseIndex: houseIndexForHouseId(houseId),
    };
  }
  const houseId = payloadHouseId ?? "VALKYRIE";
  const identity = cinematicIdentityForHouse(houseId);
  let payloadName: string | null = null;
  for (const key of nameKeys) {
    payloadName = asString(payload[key]);
    if (payloadName) break;
  }
  return {
    id: teamId,
    name: payloadName ?? identity.name,
    houseId,
    houseIndex: houseIndexForHouseId(houseId),
  };
}

function resolveTeamMap(teams: readonly CinematicTeamLike[] | undefined): TeamMap {
  const map = new Map<string, ResolvedTeam>();
  for (const team of teams ?? []) {
    if (!team || typeof team.id !== "string") continue;
    const valid = validHouseId(team.house_id);
    const index = normalizeHouseIndex(team.house_index);
    const houseId = valid ?? (index !== null ? houseIdForIndex(index) : "VALKYRIE");
    const identity = cinematicIdentityForHouse(houseId);
    map.set(team.id, {
      id: team.id,
      name: (typeof team.name === "string" && team.name.trim()) || identity.name,
      houseId,
      houseIndex: houseIndexForHouseId(houseId),
    });
  }
  return map;
}

function characterFor(houseId: HouseId, tokenIndex: number): CharacterDefinition {
  return characterForToken(houseId, tokenIndex);
}

interface TokenIndexRead {
  readonly index: number;
  readonly explicit: boolean;
}

function readTokenIndex(
  explicitIndex: unknown,
  tokenId: unknown,
  fallbackIndex: unknown = undefined,
): TokenIndexRead {
  const explicit = asFiniteNumber(explicitIndex);
  if (explicit !== null) {
    return { index: Math.max(0, Math.trunc(explicit)), explicit: true };
  }
  const fromId = tokenIndexFromTokenId(tokenId);
  if (fromId !== null) {
    return { index: Math.max(0, fromId), explicit: true };
  }
  const fallback = asFiniteNumber(fallbackIndex);
  if (fallback !== null) {
    return { index: Math.max(0, Math.trunc(fallback)), explicit: false };
  }
  return { index: 0, explicit: false };
}

/* --------------------------- capture resolution --------------------------- */

function resolveCaptureTeamIds(
  payload: Record<string, unknown>,
  friendly: boolean,
): { victimTeamId: string; capturerTeamId: string } {
  const victimTeamId =
    asString(payload.captured_team_id) ??
    asString(payload.team_id) ??
    asString(payload.victim_team_id) ??
    "";
  const capturerTeamId =
    asString(payload.captured_by_team_id) ??
    (friendly ? victimTeamId : asString(payload.team_id) ?? victimTeamId) ??
    "";
  return { victimTeamId, capturerTeamId };
}

function captureDurationMs(friendly: boolean, multiVictim: boolean): number {
  if (friendly) return CINEMATIC_TIMING.friendlyMs;
  return multiVictim
    ? CINEMATIC_TIMING.multiCaptureMs
    : CINEMATIC_TIMING.captureMs;
}

export interface ResolveCaptureOptions {
  readonly seq: number;
  readonly eventType: "TokenCaptured" | "FriendlyFireCapture";
  readonly payload: Record<string, unknown>;
  readonly teams?: readonly CinematicTeamLike[];
  readonly matchId?: string | null;
  readonly multiVictim?: boolean;
}

export function resolveCaptureDescriptor(
  options: ResolveCaptureOptions,
): CaptureCinematicDescriptor {
  const { seq, eventType, payload } = options;
  const friendly = eventType === "FriendlyFireCapture";
  const teamMap = resolveTeamMap(options.teams);
  const { victimTeamId, capturerTeamId } = resolveCaptureTeamIds(payload, friendly);

  const victimTeam = resolveTeam(
    victimTeamId,
    teamMap,
    payload,
    ["captured_house_id", "captured_house_index", "house_id", "house_index"],
    ["captured_team_name", "team_name"],
  );
  const capturerTeam = resolveTeam(
    capturerTeamId,
    teamMap,
    payload,
    ["captured_by_house_id", "captured_by_house_index", "house_id", "house_index"],
    ["captured_by_team_name", "team_name"],
  );

  const victimTokenId = asString(payload.captured_token_id) ?? asString(payload.token_id);
  const capturerTokenId = asString(payload.captured_by_token_id);
  const victimIndex = readTokenIndex(
    payload.captured_token_index ?? payload.token_index,
    victimTokenId,
  );
  const capturerIndex = readTokenIndex(
    payload.captured_by_token_index,
    payload.captured_by_token_id,
  );

  const capturer = characterFor(capturerTeam.houseId, capturerIndex.index);
  const victim = characterFor(victimTeam.houseId, victimIndex.index);
  const multiVictim = options.multiVictim === true;
  const cell = asFiniteNumber(payload.cell);
  const fromProgress = asFiniteNumber(payload.from_progress);

  const house = cinematicIdentityForHouse(capturer.houseId);
  const victimHouse = cinematicIdentityForHouse(victim.houseId);
  const matchup: RoleMatchupProfile = getMatchupProfile(capturer.role, victim.role);

  const line = selectCaptureLine({
    houseId: capturer.houseId,
    role: capturer.role,
    kind: friendly ? "friendly" : "capture",
    victimRole: victim.role,
    victimHouseId: victim.houseId,
    seq,
    vars: {
      house: house.name,
      victim: victim.displayName,
      victimHouse: victimHouse.name,
      victimRole: victim.roleLabel,
      capturer: capturer.displayName,
    },
  });

  const matchId = options.matchId ?? "match";
  return {
    kind: "capture",
    key: `capture:${matchId}:${seq}`,
    eventSeq: seq,
    eventType,
    friendly,
    captureKind: friendly ? "FRIENDLY_FIRE" : "OPPONENT",
    capturer,
    victim,
    capturerTeamId: capturerTeamId || capturerTeam.id,
    victimTeamId: victimTeamId || victimTeam.id,
    capturerTeamName: capturerTeam.name,
    victimTeamName: victimTeam.name,
    capturerTokenId,
    victimTokenId,
    cell,
    fromProgress,
    multiVictim,
    line,
    matchup,
    house,
    victimHouse,
    signature: cinematicSignatureFor(capturer.houseId, capturer.role),
    victimSignature: cinematicSignatureFor(victim.houseId, victim.role),
    baseDurationMs: captureDurationMs(friendly, multiVictim),
  };
}

/* --------------------------- victory resolution --------------------------- */

interface VictorySeed {
  teamId: string;
  place: number;
  tier: "champion" | "podium";
  firstSeq: number;
  sourceTypes: string[];
  houseIdHint: HouseId | null;
  teamNameHint: string | null;
}

function victoryTeamInfo(
  teamId: string,
  teamMap: TeamMap,
  payload: Record<string, unknown>,
): { team: ResolvedTeam; house: ReturnType<typeof cinematicIdentityForHouse> } {
  const payloadHouseId = resolveHouseFromPayload(payload, [
    "house_id",
    "house_index",
    "team_house_id",
    "team_house_index",
  ]);
  const known = teamMap.get(teamId);
  const houseId = payloadHouseId ?? known?.houseId ?? "VALKYRIE";
  const identity = cinematicIdentityForHouse(houseId);
  const teamName =
    known?.name ??
    asString(payload.team_name) ??
    identity.name;
  return {
    team: {
      id: teamId,
      name: teamName,
      houseId,
      houseIndex: houseIndexForHouseId(houseId),
    },
    house: identity,
  };
}

function buildVictoryRoleParticipations(
  houseId: HouseId,
  seq: number,
  houseName: string,
  teamName: string,
): readonly VictoryRoleParticipation[] {
  return CHARACTER_ROLES.map((role) => {
    const character = HOUSE_CHARACTERS[houseId][role];
    const signature = cinematicSignatureFor(houseId, role);
    const line = selectVictoryLine({
      houseId,
      role,
      seq,
      vars: {
        house: houseName,
        team: teamName,
        role: character.roleLabel,
        capturer: character.displayName,
      },
    });
    return { role, character, line, signature };
  });
}

function resolveVictoryDescriptor(
  seed: VictorySeed,
  teams: readonly CinematicTeamLike[] | undefined,
  matchId: string,
): VictoryCinematicDescriptor | null {
  const teamMap = resolveTeamMap(teams);
  const payload: Record<string, unknown> = {};
  const { team, house } = victoryTeamInfo(seed.teamId, teamMap, payload);
  const houseId = house.houseId;
  if (!validHouseId(houseId)) return null;
  const place = seed.place;
  const tier = seed.tier;
  const declaration = selectVictoryDeclaration(houseId, {
    house: house.name,
    team: team.name,
    place: String(place),
  });
  const roles =
    tier === "champion"
      ? buildVictoryRoleParticipations(houseId, seed.firstSeq, house.name, team.name)
      : [];
  return {
    kind: "victory",
    key: `${tier === "champion" ? "victory" : "salute"}:${matchId}:${team.id}`,
    eventSeq: seed.firstSeq,
    tier,
    place,
    teamId: team.id,
    teamName: team.name,
    house,
    roles,
    declaration,
    sourceTypes: [...seed.sourceTypes],
    baseDurationMs:
      tier === "champion"
        ? CINEMATIC_TIMING.victoryMs
        : CINEMATIC_TIMING.podiumMs,
  };
}

/* ------------------------------ main resolver ----------------------------- */

const CAPTURE_SET: ReadonlySet<string> = new Set(CAPTURE_EVENT_TYPES);
const CAPTURE_SEGMENT_BOUNDARY: ReadonlySet<string> = new Set([
  "MatchStarted",
  "DiceRolled",
  "TurnStarted",
  "PlayerScheduled",
  "TokenExitedBase",
  "TokenMoved",
  "TokenEnteredHomeLane",
  "TokenFinished",
  "TeamCompleted",
  "TeamPlaced",
  "MatchFinished",
  "OpportunityEnded",
  "TurnForfeited",
]);

function eventOrder(a: EventView, b: EventView): number {
  const seqA = typeof a.seq === "number" && Number.isFinite(a.seq) ? a.seq : 0;
  const seqB = typeof b.seq === "number" && Number.isFinite(b.seq) ? b.seq : 0;
  return seqA - seqB;
}

function winnerFromMatchFinished(payload: Record<string, unknown>): string | null {
  const direct = asString(payload.winner_team_id);
  if (direct) return direct;
  const placements = payload.placements;
  if (Array.isArray(placements) && placements.length > 0) {
    const first = placements[0] as Partial<PlacementRecord> | null;
    if (first && asFiniteNumber(first.place) === 1) {
      return asString(first.team_id);
    }
  }
  return null;
}

/**
 * Resolve every cinematic descriptor present in an event list, deduplicated:
 * one per capture seq, one champion victory per winning team (merging
 * TeamCompleted / TeamPlaced / MatchFinished), and one compact salute per
 * podium team/place. Descriptors are ordered by event sequence.
 */
export function resolveCinematics(
  input: ResolveCinematicsInput,
): CinematicDescriptor[] {
  const matchId = input.matchId ?? "match";
  const includePodium = input.includePodium !== false;
  const events = [...(input.events ?? [])].sort(eventOrder);
  const teamMap = resolveTeamMap(input.teams);

  // Count captures per movement segment so multi-captures can be snappier.
  const captureSegmentBySeq = new Map<number, number>();
  const captureCountBySegment = new Map<number, number>();
  let segment = 0;
  for (const event of events) {
    if (CAPTURE_SEGMENT_BOUNDARY.has(event.type)) segment += 1;
    if (CAPTURE_SET.has(event.type) && typeof event.seq === "number") {
      captureSegmentBySeq.set(event.seq, segment);
      captureCountBySegment.set(segment, (captureCountBySegment.get(segment) ?? 0) + 1);
    }
  }

  const descriptors: CinematicDescriptor[] = [];
  const seenSeqs = new Set<number>();
  const seenCaptureSeqs = new Set<number>();
  const victorySeeds = new Map<string, VictorySeed>();
  const podiumSeeds = new Map<string, VictorySeed>();

  const upsertSeed = (
    map: Map<string, VictorySeed>,
    key: string,
    seed: VictorySeed,
  ) => {
    const existing = map.get(key);
    if (!existing) {
      map.set(key, seed);
      return;
    }
    if (seed.firstSeq < existing.firstSeq) existing.firstSeq = seed.firstSeq;
    for (const type of seed.sourceTypes) {
      if (!existing.sourceTypes.includes(type)) existing.sourceTypes.push(type);
    }
  };

  for (const event of events) {
    if (!event || typeof event.type !== "string") continue;
    const seq = asFiniteNumber(event.seq);
    if (seq === null) continue;
    // Never emit two descriptors for the same malformed duplicate seq.
    if (seenSeqs.has(seq)) continue;
    const payload = (event.payload ?? {}) as Record<string, unknown>;

    if (CAPTURE_SET.has(event.type)) {
      seenSeqs.add(seq);
      if (seenCaptureSeqs.has(seq)) continue;
      seenCaptureSeqs.add(seq);
      const segmentId = captureSegmentBySeq.get(seq) ?? 0;
      const multiVictim = (captureCountBySegment.get(segmentId) ?? 1) > 1;
      descriptors.push(
        resolveCaptureDescriptor({
          seq,
          eventType: event.type as "TokenCaptured" | "FriendlyFireCapture",
          payload,
          teams: input.teams,
          matchId,
          multiVictim,
        }),
      );
      continue;
    }

    if (event.type === "TeamCompleted" || event.type === "TeamPlaced") {
      const teamId = asString(payload.team_id);
      const placeRaw = asFiniteNumber(payload.place);
      if (!teamId || placeRaw === null) continue;
      const place = Math.trunc(placeRaw);
      if (place < 1) continue;
      seenSeqs.add(seq);
      if (place === 1) {
        const key = `champion:${teamId}`;
        upsertSeed(victorySeeds, key, {
          teamId,
          place: 1,
          tier: "champion",
          firstSeq: seq,
          sourceTypes: [event.type],
          houseIdHint: resolveHouseFromPayload(payload, [
            "house_id",
            "house_index",
            "team_house_id",
            "team_house_index",
          ]),
          teamNameHint: asString(payload.team_name),
        });
      } else if (includePodium) {
        const key = `podium:${teamId}:${place}`;
        upsertSeed(podiumSeeds, key, {
          teamId,
          place,
          tier: "podium",
          firstSeq: seq,
          sourceTypes: [event.type],
          houseIdHint: resolveHouseFromPayload(payload, [
            "house_id",
            "house_index",
            "team_house_id",
            "team_house_index",
          ]),
          teamNameHint: asString(payload.team_name),
        });
      }
      continue;
    }

    if (event.type === "MatchFinished") {
      const winnerTeamId = winnerFromMatchFinished(payload);
      if (!winnerTeamId) continue;
      seenSeqs.add(seq);
      const key = `champion:${winnerTeamId}`;
      upsertSeed(victorySeeds, key, {
        teamId: winnerTeamId,
        place: 1,
        tier: "champion",
        firstSeq: seq,
        sourceTypes: ["MatchFinished"],
        houseIdHint: null,
        teamNameHint: null,
      });
    }
  }

  const victoryDescriptors: VictoryCinematicDescriptor[] = [];
  for (const seed of victorySeeds.values()) {
    const descriptor = resolveVictoryDescriptor(seed, input.teams, matchId);
    if (!descriptor) continue;
    // A payload hint (house_index/team_name) can enrich a team missing from the
    // snapshot lookup; when the lookup already knew the team the seed matches.
    const hasKnownTeam = teamMap.has(seed.teamId);
    if (!hasKnownTeam && (seed.houseIdHint || seed.teamNameHint)) {
      const hintedHouseId = seed.houseIdHint ?? descriptor.house.houseId;
      const identity = cinematicIdentityForHouse(hintedHouseId);
      const teamName = seed.teamNameHint ?? identity.name;
      const enrichedHouseId = identity.houseId;
      const roles = buildVictoryRoleParticipations(
        enrichedHouseId,
        descriptor.eventSeq,
        identity.name,
        teamName,
      );
      victoryDescriptors.push({
        ...descriptor,
        teamName,
        house: identity,
        roles,
        declaration: selectVictoryDeclaration(enrichedHouseId, {
          house: identity.name,
          team: teamName,
          place: "1",
        }),
      });
    } else {
      victoryDescriptors.push(descriptor);
    }
  }

  const podiumDescriptors: VictoryCinematicDescriptor[] = [];
  if (includePodium) {
    for (const seed of podiumSeeds.values()) {
      const descriptor = resolveVictoryDescriptor(seed, input.teams, matchId);
      if (!descriptor) continue;
      const hasKnownTeam = teamMap.has(seed.teamId);
      if (!hasKnownTeam && (seed.houseIdHint || seed.teamNameHint)) {
        const identity = cinematicIdentityForHouse(
          seed.houseIdHint ?? descriptor.house.houseId,
        );
        const teamName = seed.teamNameHint ?? identity.name;
        podiumDescriptors.push({
          ...descriptor,
          teamName,
          house: identity,
          declaration: selectVictoryDeclaration(identity.houseId, {
            house: identity.name,
            team: teamName,
            place: String(seed.place),
          }),
        });
      } else {
        podiumDescriptors.push(descriptor);
      }
    }
  }

  const all = [...descriptors, ...victoryDescriptors, ...podiumDescriptors];
  const kindOrder = (descriptor: CinematicDescriptor): number =>
    descriptor.kind === "capture"
      ? 0
      : descriptor.tier === "champion"
        ? 1
        : 2;
  all.sort((a, b) => a.eventSeq - b.eventSeq || kindOrder(a) - kindOrder(b));
  return all;
}

/** Highest finite event sequence in a batch (used for resync baselines). */
export function latestEventSeq(events: readonly EventView[] | undefined): number {
  let max = -1;
  for (const event of events ?? []) {
    if (typeof event.seq === "number" && Number.isFinite(event.seq) && event.seq > max) {
      max = event.seq;
    }
  }
  return max;
}

/** True when an event can start a cinematic. */
export function isCinematicEvent(event: EventView): boolean {
  return (
    CAPTURE_SET.has(event.type) ||
    event.type === "TeamCompleted" ||
    event.type === "TeamPlaced" ||
    event.type === "MatchFinished"
  );
}

/* ------------------------- preview / QA descriptor helpers ---------------- */

let previewCounter = 0;

function nextPreviewId(): number {
  previewCounter += 1;
  return 100_000 + previewCounter;
}

export interface PreviewCaptureOptions {
  readonly friendly?: boolean;
  readonly capturerHouseId?: HouseId;
  readonly capturerRole?: CharacterRole;
  readonly victimHouseId?: HouseId;
  readonly victimRole?: CharacterRole;
  readonly multiVictim?: boolean;
  readonly cell?: number;
  readonly seq?: number;
}

/** Deterministic synthetic capture descriptor for dev preview / component tests. */
export function buildPreviewCaptureDescriptor(
  options: PreviewCaptureOptions = {},
): CaptureCinematicDescriptor {
  const capturerHouseId = validHouseId(options.capturerHouseId) ?? "VALKYRIE";
  const friendly = options.friendly === true;
  const victimHouseId = friendly
    ? capturerHouseId
    : validHouseId(options.victimHouseId) ?? "DRAKONIS";
  const capturerRole = options.capturerRole ?? "fighter";
  const victimRole = options.victimRole ?? "wise";
  const capturerIndex = Math.max(0, CHARACTER_ROLES.indexOf(capturerRole));
  const victimIndex = Math.max(0, CHARACTER_ROLES.indexOf(victimRole));
  const seq = options.seq ?? nextPreviewId();
  const capturerHouse = cinematicIdentityForHouse(capturerHouseId);
  const victimHouse = cinematicIdentityForHouse(victimHouseId);
  const capturerTeamId = "preview-capturer";
  const victimTeamId = friendly ? capturerTeamId : "preview-victim";
  const teams: CinematicTeamLike[] = [
    {
      id: capturerTeamId,
      name: capturerHouse.name,
      house_id: capturerHouseId,
      house_index: houseIndexForHouseId(capturerHouseId),
    },
    ...(friendly
      ? []
      : [
          {
            id: victimTeamId,
            name: victimHouse.name,
            house_id: victimHouseId,
            house_index: houseIndexForHouseId(victimHouseId),
          },
        ]),
  ];
  return resolveCaptureDescriptor({
    seq,
    eventType: friendly ? "FriendlyFireCapture" : "TokenCaptured",
    payload: {
      captured_team_id: victimTeamId,
      captured_token_id: `${victimTeamId}:token:${victimIndex}`,
      captured_token_index: victimIndex,
      captured_by_team_id: capturerTeamId,
      captured_by_token_id: `${capturerTeamId}:token:${capturerIndex}`,
      cell: options.cell ?? 30,
      from_progress: 12,
      kind: friendly ? "FRIENDLY_FIRE" : "OPPONENT",
    },
    teams,
    matchId: "preview",
    multiVictim: options.multiVictim === true,
  });
}

export interface PreviewVictoryOptions {
  readonly houseId?: HouseId;
  readonly teamName?: string;
  readonly place?: number;
}

/** Deterministic synthetic victory/salute descriptor for dev preview / tests. */
export function buildPreviewVictoryDescriptor(
  options: PreviewVictoryOptions = {},
): VictoryCinematicDescriptor {
  const houseId = validHouseId(options.houseId) ?? "VALKYRIE";
  const identity = cinematicIdentityForHouse(houseId);
  const place = options.place ?? 1;
  const teamId = "preview-honoree";
  const descriptors = resolveCinematics({
    events: [
      {
        seq: 1,
        type: "TeamPlaced",
        payload: {
          team_id: teamId,
          place,
          team_name: options.teamName ?? identity.name,
          house_id: houseId,
        },
      },
    ],
    teams: [
      {
        id: teamId,
        name: options.teamName ?? identity.name,
        house_id: houseId,
        house_index: houseIndexForHouseId(houseId),
      },
    ],
    matchId: `preview-victory-${nextPreviewId()}`,
  });
  const descriptor = descriptors.find(
    (candidate): candidate is VictoryCinematicDescriptor =>
      candidate.kind === "victory",
  );
  if (descriptor) return descriptor;
  // Defensive fallback: should be unreachable for a valid house id.
  const fallbackIdentity = cinematicIdentityForHouse(houseId);
  return {
    kind: "victory",
    key: `victory:preview-fallback:${houseId}`,
    eventSeq: 1,
    tier: place === 1 ? "champion" : "podium",
    place,
    teamId,
    teamName: options.teamName ?? fallbackIdentity.name,
    house: fallbackIdentity,
    roles:
      place === 1
        ? buildVictoryRoleParticipations(
            houseId,
            1,
            fallbackIdentity.name,
            options.teamName ?? fallbackIdentity.name,
          )
        : [],
    declaration: selectVictoryDeclaration(houseId, {
      house: fallbackIdentity.name,
      team: options.teamName ?? fallbackIdentity.name,
      place: String(place),
    }),
    sourceTypes: ["TeamPlaced"],
    baseDurationMs:
      place === 1 ? CINEMATIC_TIMING.victoryMs : CINEMATIC_TIMING.podiumMs,
  };
}

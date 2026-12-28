/* Capture & Victory Cinematics — pure data/trigger/format contract tests.
 *
 * Covers authored dialogue for all 24 characters, the 16 role-pairing matrix,
 * deterministic trigger resolution (current + legacy payloads, dedupe, podium,
 * multi-captures, victim-at-base staging) and battle-log quote integration. */

import { beforeEach, describe, expect, it } from "vitest";
import {
  CAPTURE_DIALOGUE,
  CHARACTER_CINEMATIC_SIGNATURES,
  CINEMATIC_TIMING,
  DIALOGUE_CONTEXTS,
  HOUSE_CINEMATIC_IDENTITIES,
  HOUSE_VICTORY_DECLARATIONS,
  ALL_ROLE_MATCHUPS,
  ROLE_MATCHUP_MATRIX,
  baseSlotPercent,
  buildCaptureParticles,
  buildPreviewCaptureDescriptor,
  buildPreviewVictoryDescriptor,
  buildVictoryParticles,
  captureCellPercent,
  cinematicDurationMs,
  cinematicIdentityForHouse,
  cinematicSignatureFor,
  dialogueLinesForCharacter,
  dialogueSpeakerFor,
  formatDialogueText,
  getMatchupProfile,
  hexToRgbTriplet,
  houseIdForCinematicHouse,
  houseIndexForHouseId,
  houseStyleVars,
  isCinematicEvent,
  latestEventSeq,
  resolveCaptureDescriptor,
  resolveCinematics,
  selectCaptureLine,
  selectFriendlyFireLine,
  selectVictoryDeclaration,
  selectVictoryLine,
  tokenIndexFromTokenId,
  type CaptureCinematicDescriptor,
  type CinematicTeamLike,
  type VictoryCinematicDescriptor,
} from "@/animations/coins/cinematics";
import {
  CHARACTER_ROLES,
  CHARACTER_ROLE_BY_TOKEN_INDEX,
  HOUSE_CHARACTERS,
  HOUSE_CHARACTERS as REGISTRY_HOUSE_CHARACTERS,
  characterForToken,
  characterForHouseIndex,
  roleForTokenIndex,
} from "@/animations/coins/characterRegistry";
import {
  createEventContext,
  describeEvent,
} from "@/game/format";
import {
  CINEMATIC_MUTE_STORAGE_KEY,
  playCaptureCue,
  playVictoryCue,
  readCinematicMuted,
  stopCinematicAudio,
  writeCinematicMuted,
} from "@/animations/coins/cinematics/cinematicAudio";
import type { EventView, HouseId, TeamView } from "@/types";

const HOUSE_IDS = Object.keys(HOUSE_CINEMATIC_IDENTITIES) as HouseId[];

const TEAMS: readonly CinematicTeamLike[] = [
  { id: "t-val", name: "Valkyrie", house_id: "VALKYRIE", house_index: 0 },
  { id: "t-dra", name: "Drakonis", house_id: "DRAKONIS", house_index: 1 },
  { id: "t-wol", name: "Northwolf", house_index: 2 },
  { id: "t-gro", name: "Eldergrove", house_id: "ELDERGROVE", house_index: 3 },
  { id: "t-arc", name: "Arcanum", house_id: "ARCANUM", house_index: 4 },
  { id: "t-iro", name: "Ironclad", house_id: "IRONCLAD", house_index: 5 },
];

function ev(
  seq: number,
  type: string,
  payload: Record<string, unknown> = {},
): EventView {
  return { seq, type, payload };
}

function captureEvent(
  seq: number,
  patch: Record<string, unknown> = {},
  type: "TokenCaptured" | "FriendlyFireCapture" = "TokenCaptured",
): EventView {
  return ev(seq, type, {
    captured_team_id: "t-dra",
    captured_token_id: "t-dra:token:1",
    captured_token_index: 1,
    captured_by_team_id: "t-val",
    captured_by_token_id: "t-val:token:0",
    cell: 17,
    from_progress: 17,
    kind: type === "FriendlyFireCapture" ? "FRIENDLY_FIRE" : "OPPONENT",
    ...patch,
  });
}

function wordCount(text: string): number {
  const withoutPlaceholders = text.replace(/\{[a-zA-Z0-9_]+\}/g, "house");
  return (withoutPlaceholders.match(/[A-Za-z0-9'’]+(?:-[A-Za-z0-9'’]+)*/g) ?? []).length;
}

function isOneSentence(text: string): boolean {
  const normalized = text.replace(/\{[a-zA-Z0-9_]+\}/g, "house").trim();
  if (!/[.!?]$/.test(normalized)) return false;
  // No sentence-ending punctuation followed by another sentence inside the line.
  if (/[.!?]\s+\S/.test(normalized.slice(0, -1))) return false;
  return true;
}

/* ------------------------------ dialogue --------------------------------- */

describe("cinematic dialogue dataset", () => {
  it("authors six contexts for all 24 characters (144 authored lines + 6 declarations)", () => {
    expect(HOUSE_IDS).toHaveLength(6);
    expect(CHARACTER_ROLES).toEqual(["fighter", "wise", "ruler", "healer"]);
    expect(DIALOGUE_CONTEXTS).toEqual([
      "victim:fighter",
      "victim:wise",
      "victim:ruler",
      "victim:healer",
      "friendly",
      "victory",
    ]);

    const ids = new Set<string>();
    let total = 0;
    for (const houseId of HOUSE_IDS) {
      for (const role of CHARACTER_ROLES) {
        const character = HOUSE_CHARACTERS[houseId][role];
        expect(character, `${houseId}/${role}`).toBeTruthy();
        const set = CAPTURE_DIALOGUE[houseId][role];
        for (const context of DIALOGUE_CONTEXTS) {
          const lines = set[context];
          expect(lines.length, `${character.id}/${context}`).toBeGreaterThanOrEqual(1);
          for (const line of lines) {
            total += 1;
            expect(line.id).toContain(character.id);
            expect(line.id).toContain(context.replace(":", "-"));
            expect(line.translationKey).toBe(`cinematics.dialogue.${line.id}`);
            expect(line.text.trim().length).toBeGreaterThan(0);
            expect(ids.has(line.id), `duplicate id ${line.id}`).toBe(false);
            ids.add(line.id);
          }
        }
        expect(dialogueLinesForCharacter(houseId, role)).toHaveLength(
          DIALOGUE_CONTEXTS.length,
        );
      }
    }
    expect(total).toBe(144);

    expect(Object.keys(HOUSE_VICTORY_DECLARATIONS)).toHaveLength(6);
    for (const houseId of HOUSE_IDS) {
      const declaration = HOUSE_VICTORY_DECLARATIONS[houseId];
      expect(declaration.houseId).toBe(houseId);
      expect(declaration.placeholders).toContain("house");
      const rendered = selectVictoryDeclaration(houseId, { house: "TestHouse" });
      expect(rendered.text).toContain("TestHouse");
      expect(rendered.text).not.toMatch(/[{}]/);
    }
  });

  it("keeps every line 2–10 words, one sentence, with resolved placeholders", () => {
    for (const houseId of HOUSE_IDS) {
      for (const role of CHARACTER_ROLES) {
        for (const context of DIALOGUE_CONTEXTS) {
          for (const line of CAPTURE_DIALOGUE[houseId][role][context]) {
            const count = wordCount(line.text);
            expect(count, `${line.id} = "${line.text}"`).toBeGreaterThanOrEqual(2);
            expect(count, `${line.id} = "${line.text}"`).toBeLessThanOrEqual(10);
            expect(isOneSentence(line.text), `${line.id} = "${line.text}"`).toBe(true);
            expect(line.text).not.toContain("\n");
            if (line.text.includes("{house}")) {
              expect(line.placeholders).toContain("house");
              const selected = selectVictoryLine({
                houseId,
                role,
                seq: 3,
              });
              expect(selected.text).not.toMatch(/[{}]/);
              expect(selected.text).toContain(HOUSE_CINEMATIC_IDENTITIES[houseId].name);
            }
          }
        }
      }
    }
    for (const houseId of HOUSE_IDS) {
      const text = HOUSE_VICTORY_DECLARATIONS[houseId].text;
      const count = wordCount(text);
      expect(count).toBeGreaterThanOrEqual(2);
      expect(count).toBeLessThanOrEqual(10);
      expect(isOneSentence(text)).toBe(true);
    }
  });

  it("gives each character and house distinct authored copy per context", () => {
    for (const role of CHARACTER_ROLES) {
      for (const context of DIALOGUE_CONTEXTS) {
        const texts = HOUSE_IDS.map(
          (houseId) => CAPTURE_DIALOGUE[houseId][role][context][0].text,
        );
        expect(new Set(texts).size, `${role}/${context}`).toBe(HOUSE_IDS.length);
      }
    }
    const declarations = HOUSE_IDS.map((id) => HOUSE_VICTORY_DECLARATIONS[id].text);
    expect(new Set(declarations).size).toBe(HOUSE_IDS.length);
  });

  it("selects lines deterministically without unseeded randomness", () => {
    for (const houseId of HOUSE_IDS) {
      for (const role of CHARACTER_ROLES) {
        for (const victimRole of CHARACTER_ROLES) {
          const input = {
            houseId,
            role,
            victimRole,
            seq: 17,
            vars: { house: "H" },
          } as const;
          const first = selectCaptureLine(input);
          const second = selectCaptureLine({ ...input });
          expect(second).toEqual(first);
          expect(first.context).toBe(`victim:${victimRole}`);
          expect(first.kind).toBe("capture");
          expect(first.text).toBe(
            formatDialogueText(CAPTURE_DIALOGUE[houseId][role][first.context][0].text, {
              house: "H",
            }),
          );
          expect(first.text).not.toMatch(/[{}]/);
          const speaker = dialogueSpeakerFor(houseId, role);
          expect(first.speaker).toEqual(speaker);
          expect(first.speaker.displayName).toBe(HOUSE_CHARACTERS[houseId][role].displayName);
          expect(first.speaker.houseName).toBe(HOUSE_CINEMATIC_IDENTITIES[houseId].name);
          expect(first.speaker.roleLabel).toBe(HOUSE_CHARACTERS[houseId][role].roleLabel);
        }

        const friendly = selectFriendlyFireLine({ houseId, role, seq: 5 });
        expect(friendly.context).toBe("friendly");
        expect(friendly.kind).toBe("friendly");
        expect(friendly.text).toBe(CAPTURE_DIALOGUE[houseId][role].friendly[0].text);
        // Friendly-fire tone is distinct from any opponent-capture line.
        for (const victimRole of CHARACTER_ROLES) {
          const captureText = CAPTURE_DIALOGUE[houseId][role][`victim:${victimRole}`][0].text;
          expect(friendly.text).not.toBe(captureText);
        }

        const victory = selectVictoryLine({ houseId, role, seq: 5 });
        expect(victory.context).toBe("victory");
        expect(victory.text).toBe(
          formatDialogueText(CAPTURE_DIALOGUE[houseId][role].victory[0].text, {
            house: HOUSE_CINEMATIC_IDENTITIES[houseId].name,
          }),
        );
      }
    }
  });

  it("formats placeholders safely", () => {
    expect(formatDialogueText("Glory to {house} from {team}", { house: "Valkyrie" })).toBe(
      "Glory to Valkyrie from ",
    );
    expect(formatDialogueText("No tokens here", {})).toBe("No tokens here");
    expect(
      selectVictoryLine({
        houseId: "VALKYRIE",
        role: "fighter",
        seq: 1,
        vars: { house: "Custom House" },
      }).text,
    ).toContain("Custom House");
  });

  it("falls back safely for invalid house/role inputs", () => {
    const line = selectCaptureLine({
      houseId: "NOT_A_HOUSE" as HouseId,
      role: "wizard" as never,
      seq: Number.NaN,
    });
    expect(line.speaker.houseName).toBe("Valkyrie");
    expect(line.context).toBe("victim:fighter");
    expect(houseIdForCinematicHouse("toString")).toBe("VALKYRIE");
    expect(houseIdForCinematicHouse("ARCANUM")).toBe("ARCANUM");
    expect(cinematicIdentityForHouse("bogus" as HouseId).houseId).toBe("VALKYRIE");
  });

  it("keeps character registry roles fixed as 0 fighter, 1 wise, 2 ruler, 3 healer", () => {
    expect(CHARACTER_ROLE_BY_TOKEN_INDEX).toEqual(["fighter", "wise", "ruler", "healer"]);
    for (const houseId of HOUSE_IDS) {
      for (let index = 0; index < 4; index += 1) {
        const role = CHARACTER_ROLES[index];
        expect(roleForTokenIndex(index)).toBe(role);
        expect(characterForToken(houseId, index)).toBe(HOUSE_CHARACTERS[houseId][role]);
      }
    }
    expect(HOUSE_CHARACTERS).toBe(REGISTRY_HOUSE_CHARACTERS);
    const house = TEAMS.find((team) => team.id === "t-wol")!;
    expect(characterForHouseIndex(house.house_index!, 3).role).toBe("healer");
  });
});

/* ---------------------------- role matchups ------------------------------ */

describe("role-vs-role matchup matrix", () => {
  it("defines exactly the 16 attacker/victim pairings with distinct choreography", () => {
    expect(ALL_ROLE_MATCHUPS).toHaveLength(16);
    const keys = Object.keys(ROLE_MATCHUP_MATRIX);
    expect(keys).toHaveLength(16);
    const ids = new Set<string>();
    const titles = new Set<string>();
    for (const attacker of CHARACTER_ROLES) {
      for (const victim of CHARACTER_ROLES) {
        const key = `${attacker}-vs-${victim}`;
        expect(keys).toContain(key);
        const profile = getMatchupProfile(attacker, victim);
        expect(ROLE_MATCHUP_MATRIX[key]).toBe(profile);
        expect(profile.attackerRole).toBe(attacker);
        expect(profile.victimRole).toBe(victim);
        expect(profile.id).toBe(key);
        expect(profile.title.trim().length).toBeGreaterThan(0);
        expect(profile.summary.trim().length).toBeGreaterThan(0);
        expect(profile.attackerBeat.trim().length).toBeGreaterThan(0);
        expect(profile.victimReaction.trim().length).toBeGreaterThan(0);
        expect(profile.finisher.trim().length).toBeGreaterThan(0);
        expect(profile.cameraMove.trim().length).toBeGreaterThan(0);
        expect(profile.impactShape.trim().length).toBeGreaterThan(0);
        expect(profile.victimOutcome.trim().length).toBeGreaterThan(0);
        expect(profile.intensity).toBeGreaterThanOrEqual(1);
        expect(profile.intensity).toBeLessThanOrEqual(3);
        expect(ids.has(profile.id)).toBe(false);
        expect(titles.has(profile.title)).toBe(false);
        ids.add(profile.id);
        titles.add(profile.title);
      }
    }
    expect(getMatchupProfile("unknown" as never, "bogus" as never).id).toBe(
      "fighter-vs-fighter",
    );
  });

  it("gives every character a signature with role prop and victory gesture", () => {
    const expectedProps = {
      fighter: "sword",
      wise: "tome",
      ruler: "crown",
      healer: "vial",
    } as const;
    const characterIds = new Set<string>();
    for (const houseId of HOUSE_IDS) {
      for (const role of CHARACTER_ROLES) {
        const signature = cinematicSignatureFor(houseId, role);
        expect(signature.characterId).toBe(HOUSE_CHARACTERS[houseId][role].id);
        expect(signature.houseId).toBe(houseId);
        expect(signature.role).toBe(role);
        expect(signature.prop).toBe(expectedProps[role]);
        expect(signature.verb.length).toBeGreaterThan(2);
        expect(signature.moveName.length).toBeGreaterThan(3);
        expect(signature.gesture.length).toBeGreaterThan(10);
        expect(signature.victoryGesture.length).toBeGreaterThan(10);
        expect(CHARACTER_CINEMATIC_SIGNATURES[houseId][role]).toBe(signature);
        characterIds.add(signature.characterId);
      }
    }
    expect(characterIds.size).toBe(24);
  });
});

/* ------------------------------- triggers -------------------------------- */

describe("token index derivation", () => {
  it("derives the token index from :token:N and legacy suffixes", () => {
    expect(tokenIndexFromTokenId("team_1:token:0")).toBe(0);
    expect(tokenIndexFromTokenId("team_1:token:3")).toBe(3);
    expect(tokenIndexFromTokenId("abc-token-2")).toBe(2);
    expect(tokenIndexFromTokenId("token_1")).toBe(1);
    expect(tokenIndexFromTokenId("no-index-here")).toBeNull();
    expect(tokenIndexFromTokenId("team:token:999999999999999999999")).toBeNull();
    expect(tokenIndexFromTokenId(null)).toBeNull();
    expect(tokenIndexFromTokenId(42)).toBeNull();
  });
});

describe("capture trigger resolution", () => {
  it("resolves a full opponent capture with house, role, matchup and line identity", () => {
    const descriptor = resolveCaptureDescriptor({
      seq: 31,
      eventType: "TokenCaptured",
      payload: {
        captured_team_id: "t-wol",
        captured_token_id: "t-wol:token:3",
        captured_by_team_id: "t-arc",
        captured_by_token_id: "t-arc:token:2",
        cell: 22,
        from_progress: 35,
        kind: "OPPONENT",
      },
      teams: TEAMS,
      matchId: "match-1",
    });
    expect(descriptor.kind).toBe("capture");
    expect(descriptor.friendly).toBe(false);
    expect(descriptor.captureKind).toBe("OPPONENT");
    expect(descriptor.eventType).toBe("TokenCaptured");
    expect(descriptor.key).toBe("capture:match-1:31");
    expect(descriptor.eventSeq).toBe(31);
    expect(descriptor.house.houseId).toBe("ARCANUM");
    expect(descriptor.victimHouse.houseId).toBe("NORTHWOLF");
    expect(descriptor.capturer.role).toBe("ruler");
    expect(descriptor.capturer.displayName).toBe("Queen Nyx Arcana");
    expect(descriptor.victim.role).toBe("healer");
    expect(descriptor.victim.displayName).toBe("Hakon Mossheart");
    // Indices derived from the `:token:N` suffix when explicit indexes are absent.
    expect(descriptor.capturer.tokenIndex).toBe(2);
    expect(descriptor.victim.tokenIndex).toBe(3);
    expect(descriptor.capturerTokenId).toBe("t-arc:token:2");
    expect(descriptor.victimTokenId).toBe("t-wol:token:3");
    expect(descriptor.capturerTeamName).toBe("Arcanum");
    expect(descriptor.victimTeamName).toBe("Northwolf");
    expect(descriptor.matchup.id).toBe("ruler-vs-healer");
    expect(descriptor.matchup.title).toBe("Conscripted Aid");
    expect(descriptor.cell).toBe(22);
    expect(descriptor.fromProgress).toBe(35);
    expect(descriptor.multiVictim).toBe(false);
    expect(descriptor.baseDurationMs).toBe(CINEMATIC_TIMING.captureMs);
    expect(cinematicDurationMs(descriptor)).toBe(CINEMATIC_TIMING.captureMs);
  expect(cinematicDurationMs(descriptor)).toBeGreaterThanOrEqual(3000);
  expect(cinematicDurationMs(descriptor)).toBeLessThanOrEqual(4000);
    expect(descriptor.line.speaker.displayName).toBe("Queen Nyx Arcana");
    expect(descriptor.line.speaker.houseName).toBe("Arcanum");
    expect(descriptor.line.speaker.roleLabel).toBe("Ruler");
    expect(descriptor.line.context).toBe("victim:healer");
    expect(descriptor.line.text).toBe(
      CAPTURE_DIALOGUE.ARCANUM.ruler["victim:healer"][0].text,
    );
    expect(descriptor.line.text).not.toMatch(/[{}]/);
    expect(descriptor.signature.characterId).toBe("arcanum-ruler");
    expect(descriptor.victimSignature.characterId).toBe("northwolf-healer");
  });

  it("supports legacy payload keys and explicit token indexes", () => {
    const legacy = resolveCaptureDescriptor({
      seq: 3,
      eventType: "TokenCaptured",
      payload: {
        team_id: "t-dra",
        captured_by_team_id: "t-val",
        cell: 9,
      },
      teams: TEAMS,
      matchId: "match-legacy",
    });
    expect(legacy.victimTeamId).toBe("t-dra");
    expect(legacy.house.houseId).toBe("VALKYRIE");
    expect(legacy.victimHouse.houseId).toBe("DRAKONIS");
    expect(legacy.capturer.role).toBe("fighter");
    expect(legacy.victim.role).toBe("fighter");
    expect(legacy.captureKind).toBe("OPPONENT");
    expect(legacy.cell).toBe(9);
    expect(legacy.capturerTokenId).toBeNull();
    expect(legacy.victimTokenId).toBeNull();

    const legacyTokens = resolveCaptureDescriptor({
      seq: 4,
      eventType: "TokenCaptured",
      payload: {
        team_id: "t-gro",
        captured_by_team_id: "t-iro",
        token_index: 3,
        token_id: "t-gro:token:1",
        captured_by_token_id: "t-iro:token:2:extra",
        cell: 44,
      },
      teams: TEAMS,
      matchId: "match-legacy",
    });
    expect(legacyTokens.victim.tokenIndex).toBe(3); // explicit token_index wins
    expect(legacyTokens.capturer.tokenIndex).toBe(0); // unparseable suffix falls back
    expect(legacyTokens.house.houseId).toBe("IRONCLAD");
    expect(legacyTokens.victimHouse.houseId).toBe("ELDERGROVE");

    const explicit = resolveCaptureDescriptor({
      seq: 5,
      eventType: "TokenCaptured",
      payload: {
        captured_team_id: "t-gro",
        captured_by_team_id: "t-iro",
        captured_token_index: 2,
        captured_by_token_index: 1,
        captured_token_id: "t-gro:token:3",
        captured_by_token_id: "t-iro:token:3",
        cell: 50,
      },
      teams: TEAMS,
    });
    expect(explicit.victim.tokenIndex).toBe(2);
    expect(explicit.capturer.tokenIndex).toBe(1);
    expect(explicit.victim.role).toBe("ruler");
    expect(explicit.capturer.role).toBe("wise");
  });

  it("resolves house identity from payload hints when teams are absent", () => {
    const descriptor = resolveCaptureDescriptor({
      seq: 7,
      eventType: "TokenCaptured",
      payload: {
        captured_team_id: "ghost-victim",
        captured_by_team_id: "ghost-hunter",
        captured_token_index: 1,
        captured_by_token_index: 2,
        captured_by_house_index: 5,
        captured_house_index: 4,
        cell: 30,
      },
    });
    expect(descriptor.house.houseId).toBe("IRONCLAD");
    expect(descriptor.victimHouse.houseId).toBe("ARCANUM");
    expect(descriptor.capturer.role).toBe("ruler");
    expect(descriptor.victim.role).toBe("wise");
    expect(descriptor.house.palette.primary).toBe("#ef7d1a");
    expect(descriptor.victimHouse.palette.primary).toBe("#8e44ad");
  });

  it("uses the friendly-fire pipeline with a distinct tone and line set", () => {
    const descriptor = resolveCaptureDescriptor({
      seq: 12,
      eventType: "FriendlyFireCapture",
      payload: {
        captured_team_id: "t-val",
        captured_token_id: "t-val:token:2",
        captured_by_team_id: "t-val",
        captured_by_token_id: "t-val:token:1",
        cell: 26,
        kind: "FRIENDLY_FIRE",
      },
      teams: TEAMS,
      matchId: "match-1",
    });
    expect(descriptor.friendly).toBe(true);
    expect(descriptor.captureKind).toBe("FRIENDLY_FIRE");
    expect(descriptor.eventType).toBe("FriendlyFireCapture");
    expect(descriptor.house.houseId).toBe("VALKYRIE");
    expect(descriptor.victimHouse.houseId).toBe("VALKYRIE");
    expect(descriptor.capturer.displayName).toBe("Runa Rune-Sage");
    expect(descriptor.capturer.role).toBe("wise");
    expect(descriptor.victim.displayName).toBe("Queen Astrid Stormqueen");
    expect(descriptor.victim.role).toBe("ruler");
    expect(descriptor.matchup.id).toBe("wise-vs-ruler");
    expect(descriptor.line.context).toBe("friendly");
    expect(descriptor.line.text).toBe(CAPTURE_DIALOGUE.VALKYRIE.wise.friendly[0].text);
    expect(descriptor.line.text).not.toBe(
      CAPTURE_DIALOGUE.VALKYRIE.wise["victim:ruler"][0].text,
    );
    expect(descriptor.baseDurationMs).toBe(CINEMATIC_TIMING.friendlyMs);
    expect(cinematicDurationMs(descriptor)).toBe(CINEMATIC_TIMING.friendlyMs);
    expect(cinematicDurationMs(descriptor, true)).toBe(
      CINEMATIC_TIMING.reducedCaptureMs,
    );
  });

  it("keeps the authoritative capture cell for a victim already at BASE", () => {
    const descriptor = resolveCaptureDescriptor({
      seq: 19,
      eventType: "TokenCaptured",
      payload: {
        captured_team_id: "t-wol",
        captured_token_id: "t-wol:token:3",
        captured_by_team_id: "t-dra",
        captured_by_token_id: "t-dra:token:2",
        cell: 41,
        from_progress: 41,
        kind: "OPPONENT",
      },
      teams: TEAMS,
    });
    // Resolution never inspects snapshot token state: the victim is staged at
    // the authoritative capture cell and resolves to its base slot.
    expect(descriptor.cell).toBe(41);
    expect(descriptor.victim.tokenIndex).toBe(3);
    const cellPoint = captureCellPercent(descriptor.cell);
    const basePoint = baseSlotPercent(descriptor.victimHouse.houseId, descriptor.victim.tokenIndex);
    expect(cellPoint.left).toBeGreaterThanOrEqual(3);
    expect(cellPoint.left).toBeLessThanOrEqual(97);
    expect(cellPoint.top).toBeGreaterThanOrEqual(3);
    expect(cellPoint.top).toBeLessThanOrEqual(97);
    expect(basePoint.left).toBeGreaterThanOrEqual(3);
    expect(basePoint.left).toBeLessThanOrEqual(97);
    expect(cellPoint.left !== basePoint.left || cellPoint.top !== basePoint.top).toBe(true);
  });

  it("handles missing cells and unknown houses gracefully", () => {
    const descriptor = resolveCaptureDescriptor({
      seq: 21,
      eventType: "TokenCaptured",
      payload: {
        captured_team_id: "unknown-a",
        captured_by_team_id: "unknown-b",
      },
    });
    expect(descriptor.cell).toBeNull();
    expect(descriptor.house.houseId).toBe("VALKYRIE");
    expect(descriptor.victimHouse.houseId).toBe("VALKYRIE");
    expect(captureCellPercent(null)).toEqual({ left: 50, top: 50 });
    expect(captureCellPercent(undefined)).toEqual({ left: 50, top: 50 });
    expect(captureCellPercent(Number.NaN)).toEqual({ left: 50, top: 50 });
    const fallbackCell = captureCellPercent(999);
    expect(fallbackCell.left).toBeGreaterThanOrEqual(3);
    expect(fallbackCell.left).toBeLessThanOrEqual(97);
  });
});

describe("resolveCinematics batch resolution", () => {
  it("marks simultaneous victims as a snappier multi-capture segment", () => {
    const events = [
      ev(1, "DiceRolled", { player_id: "p1", dice: 5 }),
      ev(2, "TokenMoved", { team_id: "t-val", token_index: 0 }),
      ev(3, "PhaseChanged", { phase: "RESOLVING_CAPTURE" }),
      captureEvent(4, { captured_token_id: "t-dra:token:0", captured_token_index: 0 }),
      captureEvent(5, { captured_token_id: "t-dra:token:1", captured_token_index: 1 }),
      ev(6, "PhaseChanged", { phase: "CHECKING_FINISH" }),
      ev(7, "DiceRolled", { player_id: "p2", dice: 4 }),
      ev(8, "TokenMoved", { team_id: "t-dra", token_index: 0 }),
      captureEvent(9, {
        captured_team_id: "t-wol",
        captured_token_id: "t-wol:token:0",
        captured_token_index: 0,
        captured_by_team_id: "t-dra",
        captured_by_token_id: "t-dra:token:0",
      }),
    ];
    const captures = resolveCinematics({ events, teams: TEAMS, matchId: "m" }).filter(
      (entry): entry is CaptureCinematicDescriptor => entry.kind === "capture",
    );
    expect(captures.map((entry) => entry.eventSeq)).toEqual([4, 5, 9]);
    expect(captures[0].multiVictim).toBe(true);
    expect(captures[1].multiVictim).toBe(true);
    expect(captures[2].multiVictim).toBe(false);
    expect(cinematicDurationMs(captures[0])).toBe(CINEMATIC_TIMING.multiCaptureMs);
    expect(cinematicDurationMs(captures[1])).toBe(CINEMATIC_TIMING.multiCaptureMs);
    expect(cinematicDurationMs(captures[2])).toBe(CINEMATIC_TIMING.captureMs);
    expect(captures[0].key).not.toBe(captures[1].key);
  });

  it("dedupes TeamCompleted, TeamPlaced and MatchFinished into one champion victory", () => {
    const events = [
      ev(10, "TeamCompleted", {
        team_id: "t-gro",
        team_name: "Eldergrove",
        house_index: 3,
        place: 1,
        finished_count: 4,
      }),
      ev(11, "TeamPlaced", {
        team_id: "t-gro",
        team_name: "Eldergrove",
        house_index: 3,
        place: 1,
        method: "FINISHED",
      }),
      ev(12, "MatchFinished", {
        match_id: "match-1",
        reason: "PLACEMENTS_DETERMINED",
        winner_team_id: "t-gro",
        placements: [{ place: 1, team_id: "t-gro" }],
      }),
    ];
    const descriptors = resolveCinematics({ events, teams: TEAMS, matchId: "match-1" });
    const victories = descriptors.filter(
      (entry): entry is VictoryCinematicDescriptor => entry.kind === "victory",
    );
    expect(victories).toHaveLength(1);
    const victory = victories[0];
    expect(victory.tier).toBe("champion");
    expect(victory.place).toBe(1);
    expect(victory.teamId).toBe("t-gro");
    expect(victory.teamName).toBe("Eldergrove");
    expect(victory.house.houseId).toBe("ELDERGROVE");
    expect(victory.eventSeq).toBe(10);
    expect(victory.sourceTypes).toEqual([
      "TeamCompleted",
      "TeamPlaced",
      "MatchFinished",
    ]);
    expect(victory.key).toBe("victory:match-1:t-gro");
    expect(victory.baseDurationMs).toBe(CINEMATIC_TIMING.victoryMs);
    expect(victory.declaration.text).toContain("Eldergrove");
    expect(victory.declaration.text).not.toMatch(/[{}]/);
    expect(victory.roles.map((entry) => entry.role)).toEqual([
      "fighter",
      "wise",
      "ruler",
      "healer",
    ]);
    expect(new Set(victory.roles.map((entry) => entry.character.id)).size).toBe(4);
    for (const entry of victory.roles) {
      expect(entry.character.houseId).toBe("ELDERGROVE");
      expect(entry.line.context).toBe("victory");
      expect(entry.line.text).toContain("Eldergrove");
      expect(entry.line.text).not.toMatch(/[{}]/);
      expect(entry.signature.characterId).toBe(entry.character.id);
    }
    expect(victory.roles[0].line.speaker.roleLabel).toBe("Fighter");
  });

  it("merges a later MatchFinished into the existing champion sequence without a second descriptor", () => {
    const events = [
      ev(10, "TeamCompleted", { team_id: "t-arc", place: 1, house_index: 4 }),
      ev(11, "TeamPlaced", { team_id: "t-arc", place: 1, house_index: 4 }),
      ev(12, "MatchFinished", { winner_team_id: "t-arc" }),
    ];
    const descriptors = resolveCinematics({ events, teams: TEAMS, matchId: "m2" });
    expect(descriptors).toHaveLength(1);
    expect(descriptors[0].kind).toBe("victory");
    expect(descriptors[0].eventSeq).toBe(10);

    // MatchFinished-only snapshot still resolves the champion.
    const finishOnly = resolveCinematics({
      events: [ev(12, "MatchFinished", { winner_team_id: "t-arc" })],
      teams: TEAMS,
      matchId: "m2",
    });
    expect(finishOnly).toHaveLength(1);
    expect((finishOnly[0] as VictoryCinematicDescriptor).tier).toBe("champion");
    expect((finishOnly[0] as VictoryCinematicDescriptor).house.houseId).toBe("ARCANUM");

    // placements[0] fallback when winner_team_id is absent.
    const placementFallback = resolveCinematics({
      events: [
        ev(12, "MatchFinished", {
          placements: [{ place: 1, team_id: "t-iro" }],
        }),
      ],
      teams: TEAMS,
      matchId: "m2",
    });
    expect((placementFallback[0] as VictoryCinematicDescriptor).teamId).toBe("t-iro");
    expect((placementFallback[0] as VictoryCinematicDescriptor).house.houseId).toBe(
      "IRONCLAD",
    );
  });

  it("resolves first place from TeamPlaced alone (remaining/abandon/adjudication)", () => {
    for (const method of ["FINISHED", "REMAINING", "PROGRESS", "ABANDONED"]) {
      const descriptors = resolveCinematics({
        events: [
          ev(4, "TeamPlaced", {
            team_id: "t-wol",
            team_name: "Pack",
            house_index: 2,
            place: 1,
            method,
          }),
        ],
        teams: TEAMS,
        matchId: `podium-${method}`,
      });
      expect(descriptors).toHaveLength(1);
      const victory = descriptors[0] as VictoryCinematicDescriptor;
      expect(victory.kind).toBe("victory");
      expect(victory.tier).toBe("champion");
      expect(victory.place).toBe(1);
      expect(victory.teamName).toBe("Northwolf"); // known team name wins over hint
      expect(victory.house.houseId).toBe("NORTHWOLF");
      expect(victory.roles).toHaveLength(4);
    }
  });

  it("enriches a victim/winner absent from the teams snapshot from payload hints", () => {
    const descriptor = resolveCaptureDescriptor({
      seq: 1,
      eventType: "TokenCaptured",
      payload: {
        captured_team_id: "t-x",
        captured_token_id: "t-x:token:1",
        captured_by_team_id: "t-y",
        captured_by_token_id: "t-y:token:2",
        captured_by_house_index: 4,
        captured_by_team_name: "Night Court",
        captured_house_index: 5,
        captured_team_name: "Iron Fleet",
        cell: 5,
      },
    });
    expect(descriptor.house.houseId).toBe("ARCANUM");
    expect(descriptor.capturerTeamName).toBe("Night Court");
    expect(descriptor.victimHouse.houseId).toBe("IRONCLAD");
    expect(descriptor.victimTeamName).toBe("Iron Fleet");

    const victory = resolveCinematics({
      events: [
        ev(8, "TeamCompleted", {
          team_id: "ghost",
          team_name: "Team Grove",
          house_index: 3,
          place: 1,
        }),
      ],
      matchId: "hint",
    });
    expect(victory).toHaveLength(1);
    const champion = victory[0] as VictoryCinematicDescriptor;
    expect(champion.house.houseId).toBe("ELDERGROVE");
    expect(champion.teamName).toBe("Team Grove");
    expect(champion.roles).toHaveLength(4);
    expect(champion.roles[0].line.text).toContain("Eldergrove");
    expect(champion.declaration.text).toContain("Eldergrove");
    expect(champion.declaration.text).not.toMatch(/[{}]/);
  });

  it("produces compact podiums for places >= 2 and can disable them", () => {
    const events = [
      ev(20, "TeamCompleted", { team_id: "t-gro", place: 1, house_index: 3 }),
      ev(21, "TeamPlaced", { team_id: "t-gro", place: 1, house_index: 3 }),
      ev(22, "TeamPlaced", { team_id: "t-arc", place: 2, house_index: 4 }),
      ev(23, "TeamPlaced", {
        team_id: "t-arc",
        place: 2,
        house_index: 4,
        method: "REMAINING",
      }),
      ev(24, "TeamPlaced", { team_id: "t-wol", place: 3, house_index: 2 }),
      ev(25, "TeamPlaced", { team_id: "t-iro", place: 4, house_index: 5 }),
    ];
    const descriptors = resolveCinematics({ events, teams: TEAMS, matchId: "m3" });
    expect(descriptors.map((entry) => entry.kind)).toEqual([
      "victory",
      "victory",
      "victory",
      "victory",
    ]);
    const victories = descriptors as VictoryCinematicDescriptor[];
    expect(victories.map((entry) => entry.place)).toEqual([1, 2, 3, 4]);
    expect(victories.map((entry) => entry.tier)).toEqual([
      "champion",
      "podium",
      "podium",
      "podium",
    ]);
    expect(victories[1].roles).toHaveLength(0);
    expect(victories[1].teamId).toBe("t-arc");
    expect(victories[1].house.houseId).toBe("ARCANUM");
    expect(victories[1].eventSeq).toBe(22);
    expect(victories[1].baseDurationMs).toBe(CINEMATIC_TIMING.podiumMs);
    expect(cinematicDurationMs(victories[1])).toBe(CINEMATIC_TIMING.podiumMs);
    expect(cinematicDurationMs(victories[1], true)).toBe(
      CINEMATIC_TIMING.reducedPodiumMs,
    );
    expect(victories[1].declaration.text).toContain("Arcanum");

    const withoutPodiums = resolveCinematics({
      events,
      teams: TEAMS,
      matchId: "m3",
      includePodium: false,
    });
    expect(withoutPodiums).toHaveLength(1);
  });

  it("orders captures before victory and tolerates unsorted/duplicate events", () => {
    const events = [
      ev(14, "TeamCompleted", { team_id: "t-val", place: 1 }),
      captureEvent(13),
      captureEvent(13), // malformed duplicate seq
      ev(12, "DiceRolled", { dice: 6 }),
    ];
    const descriptors = resolveCinematics({ events, teams: TEAMS, matchId: "m4" });
    expect(descriptors.map((entry) => entry.kind)).toEqual(["capture", "victory"]);
    expect(descriptors[0].eventSeq).toBe(13);
    expect(descriptors[1].eventSeq).toBe(14);
    expect(descriptors[1].kind === "victory" && descriptors[1].tier).toBe("champion");
  });

  it("ignores malformed or non-cinematic events", () => {
    const descriptors = resolveCinematics({
      events: [
        ev(1, "DiceRolled", { dice: 6 }),
        { seq: Number.NaN, type: "TokenCaptured", payload: {} } as EventView,
        ev(2, "TokenCaptured", {}), // no team identity → still resolves safely
        ev(3, "TeamCompleted", { team_id: "t-val" }), // missing place
        ev(4, "TeamPlaced", { team_id: "t-val", place: 0 }),
        ev(5, "MatchFinished", { reason: "ADMIN" }), // no winner
        ev(6, "FriendlyFireCapture", {}),
      ],
      teams: TEAMS,
    });
    expect(descriptors).toHaveLength(2);
    expect(descriptors.map((entry) => entry.kind)).toEqual(["capture", "capture"]);
    expect(latestEventSeq([])).toBe(-1);
    expect(latestEventSeq([{ seq: 2, type: "X", payload: {} }, { seq: 9, type: "Y", payload: {} }])).toBe(9);
    expect(latestEventSeq([{ seq: Number.NaN, type: "X", payload: {} }])).toBe(-1);
    expect(isCinematicEvent(ev(1, "TokenCaptured"))).toBe(true);
    expect(isCinematicEvent(ev(1, "FriendlyFireCapture"))).toBe(true);
    expect(isCinematicEvent(ev(1, "TeamCompleted"))).toBe(true);
    expect(isCinematicEvent(ev(1, "TeamPlaced"))).toBe(true);
    expect(isCinematicEvent(ev(1, "MatchFinished"))).toBe(true);
    expect(isCinematicEvent(ev(1, "DiceRolled"))).toBe(false);
  });
});

/* ------------------------- anchors / effects / audio ---------------------- */

describe("board anchors and deterministic effects", () => {
  it("maps board coordinates to overlay percentages", () => {
    expect(captureCellPercent(null)).toEqual({ left: 50, top: 50 });
    const anchor = captureCellPercent(7);
    expect(anchor.left).toBeGreaterThanOrEqual(3);
    expect(anchor.left).toBeLessThanOrEqual(97);
    expect(anchor.top).toBeGreaterThanOrEqual(3);
    expect(anchor.top).toBeLessThanOrEqual(97);
    expect(houseIndexForHouseId("ARCANUM")).toBe(4);
    expect(houseIndexForHouseId("nonsense")).toBe(0);
    expect(houseIndexForHouseId(null)).toBe(0);
    for (const houseId of HOUSE_IDS) {
      for (let index = 0; index < 4; index += 1) {
        const base = baseSlotPercent(houseId, index);
        expect(base.left).toBeGreaterThanOrEqual(3);
        expect(base.left).toBeLessThanOrEqual(97);
        expect(base.top).toBeGreaterThanOrEqual(3);
        expect(base.top).toBeLessThanOrEqual(97);
      }
    }
    // All four base slots of a house are distinct positions.
    const slots = [0, 1, 2, 3].map((index) => {
      const point = baseSlotPercent("VALKYRIE", index);
      return `${point.left},${point.top}`;
    });
    expect(new Set(slots).size).toBe(4);
  });

  it("derives deterministic particles and palette CSS variables", () => {
    expect(hexToRgbTriplet("#e63946")).toBe("230, 57, 70");
    expect(hexToRgbTriplet("#fff")).toBe("255, 255, 255");
    expect(hexToRgbTriplet("not-a-colour")).toBe("255, 255, 255");

    const captureA = buildCaptureParticles(
      7,
      { left: 40, top: 55 },
      ["ember", "lightning", "scale"],
      false,
    );
    const captureB = buildCaptureParticles(
      7,
      { left: 40, top: 55 },
      ["ember", "lightning", "scale"],
      false,
    );
    expect(captureA).toHaveLength(18);
    expect(JSON.stringify(captureA)).toBe(JSON.stringify(captureB));
    expect(new Set(captureA.map((particle) => particle.id)).size).toBe(18);
    expect(new Set(captureA.map((particle) => particle.kind))).toEqual(
      new Set(["ember", "lightning", "scale"]),
    );
    const friendly = buildCaptureParticles(7, { left: 40, top: 55 }, ["spark"], true);
    expect(friendly).toHaveLength(12);
    const otherSeq = buildCaptureParticles(8, { left: 40, top: 55 }, ["spark"], true);
    expect(JSON.stringify(otherSeq)).not.toBe(JSON.stringify(friendly));

    const victoryA = buildVictoryParticles(3, ["petal", "leaf", "pollen"], "eldergrove");
    const victoryB = buildVictoryParticles(3, ["petal", "leaf", "pollen"], "eldergrove");
    expect(victoryA).toHaveLength(26);
    expect(JSON.stringify(victoryA)).toBe(JSON.stringify(victoryB));
    expect(victoryA.every((particle) => particle.id.includes("eldergrove"))).toBe(true);

    const vars = houseStyleVars(
      cinematicIdentityForHouse("DRAKONIS"),
      cinematicIdentityForHouse("NORTHWOLF"),
    ) as Record<string, string>;
    expect(vars["--cine-primary"]).toBe("#2f6fed");
    expect(vars["--cine-primary-rgb"]).toBe("47, 111, 237");
    expect(vars["--cine-victim"]).toBe("#2e9e5b");
    expect(vars["--cine-victim-rgb"]).toBe("46, 158, 91");
  });

  it("persists mute preference and keeps audio calls safe without WebAudio", () => {
    localStorage.removeItem(CINEMATIC_MUTE_STORAGE_KEY);
    expect(readCinematicMuted()).toBe(false);
    writeCinematicMuted(true);
    expect(localStorage.getItem(CINEMATIC_MUTE_STORAGE_KEY)).toBe("true");
    expect(readCinematicMuted()).toBe(true);
    writeCinematicMuted(false);
    expect(readCinematicMuted()).toBe(false);

    expect(() => playCaptureCue("VALKYRIE", "fighter", { friendly: true })).not.toThrow();
    expect(() => playVictoryCue("IRONCLAD")).not.toThrow();
    expect(() => stopCinematicAudio()).not.toThrow();
  });
});

describe("preview descriptor builders", () => {
  it("builds deterministic preview descriptors for QA and tests", () => {
    const capture = buildPreviewCaptureDescriptor({
      capturerHouseId: "ELDERGROVE",
      capturerRole: "ruler",
      victimHouseId: "IRONCLAD",
      victimRole: "healer",
      seq: 4242,
      cell: 33,
      friendly: false,
    });
    expect(capture.kind).toBe("capture");
    expect(capture.friendly).toBe(false);
    expect(capture.house.houseId).toBe("ELDERGROVE");
    expect(capture.victimHouse.houseId).toBe("IRONCLAD");
    expect(capture.capturer.role).toBe("ruler");
    expect(capture.victim.role).toBe("healer");
    expect(capture.cell).toBe(33);
    expect(capture.eventSeq).toBe(4242);
    expect(capture.key).toBe("capture:preview:4242");

    const friendly = buildPreviewCaptureDescriptor({
      capturerHouseId: "ARCANUM",
      capturerRole: "wise",
      victimRole: "fighter",
      friendly: true,
      seq: 77,
    });
    expect(friendly.friendly).toBe(true);
    expect(friendly.captureKind).toBe("FRIENDLY_FIRE");
    expect(friendly.house.houseId).toBe("ARCANUM");
    expect(friendly.victimHouse.houseId).toBe("ARCANUM");
    expect(friendly.line.context).toBe("friendly");
    expect(friendly.key).toBe("capture:preview:77");

    const victory = buildPreviewVictoryDescriptor({
      houseId: "NORTHWOLF",
      teamName: "Frost Pack",
      place: 1,
    });
    expect(victory.kind).toBe("victory");
    expect(victory.tier).toBe("champion");
    expect(victory.house.houseId).toBe("NORTHWOLF");
    expect(victory.teamName).toBe("Frost Pack");
    expect(victory.roles).toHaveLength(4);
    expect(victory.declaration.text).toContain("Northwolf");
    expect(victory.declaration.text).not.toMatch(/[{}]/);

    const podium = buildPreviewVictoryDescriptor({
      houseId: "IRONCLAD",
      teamName: "Iron Fleet",
      place: 2,
    });
    expect(podium.tier).toBe("podium");
    expect(podium.place).toBe(2);
    expect(podium.roles).toHaveLength(0);
    expect(podium.baseDurationMs).toBe(CINEMATIC_TIMING.podiumMs);
  });
});

/* --------------------------- battle-log integration ----------------------- */

function teamView(id: string, houseId: HouseId, houseIndex: number, name: string): TeamView {
  return {
    id,
    name,
    house_index: houseIndex,
    house_id: houseId,
    house_name: name,
    colour: "Red",
    colour_hex: "#e63946",
    abandoned: false,
    completed: false,
    finished_count: 0,
    progress_score: 0,
    players: [],
    tokens: [],
  };
}

describe("battle log quoted-line integration", () => {
  let ctx: ReturnType<typeof createEventContext>;
  beforeEach(() => {
    localStorage.removeItem(CINEMATIC_MUTE_STORAGE_KEY);
    ctx = createEventContext({
      players: [],
      teams: [
        teamView("t1", "VALKYRIE", 0, "Valkyrie"),
        teamView("t2", "DRAKONIS", 1, "Drakonis"),
        // Missing house_id: resolved from house_index.
        { ...teamView("t3", "NORTHWOLF", 2, "Northwolf"), house_id: undefined as never },
      ],
    });
  });

  it("appends a deterministic quoted line with speaker identity while preserving the authoritative prefix", () => {
    const capture: EventView = ev(42, "TokenCaptured", {
      captured_team_id: "t2",
      captured_token_id: "t2:token:3",
      captured_token_index: 3,
      captured_by_team_id: "t1",
      captured_by_token_id: "t1:token:2",
      cell: 17,
      from_progress: 17,
      kind: "OPPONENT",
    });
    const expectedLine = CAPTURE_DIALOGUE.VALKYRIE.ruler["victim:healer"][0].text;
    const text = describeEvent(capture, ctx)!;
    expect(text.startsWith(
      "Valkyrie captures a Drakonis token on cell 17 and sends it back to base.",
    )).toBe(true);
    expect(text).toBe(
      `Valkyrie captures a Drakonis token on cell 17 and sends it back to base. “${expectedLine}” — Queen Astrid Stormqueen (Valkyrie Ruler).`,
    );
    // Deterministic for repeated calls / replays.
    expect(describeEvent(capture, ctx)).toBe(text);
    // The cinematic resolver picks the identical line for the same event.
    const descriptor = resolveCinematics({
      events: [capture],
      teams: [
        { id: "t1", name: "Valkyrie", house_id: "VALKYRIE" },
        { id: "t2", name: "Drakonis", house_id: "DRAKONIS" },
      ],
      matchId: "log-match",
    })[0] as CaptureCinematicDescriptor;
    expect(descriptor.line.text).toBe(expectedLine);
    expect(descriptor.line.speaker.displayName).toBe("Queen Astrid Stormqueen");
  });

  it("keeps legacy payloads byte-identical to the historical sentences", () => {
    expect(
      describeEvent(
        ev(1, "TokenCaptured", {
          captured_team_id: "t2",
          captured_by_team_id: "t1",
          cell: 7,
        }),
        ctx,
      ),
    ).toBe("Valkyrie captures a Drakonis token on cell 7 and sends it back to base.");
    expect(
      describeEvent(
        ev(1, "TokenCaptured", { team_id: "t2", captured_by_team_id: "t1", cell: 7 }),
        ctx,
      ),
    ).toBe("Valkyrie captures a Drakonis token on cell 7 and sends it back to base.");
    expect(
      describeEvent(
        ev(1, "FriendlyFireCapture", { team_id: "t1", captured_by_team_id: "t1" }),
        ctx,
      ),
    ).toBe("Valkyrie turns on a teammate — a Valkyrie token is sent back to base!");
  });

  it("appends the friendly-fire rebuke line for token-identified friendly captures", () => {
    const friendly: EventView = ev(43, "FriendlyFireCapture", {
      captured_team_id: "t1",
      captured_token_id: "t1:token:2",
      captured_token_index: 2,
      captured_by_team_id: "t1",
      captured_by_token_id: "t1:token:0",
      kind: "FRIENDLY_FIRE",
    });
    const line = CAPTURE_DIALOGUE.VALKYRIE.fighter.friendly[0].text;
    expect(describeEvent(friendly, ctx)).toBe(
      `Valkyrie turns on a teammate — a Valkyrie token is sent back to base! “${line}” — Sigrún Shieldmaiden (Valkyrie Fighter).`,
    );
  });

  it("resolves house identity via house_index and skips quotes for unknown teams", () => {
    const capture: EventView = ev(50, "TokenCaptured", {
      captured_team_id: "t2",
      captured_token_id: "t2:token:0",
      captured_token_index: 0,
      captured_by_team_id: "t3",
      captured_by_token_id: "t3:token:1",
      cell: 33,
    });
    const line = CAPTURE_DIALOGUE.NORTHWOLF.wise["victim:fighter"][0].text;
    expect(describeEvent(capture, ctx)).toBe(
      `Northwolf captures a Drakonis token on cell 33 and sends it back to base. “${line}” — Kaldor Runemane (Northwolf Wise).`,
    );

    const unknownHunter: EventView = ev(51, "TokenCaptured", {
      captured_team_id: "t2",
      captured_token_id: "t2:token:0",
      captured_by_team_id: "ghost-team",
      captured_by_token_id: "ghost-team:token:0",
      cell: 12,
    });
    expect(describeEvent(unknownHunter, ctx)).toBe(
      "ghost-team captures a Drakonis token on cell 12 and sends it back to base.",
    );
  });

  it("honours explicit indexes over token-id suffixes in the log quote", () => {
    const capture: EventView = ev(60, "TokenCaptured", {
      captured_team_id: "t2",
      captured_token_id: "t2:token:3",
      captured_token_index: 3,
      captured_by_team_id: "t1",
      captured_by_token_index: 0,
      captured_by_token_id: "t1:token:2",
      cell: 9,
    });
    const line = CAPTURE_DIALOGUE.VALKYRIE.fighter["victim:healer"][0].text;
    expect(describeEvent(capture, ctx)).toBe(
      `Valkyrie captures a Drakonis token on cell 9 and sends it back to base. “${line}” — Sigrún Shieldmaiden (Valkyrie Fighter).`,
    );
  });

  it("leaves non-capture events untouched", () => {
    expect(
      describeEvent(ev(70, "TeamCompleted", { team_id: "t1", place: 1 }), ctx),
    ).toBe("Valkyrie brings all four tokens home and claims place #1!");
  });
});

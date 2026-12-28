/* Authored capture, friendly-fire and victory dialogue for all 24 characters.
 *
 * Structure is localization-ready: every line has a stable id, a translation
 * key and optional `{placeholder}` tokens. Copy is English for now. Selection
 * is deterministic from stable inputs (event sequence + character + context)
 * so every online client and replay shows the same line for the same event.
 *
 * Presentation only — no gameplay state is read or mutated here. */

import type { HouseId } from "@/types";
import {
  CHARACTER_ROLES,
  HOUSE_CHARACTERS,
  type CharacterRole,
} from "../characterRegistry";
import { seededFraction } from "../../shared/animationUtils";
import {
  cinematicIdentityForHouse,
  HOUSE_CINEMATIC_IDENTITIES,
} from "./houseCinematicIdentity";

export const DIALOGUE_CONTEXTS = [
  "victim:fighter",
  "victim:wise",
  "victim:ruler",
  "victim:healer",
  "friendly",
  "victory",
] as const;

export type DialogueContext = (typeof DIALOGUE_CONTEXTS)[number];

export interface DialogueLine {
  readonly id: string;
  /** Localization message key anchored to the character + context. */
  readonly translationKey: string;
  /** English template, optionally containing `{placeholder}` tokens. */
  readonly text: string;
  readonly placeholders?: readonly string[];
}

export type CharacterDialogueSet = Readonly<Record<DialogueContext, readonly DialogueLine[]>>;

export type CaptureDialogueTable = Readonly<
  Record<HouseId, Readonly<Record<CharacterRole, CharacterDialogueSet>>>
>;

function extractPlaceholders(text: string): readonly string[] | undefined {
  const matches = Array.from(text.matchAll(/\{([a-zA-Z0-9_]+)\}/g), (match) => match[1]);
  return matches.length > 0 ? matches : undefined;
}

function compileLine(id: string, text: string): DialogueLine {
  const placeholders = extractPlaceholders(text);
  return {
    id,
    translationKey: `cinematics.dialogue.${id}`,
    text,
    ...(placeholders ? { placeholders } : {}),
  };
}

type RawTable = Record<
  HouseId,
  Record<CharacterRole, Record<DialogueContext, string>>
>;

const RAW_LINES: RawTable = {
  VALKYRIE: {
    fighter: {
      "victim:fighter": "Your blade breaks before my honour.",
      "victim:wise": "Your runes are too slow for steel.",
      "victim:ruler": "Crowns fall faster than shields rise.",
      "victim:healer": "No remedy outruns a Valkyrie's charge.",
      friendly: "Comrade, guard your flank — I will not spare you twice.",
      victory: "Glory is ours — the storm rides with {house}!",
    },
    wise: {
      "victim:fighter": "I read your charge before you drew breath.",
      "victim:wise": "Your prophecy was one page short.",
      "victim:ruler": "The runes decree your reign ends here.",
      "victim:healer": "Even mercy has a thread I can cut.",
      friendly: "Reckless ally, the runes warned you.",
      victory: "The ravens wrote this ending long ago for {house}!",
    },
    ruler: {
      "victim:fighter": "Your strength serves my storm now.",
      "victim:wise": "Your schemes kneel before my crown.",
      "victim:ruler": "Only one crown commands this sky.",
      "victim:healer": "Your mercy is denied by royal decree.",
      friendly: "Know your place, or the storm will teach it.",
      victory: "Kneel — the Stormqueen has claimed the heavens for {house}!",
    },
    healer: {
      "victim:fighter": "Your fire burns out; my mercy remains.",
      "victim:wise": "Your clever words cannot mend what I unmend.",
      "victim:ruler": "Even queens answer to death's quiet healer.",
      "victim:healer": "My cup restores what yours only numbs.",
      friendly: "Sit still, brave fool — I will stitch you after.",
      victory: "Valhalla's light heals all — and crowns {house}!",
    },
  },
  DRAKONIS: {
    fighter: {
      "victim:fighter": "My flame burns hotter than your steel.",
      "victim:wise": "Your spellbook makes fine kindling.",
      "victim:ruler": "Your crown melts like everything else.",
      "victim:healer": "No draught cools a dragon's wrath.",
      friendly: "Fool, stay out of my fire's reach.",
      victory: "The sky burns blue — {house} ascends!",
    },
    wise: {
      "victim:fighter": "I mapped your charge three storms ago.",
      "victim:wise": "Your theory lacked a dragon's proof.",
      "victim:ruler": "I have read your edict — and corrected it.",
      "victim:healer": "Your cure is a footnote to my storm.",
      friendly: "Next time, read the plan before leaping.",
      victory: "Every star now spells {house}!",
    },
    ruler: {
      "victim:fighter": "Bow, or be burned into obedience.",
      "victim:wise": "No scholar outranks a dragon king.",
      "victim:ruler": "My hoard holds the only true crown.",
      "victim:healer": "Your mercy is not welcome in my court.",
      friendly: "A king's command: never strike a scale-brother blind.",
      victory: "The age of the Azure Wyrm has begun for {house}!",
    },
    healer: {
      "victim:fighter": "Your fury needs cooling — lie still.",
      "victim:wise": "I cauterized your clever little scheme.",
      "victim:ruler": "Even kings must swallow the mender's draught.",
      "victim:healer": "My fire mends what your brew only dulls.",
      friendly: "Hold still, reckless wyrmling — this will sting.",
      victory: "The wyrm is whole — and {house} reigns!",
    },
  },
  NORTHWOLF: {
    fighter: {
      "victim:fighter": "The pack's fangs bite deepest.",
      "victim:wise": "Clever tricks freeze in the tundra.",
      "victim:ruler": "A crown is light when the wolf pulls it down.",
      "victim:healer": "No herb outruns winter's bite.",
      friendly: "Pack-brother, mind your teeth — or I'll mind them.",
      victory: "The pack has feasted — {house} howls!",
    },
    wise: {
      "victim:fighter": "I laid the snare before you smelled it.",
      "victim:wise": "My runes remember older winters.",
      "victim:ruler": "The tundra does not answer to crowns.",
      "victim:healer": "Your poultice cannot thaw a hunter's trap.",
      friendly: "Patience, hot-blooded pup — the trap was for prey.",
      victory: "The wind carries one name — {house}!",
    },
    ruler: {
      "victim:fighter": "Kneel, or the pack drags you down.",
      "victim:wise": "A wolf king needs no scholar's permission.",
      "victim:ruler": "There is one alpha on this ice.",
      "victim:healer": "Your herbs cannot heal a broken oath.",
      friendly: "A pack obeys its alpha — remember that.",
      victory: "The tundra bows — the Wolvenking reigns for {house}!",
    },
    healer: {
      "victim:fighter": "Rage burns hot; my frost-herbs cool it.",
      "victim:wise": "Your grand plan forgot the poison root.",
      "victim:ruler": "Even an alpha answers to winter.",
      "victim:healer": "My moss outgrows your bitter brew.",
      friendly: "You reckless pup — hold still while I mend you.",
      victory: "The pack endures — and the tundra blooms for {house}!",
    },
  },
  ELDERGROVE: {
    fighter: {
      "victim:fighter": "My thorns bite deeper than iron.",
      "victim:wise": "Your book rots like any other leaf.",
      "victim:ruler": "Crowns wilt when the roots pull.",
      "victim:healer": "Your blossoms cannot mend a severed stem.",
      friendly: "Sapling, mind the thorns — I warned you.",
      victory: "The grove rises — {house} blooms triumphant!",
    },
    wise: {
      "victim:fighter": "I turned your charge into compost.",
      "victim:wise": "My page outgrew your footnote.",
      "victim:ruler": "The forest does not read your decrees.",
      "victim:healer": "Your remedy flowers from my recipe.",
      friendly: "Dear fool, I wrote that trap to spare you.",
      victory: "Every root tells it — {house}'s tale endures!",
    },
    ruler: {
      "victim:fighter": "The grove commands — even your strength bends.",
      "victim:wise": "Your cleverness cannot outgrow my canopy.",
      "victim:ruler": "Only one crown flowers in this sunlight.",
      "victim:healer": "The grove's mercy is mine alone to grant.",
      friendly: "Hold your branch, subject — the grove is watching.",
      victory: "Bloom and sing — Queen Solana's grove prevails for {house}!",
    },
    healer: {
      "victim:fighter": "Let the dew settle — sleep, strong one.",
      "victim:wise": "Your scheme withered on the vine.",
      "victim:ruler": "Power is a flower; I let it fall.",
      "victim:healer": "My golden dew outlasts your quiet cure.",
      friendly: "Reckless blossom, sit — this will heal, then ache.",
      victory: "Golden petals fall — {house} is eternal!",
    },
  },
  ARCANUM: {
    fighter: {
      "victim:fighter": "Your steel is a straight line; mine bends space.",
      "victim:wise": "You read one book — I cut through it.",
      "victim:ruler": "A crown of laws breaks on my crystal edge.",
      "victim:healer": "No elixir seals a rift in the stars.",
      friendly: "Classmate, observe the geometry — then dodge.",
      victory: "The constellations salute {house}'s blade!",
    },
    wise: {
      "victim:fighter": "I solved your charge as an equation.",
      "victim:wise": "Your proof had a radiant flaw.",
      "victim:ruler": "I rewrote your decree in a smaller orbit.",
      "victim:healer": "Your remedy is a variable I canceled.",
      friendly: "Do try to read the hypothesis next time.",
      victory: "The heavens spell it plainly — {house}!",
    },
    ruler: {
      "victim:fighter": "Kneel; the stars have already agreed.",
      "victim:wise": "Your little proof kneels to my theorem.",
      "victim:ruler": "My crown orbits higher than yours.",
      "victim:healer": "No remedy revokes a queen's edict.",
      friendly: "A loyal scholar knows when to stay in orbit.",
      victory: "Bow before the constellation crown — {house} eternal!",
    },
    healer: {
      "victim:fighter": "I unknotted your rage at the wrist.",
      "victim:wise": "Your plan had a hairline crack — I widened it.",
      "victim:ruler": "Even thrones unravel at the seams.",
      "victim:healer": "My violet light mends further than yours.",
      friendly: "Hold still, brilliant fool — I'll mend the tear.",
      victory: "The stars are whole again — {house} shines!",
    },
  },
  IRONCLAD: {
    fighter: {
      "victim:fighter": "My shield hits harder than your sword.",
      "victim:wise": "Your fancy book weighs less than my axe.",
      "victim:ruler": "Kings are just dwarfs with taller hats.",
      "victim:healer": "No bottle stops a battering ram.",
      friendly: "Stow that recklessness, deckhand — we drill discipline.",
      victory: "Anchors up — {house} holds the tide!",
    },
    wise: {
      "victim:fighter": "I calculated your fall to the inch.",
      "victim:wise": "My blueprint had one fewer flaw.",
      "victim:ruler": "Your decree jammed the moment it met my gears.",
      "victim:healer": "Your tonic needs a pressure valve.",
      friendly: "Next time, apprentice, read the schematic first.",
      victory: "Every gear turns for {house}'s triumph!",
    },
    ruler: {
      "victim:fighter": "Shoulder arms, soldier — you serve the forge now.",
      "victim:wise": "Blueprints bow to a king's muster.",
      "victim:ruler": "Only my iron crown commands this fleet.",
      "victim:healer": "No draught excuses desertion from my ranks.",
      friendly: "Discipline — a king does not repeat an order.",
      victory: "Fire the broadside — {house} rules the seas!",
    },
    healer: {
      "victim:fighter": "Hold still, ye big furnace — this draught cools.",
      "victim:wise": "Your clever brew lacked a dwarf's heat.",
      "victim:ruler": "Kings catch colds like everyone else.",
      "victim:healer": "My ember-stout outwarms your water.",
      friendly: "Reckless lout — drink this and listen next time.",
      victory: "Every tankard raised — {house} is hale and home!",
    },
  },
};

function buildDialogueTable(): CaptureDialogueTable {
  const table = {} as Record<HouseId, Record<CharacterRole, CharacterDialogueSet>>;
  for (const houseId of Object.keys(HOUSE_CINEMATIC_IDENTITIES) as HouseId[]) {
    const roles = {} as Record<CharacterRole, CharacterDialogueSet>;
    for (const role of CHARACTER_ROLES) {
      const character = HOUSE_CHARACTERS[houseId][role];
      const contexts = {} as Record<DialogueContext, readonly DialogueLine[]>;
      for (const context of DIALOGUE_CONTEXTS) {
        const raw = RAW_LINES[houseId][role][context];
        const id = `${character.id}.${context.replace(":", "-")}.0`;
        contexts[context] = [compileLine(id, raw)];
      }
      roles[role] = contexts;
    }
    table[houseId] = roles;
  }
  return table;
}

/** houseId → role → context → authored lines. 24 characters × 6 contexts. */
export const CAPTURE_DIALOGUE: CaptureDialogueTable = buildDialogueTable();

export interface HouseVictoryDeclaration extends DialogueLine {
  readonly houseId: HouseId;
}

const RAW_DECLARATIONS: Record<HouseId, string> = {
  VALKYRIE: "The storm itself kneels — {house} claims the citadel!",
  DRAKONIS: "Thunder and flame proclaim it — {house} is ascendant!",
  NORTHWOLF: "One howl, one pack, one citadel — {house} endures!",
  ELDERGROVE: "The roots have spoken — {house} blooms eternal!",
  ARCANUM: "The stars align — {house} writes the final constellation!",
  IRONCLAD: "By forge and tide — {house} holds the citadel unbroken!",
};

/** House-voiced victory declarations (the ruler / whole house speaks). */
export const HOUSE_VICTORY_DECLARATIONS: Readonly<
  Record<HouseId, HouseVictoryDeclaration>
> = (Object.keys(HOUSE_CINEMATIC_IDENTITIES) as HouseId[]).reduce(
  (result, houseId) => {
    const id = `declaration.${houseId.toLowerCase()}.victory.0`;
    result[houseId] = {
      ...compileLine(id, RAW_DECLARATIONS[houseId]),
      houseId,
    };
    return result;
  },
  {} as Record<HouseId, HouseVictoryDeclaration>,
);

/* ------------------------------ selection -------------------------------- */

export type DialogueKind = "capture" | "friendly" | "victory";

export interface DialogueSelectionInput {
  readonly houseId: HouseId;
  readonly role: CharacterRole;
  readonly kind: DialogueKind;
  readonly victimRole?: CharacterRole | null;
  readonly victimHouseId?: HouseId | null;
  /** Event sequence (or other stable integer); defaults to 0. */
  readonly seq?: number;
  readonly vars?: Readonly<Record<string, string>>;
}

export interface DialogueSpeaker {
  readonly characterId: string;
  readonly displayName: string;
  readonly houseId: HouseId;
  readonly houseName: string;
  readonly role: CharacterRole;
  readonly roleLabel: string;
}

export interface SelectedDialogueLine {
  readonly id: string;
  readonly translationKey: string;
  /** Raw authored template with placeholders intact. */
  readonly template: string;
  /** Formatted text ready to show. */
  readonly text: string;
  readonly placeholders?: readonly string[];
  readonly context: DialogueContext;
  readonly kind: DialogueKind;
  readonly speaker: DialogueSpeaker;
}

export interface SelectedVictoryDeclaration {
  readonly id: string;
  readonly translationKey: string;
  readonly template: string;
  readonly text: string;
  readonly houseId: HouseId;
  readonly houseName: string;
}

function safeHouseId(houseId: unknown): HouseId {
  return typeof houseId === "string" &&
    Object.prototype.hasOwnProperty.call(HOUSE_CINEMATIC_IDENTITIES, houseId)
    ? (houseId as HouseId)
    : "VALKYRIE";
}

function safeRole(role: unknown): CharacterRole {
  return CHARACTER_ROLES.includes(role as CharacterRole)
    ? (role as CharacterRole)
    : "fighter";
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Replace `{token}` placeholders with supplied values (unknown → empty). */
export function formatDialogueText(
  template: string,
  vars: Readonly<Record<string, string>> = {},
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, key: string) => vars[key] ?? "");
}

export function dialogueContextFor(
  kind: DialogueKind,
  victimRole?: CharacterRole | null,
): DialogueContext {
  if (kind === "friendly") return "friendly";
  if (kind === "victory") return "victory";
  return `victim:${safeRole(victimRole)}` as DialogueContext;
}

export function dialogueSpeakerFor(
  houseId: HouseId,
  role: CharacterRole,
): DialogueSpeaker {
  const house = cinematicIdentityForHouse(safeHouseId(houseId));
  const character = HOUSE_CHARACTERS[house.houseId][safeRole(role)];
  return {
    characterId: character.id,
    displayName: character.displayName,
    houseId: house.houseId,
    houseName: house.name,
    role: character.role,
    roleLabel: character.roleLabel,
  };
}

function buildDefaultVars(
  houseId: HouseId,
  inputVars: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  const identity = cinematicIdentityForHouse(safeHouseId(houseId));
  return {
    house: identity.name,
    team: identity.name,
    ...inputVars,
  };
}

/**
 * Deterministic line selection. The same (house, role, kind, victimRole, seq)
 * always yields the same line; candidate order is stable and indexed with a
 * seeded hash rather than Math.random().
 */
export function selectDialogueLine(input: DialogueSelectionInput): SelectedDialogueLine {
  const houseId = safeHouseId(input.houseId);
  const role = safeRole(input.role);
  const context = dialogueContextFor(input.kind, input.victimRole);
  const lines = CAPTURE_DIALOGUE[houseId][role][context];
  const seq = Number.isFinite(input.seq) ? Math.trunc(input.seq as number) : 0;
  const speaker = dialogueSpeakerFor(houseId, role);
  const seed = hashString(`${speaker.characterId}:${context}`);
  const index = Math.min(
    lines.length - 1,
    Math.floor(seededFraction(seq, seed) * lines.length),
  );
  const chosen = lines[Math.max(0, index)] ?? lines[0];
  const vars = buildDefaultVars(houseId, input.vars);
  return {
    id: chosen.id,
    translationKey: chosen.translationKey,
    template: chosen.text,
    text: formatDialogueText(chosen.text, vars),
    ...(chosen.placeholders ? { placeholders: chosen.placeholders } : {}),
    context,
    kind: input.kind,
    speaker,
  };
}

export function selectCaptureLine(
  input: Omit<DialogueSelectionInput, "kind"> & { kind?: "capture" | "friendly" },
): SelectedDialogueLine {
  return selectDialogueLine({ ...input, kind: input.kind ?? "capture" });
}

export function selectFriendlyFireLine(
  input: Omit<DialogueSelectionInput, "kind" | "victimRole">,
): SelectedDialogueLine {
  return selectDialogueLine({ ...input, kind: "friendly", victimRole: undefined });
}

export function selectVictoryLine(
  input: Omit<DialogueSelectionInput, "kind">,
): SelectedDialogueLine {
  return selectDialogueLine({ ...input, kind: "victory" });
}

export function selectVictoryDeclaration(
  houseId: HouseId,
  vars: Readonly<Record<string, string>> = {},
): SelectedVictoryDeclaration {
  const safe = safeHouseId(houseId);
  const declaration = HOUSE_VICTORY_DECLARATIONS[safe];
  const identity = cinematicIdentityForHouse(safe);
  const merged = { house: identity.name, team: identity.name, ...vars };
  return {
    id: declaration.id,
    translationKey: declaration.translationKey,
    template: declaration.text,
    text: formatDialogueText(declaration.text, merged),
    houseId: safe,
    houseName: identity.name,
  };
}

/** All lines authored for one character (used by tests / tooling). */
export function dialogueLinesForCharacter(
  houseId: HouseId,
  role: CharacterRole,
): readonly DialogueLine[] {
  const safeHouse = safeHouseId(houseId);
  const safeSafeRole = safeRole(role);
  return DIALOGUE_CONTEXTS.flatMap(
    (context) => CAPTURE_DIALOGUE[safeHouse][safeSafeRole][context],
  );
}

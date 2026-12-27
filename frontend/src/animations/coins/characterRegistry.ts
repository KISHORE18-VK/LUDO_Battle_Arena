import { HOUSES, HOUSE_BY_ID } from "@/game/board";
import type { HouseId, TokenView } from "@/types";

/**
 * Character-based coin registry.
 *
 * Visual only: this module never changes house IDs, token IDs, token indexes,
 * movement, capture or ownership. It maps the existing (houseId, tokenIndex)
 * pair to one of 24 unique character definitions. Token index → role is fixed
 * for every house: 0 fighter, 1 wise, 2 ruler, 3 healer.
 */

export const CHARACTER_ROLES = ["fighter", "wise", "ruler", "healer"] as const;
export type CharacterRole = (typeof CHARACTER_ROLES)[number];

/** Fixed token-index → role mapping for all six houses. */
export const CHARACTER_ROLE_BY_TOKEN_INDEX: readonly CharacterRole[] = CHARACTER_ROLES;

export const CHARACTER_ROLE_LABELS: Readonly<Record<CharacterRole, string>> = {
  fighter: "Fighter",
  wise: "Wise",
  ruler: "Ruler",
  healer: "Healer",
};

export type CharacterGender = "female" | "male";
export type CharacterGenderBasis =
  | "name-identity"
  | "brief-specified"
  | "theme-default-pending-confirmation";

export interface CharacterAnimationHints {
  /** Reserved animation hook for future idle animation work. */
  readonly idle: string;
  /** Reserved animation hook for future movement animation work. */
  readonly move: string;
  /** Reserved animation hook for future selection animation work. */
  readonly selected: string;
}

/** Per-role animation hints carried by the registry for future visual animation. */
export const CHARACTER_ROLE_ANIMATION_HINTS: Readonly<Record<CharacterRole, CharacterAnimationHints>> = {
  fighter: { idle: "guard-idle", move: "charge-run", selected: "sword-ready" },
  wise: { idle: "study-idle", move: "robed-walk", selected: "tome-glow" },
  ruler: { idle: "royal-stand", move: "command-stride", selected: "scepter-raise" },
  healer: { idle: "poultice-idle", move: "light-step", selected: "vial-raise" },
};

export interface CharacterDefinition {
  /** Unique registry id, e.g. "valkyrie-fighter". */
  readonly id: string;
  readonly houseId: HouseId;
  readonly houseIndex: number;
  readonly houseName: string;
  readonly houseColourName: string;
  readonly houseColourHex: string;
  readonly role: CharacterRole;
  readonly roleLabel: string;
  /** Fixed token index (0..3) that renders this character. */
  readonly tokenIndex: number;
  readonly gender: CharacterGender;
  readonly genderBasis: CharacterGenderBasis;
  readonly species: string;
  readonly speciesId: string;
  /**
   * Public 3D model path:
   * `/assets/characters/<lowercase house id>/<role>.glb`.
   * The GLB is the game piece itself; transparent images are never used as a
   * character substitute.
   */
  readonly assetPath: string;
  /** Explicit 3D model contract for previews, tests and loaders. */
  readonly model: CharacterModelContract;
  readonly displayName: string;
  readonly equipment: readonly string[];
  readonly animation: CharacterAnimationHints;
}

/** Authored, normalized GLB contract shared by all 24 miniatures. */
export interface CharacterModelContract {
  readonly format: "glb";
  readonly mimeType: "model/gltf-binary";
  /** Exact world height of the normalized mesh before scene scaling. */
  readonly height: 1;
  readonly upAxis: "Y";
  /** Characters face +Z, toward the board camera, at rest. */
  readonly forwardAxis: "+Z";
  /** Feet and pedestal sit on y = 0 with the base centre at x = z = 0. */
  readonly origin: "base-centre-y0";
  readonly hasPedestal: true;
  readonly rigged: false;
}

interface RoleBlueprint {
  readonly displayName: string;
  readonly equipment: readonly string[];
}

interface HouseBlueprint {
  readonly gender: CharacterGender;
  readonly genderBasis: CharacterGenderBasis;
  readonly species: string;
  readonly speciesId: string;
  readonly characters: Readonly<Record<CharacterRole, RoleBlueprint>>;
}

/**
 * Gender and species notes (see docs/game-design/CHARACTER_DESIGN_SPEC.md §7):
 * - VALKYRIE: female by name (Norse valkyrja) — confirmed by house name.
 * - NORTHWOLF: male wolf-kin — masculine wolf faction stated in the task brief.
 * - DRAKONIS / ELDERGROVE / ARCANUM / IRONCLAD: house names carry no gender or
 *   lore in the repository. Species/gender are theme-derived defaults pending
 *   product confirmation, recorded via `theme-default-pending-confirmation`.
 */
const HOUSE_BLUEPRINTS: Readonly<Record<HouseId, HouseBlueprint>> = {
  VALKYRIE: {
    gender: "female",
    genderBasis: "name-identity",
    species: "Human-like Valkyrie",
    speciesId: "valkyrie",
    characters: {
      fighter: {
        displayName: "Sigrún Shieldmaiden",
        equipment: ["Rune-etched broadsword", "Round red/silver shield", "Winged silver helm"],
      },
      wise: {
        displayName: "Runa Rune-Sage",
        equipment: ["Ancient rune tome", "Raven-feather quill", "Rune stones"],
      },
      ruler: {
        displayName: "Queen Astrid Stormqueen",
        equipment: ["Gold winged crown", "Royal scepter with raven gem", "Fur-trimmed crimson cloak"],
      },
      healer: {
        displayName: "Eir of Valhalla",
        equipment: ["Glowing red-gold healing potion", "Medicine satchel with vials"],
      },
    },
  },
  DRAKONIS: {
    gender: "male",
    genderBasis: "theme-default-pending-confirmation",
    species: "Blue Dragonborn",
    speciesId: "dragonborn",
    characters: {
      fighter: {
        displayName: "Kaelix Flamebrand",
        equipment: ["Blue-flaming broadsword", "Dragon-scale round shield", "Scale plate armour"],
      },
      wise: {
        displayName: "Tharion Stormscale",
        equipment: ["Ancient dragon tome", "Crystal lens", "Scroll case"],
      },
      ruler: {
        displayName: "Drakonar Azure King",
        equipment: ["Gold-and-blue crown", "Royal scepter with lightning crystal", "Royal blue mantle"],
      },
      healer: {
        displayName: "Drakthar the Mender",
        equipment: ["Glowing cyan healing potion", "Medicine satchel with vials"],
      },
    },
  },
  NORTHWOLF: {
    gender: "male",
    genderBasis: "brief-specified",
    species: "Wolf-kin",
    speciesId: "wolf-kin",
    characters: {
      fighter: {
        displayName: "Fenrik Ironfang",
        equipment: ["Broadsword", "Round shield with wolf crest", "Bronze-trimmed green armour"],
      },
      wise: {
        displayName: "Kaldor Runemane",
        equipment: ["Ancient rune tome", "Bone talismans", "Herb pouch"],
      },
      ruler: {
        displayName: "Grimmar Wolvenking",
        equipment: ["Antler-and-iron crown", "Wolf-head royal scepter", "Green fur-trimmed cloak"],
      },
      healer: {
        displayName: "Hakon Mossheart",
        equipment: ["Glowing green healing potion", "Medicine satchel with vials", "Herb sprigs"],
      },
    },
  },
  ELDERGROVE: {
    gender: "female",
    genderBasis: "theme-default-pending-confirmation",
    species: "Dryad",
    speciesId: "dryad",
    characters: {
      fighter: {
        displayName: "Sylva Thornblade",
        equipment: ["Golden leaf-shaped sword", "Living-bark shield", "Bark-and-leaf armour"],
      },
      wise: {
        displayName: "Aurelia Mossbook",
        equipment: ["Ancient vine-wrapped tome", "Leafy scholar circlet", "Flower charm"],
      },
      ruler: {
        displayName: "Queen Solana of the Grove",
        equipment: ["Crown of golden branches", "Royal scepter with sunseed orb", "Golden leaf mantle"],
      },
      healer: {
        displayName: "Marigold Dewsong",
        equipment: ["Glowing golden healing potion", "Medicine satchel", "Herb leaves"],
      },
    },
  },
  ARCANUM: {
    gender: "female",
    genderBasis: "theme-default-pending-confirmation",
    species: "High Elf",
    speciesId: "high-elf",
    characters: {
      fighter: {
        displayName: "Vesper Spellblade",
        equipment: ["Amethyst crystal sword", "Arcane star shield", "Silver-trimmed purple armour"],
      },
      wise: {
        displayName: "Lyra Starscribe",
        equipment: ["Floating ancient tome", "Star quill", "Rune rings"],
      },
      ruler: {
        displayName: "Queen Nyx Arcana",
        equipment: ["Amethyst crystal crown", "Royal scepter with crystal orb", "Constellation-embroidered mantle"],
      },
      healer: {
        displayName: "Elowen Aethermender",
        equipment: ["Glowing violet elixir", "Medicine satchel", "Crystal vials"],
      },
    },
  },
  IRONCLAD: {
    gender: "male",
    genderBasis: "theme-default-pending-confirmation",
    species: "Dwarf",
    speciesId: "dwarf",
    characters: {
      fighter: {
        displayName: "Brakk Ironjaw",
        equipment: ["Forge-steel broadsword", "Orange tower shield", "Iron plate armour"],
      },
      wise: {
        displayName: "Thrain Runequill",
        equipment: ["Ancient metal-clasped tome", "Rune goggles", "Tool loops"],
      },
      ruler: {
        displayName: "King Morgrim Emberforge",
        equipment: ["Iron crown with ember gem", "Royal scepter with ember crystal", "Fur-trimmed orange cloak"],
      },
      healer: {
        displayName: "Dorin Emberflask",
        equipment: ["Glowing orange healing potion", "Medicine satchel with vials", "Orange-and-cream robes"],
      },
    },
  },
};

/** Lowercase house-id asset folder segment derived from the authoritative house ID. */
export function characterAssetFolder(houseId: HouseId): string {
  return (HOUSE_BY_ID[houseId] ?? HOUSES[0]).id.toLowerCase();
}

function assetPathFor(houseId: HouseId, role: CharacterRole): string {
  return `/assets/characters/${characterAssetFolder(houseId)}/${role}.glb`;
}

const CHARACTER_MODEL_CONTRACT: CharacterModelContract = {
  format: "glb",
  mimeType: "model/gltf-binary",
  height: 1,
  upAxis: "Y",
  forwardAxis: "+Z",
  origin: "base-centre-y0",
  hasPedestal: true,
  rigged: false,
};

function buildRegistry(): Readonly<Record<HouseId, Readonly<Record<CharacterRole, CharacterDefinition>>>> {
  const registry = {} as Record<HouseId, Record<CharacterRole, CharacterDefinition>>;
  for (const house of HOUSES) {
    const blueprint = HOUSE_BLUEPRINTS[house.id];
    const roles = {} as Record<CharacterRole, CharacterDefinition>;
    CHARACTER_ROLES.forEach((role, tokenIndex) => {
      const entry = blueprint.characters[role];
      roles[role] = {
        id: `${house.id.toLowerCase()}-${role}`,
        houseId: house.id,
        houseIndex: house.index,
        houseName: house.name,
        houseColourName: house.colour,
        houseColourHex: house.colourHex,
        role,
        roleLabel: CHARACTER_ROLE_LABELS[role],
        tokenIndex,
        gender: blueprint.gender,
        genderBasis: blueprint.genderBasis,
        species: blueprint.species,
        speciesId: blueprint.speciesId,
        assetPath: assetPathFor(house.id, role),
        model: CHARACTER_MODEL_CONTRACT,
        displayName: entry.displayName,
        equipment: [...entry.equipment],
        animation: CHARACTER_ROLE_ANIMATION_HINTS[role],
      };
    });
    registry[house.id] = roles;
  }
  return registry;
}

/** houseId → role → character definition (24 entries across six houses). */
export const HOUSE_CHARACTERS = buildRegistry();

/** Flat list of all 24 characters in house order, then role/token-index order. */
export const ALL_CHARACTERS: readonly CharacterDefinition[] = HOUSES.flatMap((house) =>
  CHARACTER_ROLES.map((role) => HOUSE_CHARACTERS[house.id][role]),
);

/** Maps an existing token index (0..3) to its fixed character role. */
export function roleForTokenIndex(tokenIndex: number): CharacterRole {
  if (!Number.isFinite(tokenIndex)) return CHARACTER_ROLES[0];
  const safe = Math.trunc(tokenIndex);
  const count = CHARACTER_ROLES.length;
  const normalized = ((safe % count) + count) % count;
  return CHARACTER_ROLES[normalized] ?? CHARACTER_ROLES[0];
}

/** Existing board house index (0..5) → authoritative house identity (falls back to index 0). */
export function houseForIndex(houseIndex: number): (typeof HOUSES)[number] {
  return HOUSES[houseIndex] ?? HOUSES[0];
}

export function houseIdForIndex(houseIndex: number): HouseId {
  return houseForIndex(houseIndex).id;
}

/** Resolve the character for an existing token by its house identity and token index. */
export function characterForToken(houseId: HouseId, tokenIndex: number): CharacterDefinition {
  const house = HOUSE_BY_ID[houseId] ?? HOUSES[0];
  return HOUSE_CHARACTERS[house.id][roleForTokenIndex(tokenIndex)];
}

/** Board-facing resolver: team.house_index + token index → character definition. */
export function characterForHouseIndex(houseIndex: number, tokenIndex: number): CharacterDefinition {
  return characterForToken(houseIdForIndex(houseIndex), tokenIndex);
}

export function characterForRole(houseId: HouseId, role: CharacterRole): CharacterDefinition {
  const house = HOUSE_BY_ID[houseId] ?? HOUSES[0];
  return HOUSE_CHARACTERS[house.id][role];
}

export function characterForTokenView(
  houseId: HouseId,
  token: Pick<TokenView, "index">,
): CharacterDefinition {
  return characterForToken(houseId, token.index);
}

export function characterAssetUrl(houseId: HouseId, role: CharacterRole): string {
  return characterForRole(houseId, role).assetPath;
}

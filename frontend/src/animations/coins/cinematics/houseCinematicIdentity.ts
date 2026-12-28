/* Typed visual + narrative identities for the six houses and their roles.
 *
 * Presentation only: nothing here touches token ids, rules, movement or
 * ownership. Every colour mirrors the authoritative `HOUSES` palette while the
 * extra palette entries, particles, sigils and verbs define how each house
 * expresses itself in capture and victory cinematics. */

import type { HouseId } from "@/types";
import {
  CHARACTER_ROLES,
  HOUSE_CHARACTERS,
  type CharacterRole,
} from "../characterRegistry";

export type HouseSigilId =
  | "valkyrie-wings"
  | "drakonis-dragon"
  | "northwolf-wolf"
  | "eldergrove-tree"
  | "arcanum-star"
  | "ironclad-anvil";

export type RolePropId = "sword" | "tome" | "crown" | "vial";

export type ParticleKind =
  | "feather"
  | "rune"
  | "ember"
  | "lightning"
  | "scale"
  | "snow"
  | "ice"
  | "petal"
  | "leaf"
  | "pollen"
  | "star"
  | "spark"
  | "smoke"
  | "spray";

export interface HouseCinematicIdentity {
  readonly houseId: HouseId;
  readonly name: string;
  readonly epithet: string;
  readonly motto: string;
  readonly battleCry: string;
  readonly victoryCry: string;
  readonly sigil: HouseSigilId;
  readonly palette: {
    readonly primary: string;
    readonly secondary: string;
    readonly glow: string;
    readonly ink: string;
    readonly accent: string;
    readonly paper: string;
  };
  /** Ambient weather / stage backdrop class suffix, e.g. `storm`. */
  readonly atmosphere:
    | "storm"
    | "thunder"
    | "blizzard"
    | "canopy"
    | "starfield"
    | "harbour";
  readonly particles: readonly ParticleKind[];
  readonly cameraLanguage: string;
  /** Short cultural phrase shown as the house expression beat. */
  readonly expression: string;
  /** One-line description of the house's victory world. */
  readonly victoryScene: string;
  /** Compact identifier used in CSS class names / data attributes. */
  readonly slug: string;
}

export const HOUSE_CINEMATIC_IDENTITIES: Readonly<
  Record<HouseId, HouseCinematicIdentity>
> = {
  VALKYRIE: {
    houseId: "VALKYRIE",
    name: "Valkyrie",
    epithet: "Storm-Winged Shieldmaidens of Valhalla",
    motto: "Glory or Valhalla",
    battleCry: "For glory!",
    victoryCry: "The storm crowns us!",
    sigil: "valkyrie-wings",
    palette: {
      primary: "#e63946",
      secondary: "#e8eef8",
      glow: "#ff6b6b",
      ink: "#180a10",
      accent: "#f4c95d",
      paper: "#fff3e6",
    },
    atmosphere: "storm",
    particles: ["feather", "rune", "spark"],
    cameraLanguage: "swooping dive through raven storm",
    expression: "Ravens wheel and rune-light splits the clouds.",
    victoryScene: "Wings unfurl over a thundering sky as rune-light crowns the citadel.",
    slug: "valkyrie",
  },
  DRAKONIS: {
    houseId: "DRAKONIS",
    name: "Drakonis",
    epithet: "Stormscale Dragonborn of the Ember Peak",
    motto: "The sky bows to flame",
    battleCry: "Burn the heavens!",
    victoryCry: "Thunder answers the wyrm!",
    sigil: "drakonis-dragon",
    palette: {
      primary: "#2f6fed",
      secondary: "#7fd4ff",
      glow: "#5aa9ff",
      ink: "#071226",
      accent: "#f7b32b",
      paper: "#eaf5ff",
    },
    atmosphere: "thunder",
    particles: ["ember", "lightning", "scale"],
    cameraLanguage: "diving strike beneath a boiling thunderhead",
    expression: "Lightning forks off dragon scales and lava-lit smoke rolls out.",
    victoryScene: "A dragon silhouette crosses the storm sky while lightning crowns the hoard.",
    slug: "drakonis",
  },
  NORTHWOLF: {
    houseId: "NORTHWOLF",
    name: "Northwolf",
    epithet: "Tundra Wolf-Kin of the High Ice",
    motto: "The pack endures",
    battleCry: "The hunt is on!",
    victoryCry: "The pack howls as one!",
    sigil: "northwolf-wolf",
    palette: {
      primary: "#2e9e5b",
      secondary: "#bfe8d0",
      glow: "#7ff0b0",
      ink: "#081711",
      accent: "#d9f2e2",
      paper: "#f1fff6",
    },
    atmosphere: "blizzard",
    particles: ["snow", "ice", "rune"],
    cameraLanguage: "low prowling circle through drifting snow",
    expression: "A hunting howl rolls across the ice and frost snaps at every edge.",
    victoryScene: "Snow parts around a howling wolf silhouette as aurora light crowns the pack.",
    slug: "northwolf",
  },
  ELDERGROVE: {
    houseId: "ELDERGROVE",
    name: "Eldergrove",
    epithet: "Dryads of the Living Canopy",
    motto: "Roots remember",
    battleCry: "Bloom and bite!",
    victoryCry: "The grove flowers eternal!",
    sigil: "eldergrove-tree",
    palette: {
      primary: "#e0b414",
      secondary: "#78c850",
      glow: "#ffe066",
      ink: "#14130a",
      accent: "#ff9fb2",
      paper: "#fffbe6",
    },
    atmosphere: "canopy",
    particles: ["petal", "leaf", "pollen"],
    cameraLanguage: "slow blooming push through sunlit leaves",
    expression: "Roots crack the ground and golden petals drift on warm light.",
    victoryScene: "Ancient roots unfurl into blossom beneath a sunburst canopy.",
    slug: "eldergrove",
  },
  ARCANUM: {
    houseId: "ARCANUM",
    name: "Arcanum",
    epithet: "High Elves of the Astral Athenaeum",
    motto: "As above, so within",
    battleCry: "Stars align!",
    victoryCry: "The heavens spell our name!",
    sigil: "arcanum-star",
    palette: {
      primary: "#8e44ad",
      secondary: "#c9a7ff",
      glow: "#b57bff",
      ink: "#0b0618",
      accent: "#66e0ff",
      paper: "#f6efff",
    },
    atmosphere: "starfield",
    particles: ["star", "rune", "spark"],
    cameraLanguage: "orbiting arc across a tilted constellation",
    expression: "A geometric star sigil turns and a portal rings the board in violet light.",
    victoryScene: "Constellations link into a crown above an open astral portal.",
    slug: "arcanum",
  },
  IRONCLAD: {
    houseId: "IRONCLAD",
    name: "Ironclad",
    epithet: "Forge-Dwarves of the Iron Fleet",
    motto: "Iron does not bend",
    battleCry: "Anchors and anvils!",
    victoryCry: "Steel and tide prevail!",
    sigil: "ironclad-anvil",
    palette: {
      primary: "#ef7d1a",
      secondary: "#ffd08a",
      glow: "#ffb347",
      ink: "#1a0f06",
      accent: "#8fe3ff",
      paper: "#fff4e3",
    },
    atmosphere: "harbour",
    particles: ["spark", "smoke", "spray"],
    cameraLanguage: "deck-shaking push-in under cannon smoke",
    expression: "Hammer sparks, a cannon salute and a rolling wave break across the deck.",
    victoryScene: "Forge fires, a cannon broadside and the tide salute an iron crown.",
    slug: "ironclad",
  },
};

/** Always resolves to a real house identity (falls back to Valkyrie). */
export function cinematicIdentityForHouse(houseId: HouseId): HouseCinematicIdentity {
  if (
    typeof houseId === "string" &&
    Object.prototype.hasOwnProperty.call(HOUSE_CINEMATIC_IDENTITIES, houseId)
  ) {
    return HOUSE_CINEMATIC_IDENTITIES[houseId];
  }
  return HOUSE_CINEMATIC_IDENTITIES.VALKYRIE;
}

export function houseIdForCinematicHouse(value: unknown): HouseId {
  if (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(HOUSE_CINEMATIC_IDENTITIES, value)
  ) {
    return value as HouseId;
  }
  return "VALKYRIE";
}

/* --------------------------- per-character identity ----------------------- */

export interface CharacterCinematicSignature {
  readonly characterId: string;
  readonly houseId: HouseId;
  readonly role: CharacterRole;
  readonly verb: string;
  readonly moveName: string;
  readonly prop: RolePropId;
  readonly propDescription: string;
  readonly gesture: string;
  readonly aura: string;
  /** Short phrase shown under the character during victory. */
  readonly victoryGesture: string;
}

type SignatureSeed = Omit<CharacterCinematicSignature, "characterId" | "houseId" | "role">;

const SIGNATURE_SEEDS: Readonly<
  Record<HouseId, Readonly<Record<CharacterRole, SignatureSeed>>>
> = {
  VALKYRIE: {
    fighter: {
      verb: "sunder",
      moveName: "Winged Sunder",
      prop: "sword",
      propDescription: "rune-etched broadsword and silver round shield",
      gesture: "dives out of the storm in a shield-first charge",
      aura: "Raven feathers and silver wing-light spiral around the blade.",
      victoryGesture: "plants her sword as storm wings flare behind her shield",
    },
    wise: {
      verb: "foretell",
      moveName: "Raven's Verdict",
      prop: "tome",
      propDescription: "ancient rune tome and raven-feather quill",
      gesture: "casts a spinning ring of rune stones that reads the victim's fate",
      aura: "Rune glyphs circle like ravens before snapping into a verdict.",
      victoryGesture: "lifts her rune tome as ravens trace a crown in the clouds",
    },
    ruler: {
      verb: "command",
      moveName: "Stormqueen's Decree",
      prop: "crown",
      propDescription: "gold winged crown and raven-gem scepter",
      gesture: "raises her scepter as the storm clouds part for her decree",
      aura: "Crimson banners and aurora ribbons answer her raised scepter.",
      victoryGesture: "raises her scepter high as the whole storm bows",
    },
    healer: {
      verb: "restore",
      moveName: "Valhalla's Mercy",
      prop: "vial",
      propDescription: "glowing red-gold potion and medicine satchel",
      gesture: "releases a warm ember-light that mends kin and sears the unworthy",
      aura: "Golden embers drift upward in the shape of valkyrie wings.",
      victoryGesture: "pours golden light over her allies as ember petals rise",
    },
  },
  DRAKONIS: {
    fighter: {
      verb: "incinerate",
      moveName: "Flamebrand Lunge",
      prop: "sword",
      propDescription: "blue-flaming broadsword and dragon-scale shield",
      gesture: "lunges wrapped in blue fire with his scale shield forward",
      aura: "Blue flame and molten scale sparks trail the blade.",
      victoryGesture: "raises his burning sword as dragon wings of flame spread",
    },
    wise: {
      verb: "unravel",
      moveName: "Stormscale Revelation",
      prop: "tome",
      propDescription: "ancient dragon tome and crystal lens",
      gesture: "reads a storm-pattern in the air and snaps the tome shut",
      aura: "Lightning diagrams coil around the crystal lens then collapse.",
      victoryGesture: "opens his tome as lightning writes the final equation",
    },
    ruler: {
      verb: "proclaim",
      moveName: "Azure Tyrant's Roar",
      prop: "crown",
      propDescription: "gold-and-blue crown and lightning-crystal scepter",
      gesture: "slams his scepter down as thunder rolls across the board",
      aura: "A dragon-shaped thunderhead roars behind his crown.",
      victoryGesture: "spreads his royal mantle as thunder crowns the hoard",
    },
    healer: {
      verb: "quench",
      moveName: "Cyan Wyrm-Mender",
      prop: "vial",
      propDescription: "glowing cyan potion and vial satchel",
      gesture: "floods the wound with cool cyan dragonfire",
      aura: "Cyan embers circle like gentle teeth around the flask.",
      victoryGesture: "raises his cyan flask as cool fire heals the fleet",
    },
  },
  NORTHWOLF: {
    fighter: {
      verb: "maul",
      moveName: "Ironfang Pounce",
      prop: "sword",
      propDescription: "broadsword and wolf-crest round shield",
      gesture: "drops low and pounces like a winter predator",
      aura: "Frost bursts from his boots and a wolf-shaped shadow leaps ahead.",
      victoryGesture: "drives his blade into the ice as the pack howls",
    },
    wise: {
      verb: "outwit",
      moveName: "Runemane's Snare",
      prop: "tome",
      propDescription: "bone talismans and ancient rune tome",
      gesture: "scatters bone charms that snap shut into a hunter's snare",
      aura: "Frost-blue runes and bone charms orbit into a trap.",
      victoryGesture: "hangs his rune charms as the northern lights answer",
    },
    ruler: {
      verb: "summon",
      moveName: "Wolvenking's Howl",
      prop: "crown",
      propDescription: "antler-and-iron crown and wolf-head scepter",
      gesture: "howls a rally that summons the whole pack",
      aura: "Green wind and wolf silhouettes bound out of the snow.",
      victoryGesture: "throws back his head and howls as the pack answers",
    },
    healer: {
      verb: "mend",
      moveName: "Mossheart Poultice",
      prop: "vial",
      propDescription: "glowing green potion and herb sprigs",
      gesture: "presses moss and frost-herbs that knit flesh and sap strength",
      aura: "Green frost-moss curls across the ground in slow rings.",
      victoryGesture: "crushes a frost-herb as green light floods the snow",
    },
  },
  ELDERGROVE: {
    fighter: {
      verb: "thorn",
      moveName: "Thornblade Bloom",
      prop: "sword",
      propDescription: "golden leaf-shaped sword and living-bark shield",
      gesture: "roots burst forward and her leaf-sword follows",
      aura: "Golden thorns and green leaves burst from cracked earth.",
      victoryGesture: "raises her leaf-blade as branches burst into bloom",
    },
    wise: {
      verb: "entangle",
      moveName: "Mossbook's Reckoning",
      prop: "tome",
      propDescription: "vine-wrapped tome and flower charm",
      gesture: "turns a page and the forest rewrites the ending",
      aura: "Vines and drifting letters curl out of the open book.",
      victoryGesture: "closes her tome as every vine flowers at once",
    },
    ruler: {
      verb: "decree",
      moveName: "Solana's Sunseed Writ",
      prop: "crown",
      propDescription: "crown of golden branches and sunseed scepter",
      gesture: "raises the sunseed orb as golden branches unfurl",
      aura: "Sunlight pours through a canopy of golden branch-crowns.",
      victoryGesture: "lifts her sunseed scepter as golden boughs crown the grove",
    },
    healer: {
      verb: "bloom",
      moveName: "Dewsong's Reprise",
      prop: "vial",
      propDescription: "glowing golden potion and herb leaves",
      gesture: "lets dew fall in a bright ring that heals kin and withers rivals",
      aura: "Golden dew and pink petals hang in the air like held breath.",
      victoryGesture: "lets dew fall as blossoms open across the whole grove",
    },
  },
  ARCANUM: {
    fighter: {
      verb: "cleave",
      moveName: "Spellblade Rift",
      prop: "sword",
      propDescription: "amethyst crystal sword and arcane star shield",
      gesture: "cuts a glowing seam through space and steps through it",
      aura: "Violet starlight and glass-sharp geometry trail the crystal blade.",
      victoryGesture: "raises her crystal sword as a constellation blade burns above",
    },
    wise: {
      verb: "rewrite",
      moveName: "Starscribe's Proof",
      prop: "tome",
      propDescription: "floating ancient tome and star quill",
      gesture: "draws a constellation equation that erases the victim's move",
      aura: "Star-quill geometry writes and cancels glowing laws in midair.",
      victoryGesture: "floats her tome as the stars rearrange into her theorem",
    },
    ruler: {
      verb: "ordain",
      moveName: "Nyx's Constellation Edict",
      prop: "crown",
      propDescription: "amethyst crystal crown and crystal-orb scepter",
      gesture: "traces a crown of stars that forces the board to kneel",
      aura: "A rotating crown of violet constellations rings her scepter.",
      victoryGesture: "sets the crystal orb aloft as the heavens kneel",
    },
    healer: {
      verb: "reknit",
      moveName: "Aethermender's Fold",
      prop: "vial",
      propDescription: "glowing violet elixir and crystal vials",
      gesture: "folds violet light through the wound, unraveling what harms",
      aura: "Violet prism-light and tiny galaxies orbit the falling drops.",
      victoryGesture: "pours violet light as the constellations mend whole",
    },
  },
  IRONCLAD: {
    fighter: {
      verb: "hammer",
      moveName: "Ironjaw Breaker",
      prop: "sword",
      propDescription: "forge-steel broadsword and orange tower shield",
      gesture: "charges behind a tower shield like a battering ram",
      aura: "Forge sparks and cannon smoke kick up behind his shield.",
      victoryGesture: "slams his shield down as sparks fountain from the forge",
    },
    wise: {
      verb: "calculate",
      moveName: "Runequill's Blueprint",
      prop: "tome",
      propDescription: "metal-clasped tome and rune goggles",
      gesture: "sketches a gear-lock sigil that clamps the victim in place",
      aura: "Brass gear-tooth circles and blueprint lines lock into place.",
      victoryGesture: "raises his blueprint as gears turn in perfect salute",
    },
    ruler: {
      verb: "muster",
      moveName: "Emberforge Salvo",
      prop: "crown",
      propDescription: "iron crown with ember gem and ember scepter",
      gesture: "strikes the deck and calls a broadside of cannon smoke",
      aura: "Cannon smoke, orange embers and a rolling wave frame his crown.",
      victoryGesture: "raises his ember scepter as the fleet fires in salute",
    },
    healer: {
      verb: "temper",
      moveName: "Emberflask Draught",
      prop: "vial",
      propDescription: "glowing orange potion and medicine satchel",
      gesture: "uncorks a warming draught that steels allies and scalds foes",
      aura: "Warm ember bubbles and steam curl out of the uncorked flask.",
      victoryGesture: "lifts his flask as every tankard and forge glows warm",
    },
  },
};

function buildSignatures(): Readonly<
  Record<HouseId, Readonly<Record<CharacterRole, CharacterCinematicSignature>>>
> {
  const result = {} as Record<
    HouseId,
    Record<CharacterRole, CharacterCinematicSignature>
  >;
  for (const houseId of Object.keys(HOUSE_CINEMATIC_IDENTITIES) as HouseId[]) {
    const roles = {} as Record<CharacterRole, CharacterCinematicSignature>;
    for (const role of CHARACTER_ROLES) {
      const character = HOUSE_CHARACTERS[houseId][role];
      roles[role] = {
        characterId: character.id,
        houseId,
        role,
        ...SIGNATURE_SEEDS[houseId][role],
      };
    }
    result[houseId] = roles;
  }
  return result;
}

export const CHARACTER_CINEMATIC_SIGNATURES = buildSignatures();

export function cinematicSignatureFor(
  houseId: HouseId,
  role: CharacterRole,
): CharacterCinematicSignature {
  const house = HOUSE_CINEMATIC_IDENTITIES[houseId]
    ? houseId
    : "VALKYRIE";
  return CHARACTER_CINEMATIC_SIGNATURES[house][role];
}

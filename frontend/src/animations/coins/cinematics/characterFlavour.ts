/* D&D-style presentation flavour for the 24 characters (6 houses x 4 roles).
 *
 * Roles read as classes, houses as ancestries. Presentation only: these
 * strings never feed rules, movement, capture or ownership. Gameplay powers
 * need product approval first (see docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md). */

import type { HouseId } from "@/types";
import type { CharacterRole } from "../characterRegistry";

export interface CharacterFlavour {
  readonly className: string;
  readonly ancestry: string;
  readonly passiveName: string;
  readonly passiveText: string;
  readonly basicAttack: string;
}

type FlavourTable = Readonly<Record<HouseId, Readonly<Record<CharacterRole, CharacterFlavour>>>>;

export const CHARACTER_FLAVOUR: FlavourTable = {
  VALKYRIE: {
    fighter: { className: "Champion", ancestry: "Celestial", passiveName: "Storm Wings", passiveText: "Her first strike reaches one cell further.", basicAttack: "Shield Bash" },
    wise: { className: "Diviner", ancestry: "Celestial", passiveName: "Foresight", passiveText: "Reads the victim's next step before it is taken.", basicAttack: "Rune Dart" },
    ruler: { className: "Paladin", ancestry: "Celestial", passiveName: "Aura of Command", passiveText: "Nearby allies stand firmer under pressure.", basicAttack: "Royal Strike" },
    healer: { className: "Cleric", ancestry: "Celestial", passiveName: "Valhalla's Light", passiveText: "Mends kin while the fallen rise again.", basicAttack: "Ember Touch" },
  },
  DRAKONIS: {
    fighter: { className: "Barbarian", ancestry: "Dragonborn", passiveName: "Lightning Breath", passiveText: "Exhales a crackling blast on the charge.", basicAttack: "Flame Cleave" },
    wise: { className: "Sorcerer", ancestry: "Dragonborn", passiveName: "Draconic Resilience", passiveText: "Storm-scaled skin shrugs off a lesser hex.", basicAttack: "Thunder Bolt" },
    ruler: { className: "Bard", ancestry: "Dragonborn", passiveName: "Thunderous Verse", passiveText: "A roar that rattles every rival's stance.", basicAttack: "Azure Roar" },
    healer: { className: "Cleric", ancestry: "Dragonborn", passiveName: "Cool Fire", passiveText: "Cyan flame that mends allies and sears foes.", basicAttack: "Cyan Ember" },
  },
  NORTHWOLF: {
    fighter: { className: "Ranger", ancestry: "Wolf-kin", passiveName: "Pack Tactics", passiveText: "Strikes harder with an ally beside her.", basicAttack: "Ironfang Bite" },
    wise: { className: "Artificer", ancestry: "Wolf-kin", passiveName: "Trapwright", passiveText: "Leaves a snare that waits for the careless.", basicAttack: "Snare Dart" },
    ruler: { className: "Warlord", ancestry: "Wolf-kin", passiveName: "Rally the Pack", passiveText: "A howl that brings the whole pack forward.", basicAttack: "Howl of Command" },
    healer: { className: "Druid", ancestry: "Wolf-kin", passiveName: "Mossheart", passiveText: "Frost-moss knits flesh and restores strength.", basicAttack: "Herb Toss" },
  },
  ELDERGROVE: {
    fighter: { className: "Battle Master", ancestry: "Dryad", passiveName: "Thorn Guard", passiveText: "Thorns lash out at anyone who closes in.", basicAttack: "Leaf Slash" },
    wise: { className: "Druid", ancestry: "Dryad", passiveName: "Living Library", passiveText: "The grove remembers every move ever made.", basicAttack: "Vine Whip" },
    ruler: { className: "Paladin", ancestry: "Dryad", passiveName: "Sunseed Oath", passiveText: "Golden boughs shelter her subjects.", basicAttack: "Golden Lance" },
    healer: { className: "Druid", ancestry: "Dryad", passiveName: "Dewsong Chorus", passiveText: "Dew heals kin and withers rivals in one ring.", basicAttack: "Petal Storm" },
  },
  ARCANUM: {
    fighter: { className: "Eldritch Knight", ancestry: "High Elf", passiveName: "Spellblade Step", passiveText: "Slips through a seam of starlight.", basicAttack: "Crystal Cut" },
    wise: { className: "Wizard", ancestry: "High Elf", passiveName: "Starscribe's Ward", passiveText: "Writes a ward that unmakes a hostile spell.", basicAttack: "Arcane Quill" },
    ruler: { className: "Warlock", ancestry: "High Elf", passiveName: "Starborn Pact", passiveText: "A constellation crown bends the board's will.", basicAttack: "Star Bolt" },
    healer: { className: "Cleric", ancestry: "High Elf", passiveName: "Aethermend", passiveText: "Unravels harm with prism-light.", basicAttack: "Prism Touch" },
  },
  IRONCLAD: {
    fighter: { className: "Champion", ancestry: "Dwarf", passiveName: "Iron Will", passiveText: "Refuses to be pushed off the line.", basicAttack: "Forge Hammer" },
    wise: { className: "Artificer", ancestry: "Dwarf", passiveName: "Gear-Lock", passiveText: "Clamps a rival in place with a brass sigil.", basicAttack: "Brass Bolt" },
    ruler: { className: "Paladin", ancestry: "Dwarf", passiveName: "Broadside Oath", passiveText: "Calls a salvo that covers the whole deck.", basicAttack: "Cannon Salute" },
    healer: { className: "Alchemist", ancestry: "Dwarf", passiveName: "Emberflask", passiveText: "Warm draughts steel allies and scald foes.", basicAttack: "Warm Draught" },
  },
};

export function characterFlavourFor(houseId: HouseId, role: CharacterRole): CharacterFlavour {
  const house = CHARACTER_FLAVOUR[houseId] ?? CHARACTER_FLAVOUR.VALKYRIE;
  return house[role] ?? house.fighter;
}

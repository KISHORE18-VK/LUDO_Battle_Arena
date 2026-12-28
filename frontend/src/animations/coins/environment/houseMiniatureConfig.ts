/* Per-house miniature configuration: which procedural world represents each
 * house, how its validated footprint maps onto the board, and the PBR
 * material recipes used by its geometry groups. Pure data, safe for tests. */

import type { HouseId } from "@/types";
import type { HouseMiniatureConfig, MiniatureMaterialSpec } from "./houseMiniatureTypes";

const stone = (color: string, extra: Partial<MiniatureMaterialSpec> = {}): MiniatureMaterialSpec => ({
  color,
  roughness: 0.88,
  metalness: 0.06,
  bump: "stone",
  bumpScale: 0.45,
  ...extra,
});

const glow = (color: string, emissive: string, intensity: number): MiniatureMaterialSpec => ({
  color,
  roughness: 0.35,
  metalness: 0.1,
  emissive,
  emissiveIntensity: intensity,
});

const metal = (color: string, extra: Partial<MiniatureMaterialSpec> = {}): MiniatureMaterialSpec => ({
  color,
  roughness: 0.42,
  metalness: 0.78,
  bump: "fine",
  bumpScale: 0.25,
  ...extra,
});

const DRAKONIS: HouseMiniatureConfig = {
  houseId: "DRAKONIS",
  model: "drakonis",
  worldName: "Emberpeak, the Volcanic Dragon Citadel",
  centrepiece: "Dragon-winged basalt keep bridged over a magma chasm beneath an active volcano",
  footprintScale: 1,
  depthScale: 1,
  heightScale: 1,
  materials: {
    terrain: { color: "#231612", roughness: 0.92, metalness: 0.02, bump: "stone", bumpScale: 0.4, biomeSurface: true },
    stone: stone("#5b4334"),
    stoneLight: stone("#8d7158", { roughness: 0.8 }),
    stoneDark: stone("#2f2826", { roughness: 0.95 }),
    roof: { color: "#7d301d", roughness: 0.55, metalness: 0.35, emissive: "#3a0c04", emissiveIntensity: 0.35 },
    roofDark: { color: "#4a1b14", roughness: 0.65, metalness: 0.3 },
    metal: metal("#6a5546"),
    bronze: metal("#d38b42", { roughness: 0.34, bump: "fine", bumpScale: 0.2 }),
    glowEmber: glow("#ff8a2a", "#ff4a08", 2.5),
    glowHot: glow("#ffd166", "#ff6a12", 3.2),
    lava: glow("#ff5a14", "#ff3a05", 2.4),
    banner: { color: "#a41f22", roughness: 0.86, doubleSided: true, bump: "fine", bumpScale: 0.2 },
  },
};

const VALKYRIE: HouseMiniatureConfig = {
  houseId: "VALKYRIE",
  model: "valkyrie",
  worldName: "Aetherhold, the Celestial Kingdom",
  centrepiece: "Ivory-and-gold winged cathedral spire crowned by a radiant solar halo above cloud banks",
  footprintScale: 0.81,
  depthScale: 0.79,
  heightScale: 0.86,
  materials: {
    terrain: { color: "#2f6fbe", roughness: 0.94, metalness: 0, bump: "fine", bumpScale: 0.22, biomeSurface: true },
    marble: stone("#f1e7d6", { roughness: 0.55, metalness: 0.08, bump: "fine", bumpScale: 0.18 }),
    marbleShade: stone("#cfc2b0", { roughness: 0.68, bump: "fine", bumpScale: 0.22 }),
    gold: metal("#f0bd58", { roughness: 0.28, bump: "fine", bumpScale: 0.15 }),
    goldGlow: glow("#ffe08a", "#ffb540", 2.4),
    roofBlue: { color: "#3b6fc4", roughness: 0.42, metalness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 },
    windowGlow: glow("#fff1c4", "#ffc45e", 2.8),
    skyGlow: glow("#b9ecff", "#5fc8ff", 2.6),
    roseGlow: glow("#ffc4d7", "#ff7ba6", 2.3),
    cloud: { color: "#f7f4ef", roughness: 0.96, metalness: 0, flatShading: true },
    cloudShade: { color: "#cdd7e8", roughness: 0.96, metalness: 0, flatShading: true },
    silver: metal("#cfd8e6", { roughness: 0.3 }),
    bridgePink: glow("#ffd3e0", "#ff8fb4", 1.8),
  },
};

const NORTHWOLF: HouseMiniatureConfig = {
  houseId: "NORTHWOLF",
  model: "northwolf",
  worldName: "Frostfang Hold, the Frozen Citadel",
  centrepiece: "Snow-laden wolf-head gatehouse and ice-spired watchtower above a glacier with frozen falls and aurora ribbons",
  footprintScale: 1,
  depthScale: 1,
  heightScale: 1,
  materials: {
    terrain: { color: "#24543a", roughness: 0.9, metalness: 0, bump: "ice", bumpScale: 0.28, biomeSurface: true },
    carrot: { color: "#e58a35", roughness: 0.8, metalness: 0, flatShading: true },
    stoneDark: stone("#2c3a47", { roughness: 0.9, bump: "stone" }),
    stone: stone("#566b7a", { roughness: 0.86, bump: "stone" }),
    snow: { color: "#f4f9ff", roughness: 0.9, metalness: 0, bump: "fine", bumpScale: 0.3 },
    roofWood: { color: "#4a3527", roughness: 0.82, metalness: 0.05, bump: "wood", bumpScale: 0.4 },
    wood: { color: "#77553a", roughness: 0.85, metalness: 0.04, bump: "wood", bumpScale: 0.45 },
    ice: { color: "#a9dcf2", roughness: 0.12, metalness: 0.05, clearcoat: 0.9, clearcoatRoughness: 0.08, emissive: "#1d5d7a", emissiveIntensity: 0.5 },
    iceGlow: glow("#9ceaff", "#38bdf8", 2.6),
    auroraGreen: { ...glow("#46e6a4", "#12a36d", 1.05), doubleSided: true },
    auroraViolet: { ...glow("#a97dff", "#5b2fd6", 1.05), doubleSided: true },
    pine: { color: "#1c453f", roughness: 0.92, metalness: 0, bump: "fine", bumpScale: 0.3 },
    amberGlow: glow("#ffd489", "#ff9a2e", 2.6),
    frost: { color: "#d7ebf5", roughness: 0.62, metalness: 0.05, flatShading: true },
  },
};

const ELDERGROVE: HouseMiniatureConfig = {
  houseId: "ELDERGROVE",
  model: "eldergrove",
  worldName: "Sylvanheart, the Living Forest Sanctuary",
  centrepiece: "Colossal ancient tree-cathedral with hollow shrine arch, layered canopy towers, hanging lantern pods and a druid stone circle",
  footprintScale: 1,
  depthScale: 1,
  heightScale: 1,
  materials: {
    terrain: { color: "#284d2f", roughness: 0.95, metalness: 0, bump: "fine", bumpScale: 0.34, biomeSurface: true },
    mushroomCap: { color: "#c8473a", roughness: 0.72, metalness: 0.02, bump: "fine", bumpScale: 0.25 },
    mushroomSpot: { color: "#f4ead2", roughness: 0.85, metalness: 0 },
    mushroomStem: { color: "#e6d8b8", roughness: 0.88, metalness: 0, bump: "fine", bumpScale: 0.3 },
    bark: { color: "#5a3d26", roughness: 0.95, metalness: 0, bump: "wood", bumpScale: 0.6 },
    barkLight: { color: "#81603f", roughness: 0.9, metalness: 0, bump: "wood", bumpScale: 0.55 },
    moss: { color: "#4f8a3a", roughness: 0.94, metalness: 0, flatShading: true },
    leafDark: { color: "#1f5c3a", roughness: 0.9, metalness: 0, flatShading: true },
    leafMid: { color: "#35894a", roughness: 0.86, metalness: 0, flatShading: true },
    leafBright: { color: "#7ab648", roughness: 0.84, metalness: 0, flatShading: true },
    leafGold: { color: "#e0b144", roughness: 0.8, metalness: 0.05, flatShading: true },
    lantern: glow("#ffe49a", "#ffb43a", 2.9),
    glowCyan: glow("#a8fff0", "#34e0c4", 2.5),
    blossom: { color: "#f2a0b8", roughness: 0.82, metalness: 0, flatShading: true },
    stone: stone("#7a7d72", { roughness: 0.9 }),
    wood: { color: "#8a5a33", roughness: 0.88, metalness: 0.03, bump: "wood", bumpScale: 0.5 },
    water: { color: "#3fc0d4", roughness: 0.14, metalness: 0.1, transparent: true, opacity: 0.88, emissive: "#0a5f72", emissiveIntensity: 0.6 },
  },
};

const ARCANUM: HouseMiniatureConfig = {
  houseId: "ARCANUM",
  model: "arcanum",
  worldName: "Astralis, the Arcane Crystal Fortress",
  centrepiece: "Obsidian gothic cathedral-fortress with floating crystal orrery, rose window and levitating spire fragments",
  footprintScale: 0.98,
  depthScale: 1,
  heightScale: 1,
  materials: {
    terrain: { color: "#1d1533", roughness: 0.82, metalness: 0.12, bump: "fine", bumpScale: 0.3, biomeSurface: true },
    obsidian: { color: "#1d1830", roughness: 0.32, metalness: 0.35, bump: "stone", bumpScale: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.3 },
    stoneDark: stone("#322a52", { roughness: 0.62, metalness: 0.22 }),
    stonePurple: stone("#5a468e", { roughness: 0.55, metalness: 0.22 }),
    trim: metal("#b9b3d8", { roughness: 0.3 }),
    glowViolet: glow("#c9a4ff", "#8b5cf6", 2.8),
    glowMagenta: glow("#ff8ae0", "#e83fb4", 2.8),
    glowCyan: glow("#9ff4ff", "#22d3ee", 2.6),
    crystal: { color: "#b48cff", roughness: 0.1, metalness: 0.1, emissive: "#6d28d9", emissiveIntensity: 0.9, clearcoat: 1, clearcoatRoughness: 0.05, flatShading: true },
    crystalDark: { color: "#5b3bb5", roughness: 0.16, metalness: 0.2, emissive: "#3b1d8f", emissiveIntensity: 0.7, flatShading: true },
    gold: metal("#d8b25a", { roughness: 0.34 }),
    portal: glow("#d9c2ff", "#a855f7", 2.2),
    banner: { color: "#5b2a91", roughness: 0.84, doubleSided: true, bump: "fine", bumpScale: 0.2 },
  },
};

const IRONCLAD: HouseMiniatureConfig = {
  houseId: "IRONCLAD",
  model: "ironclad",
  worldName: "Tidebreaker, the Ironclad Ocean Bastion",
  centrepiece: "Riveted iron-and-bronze sea fortress with lighthouse beam, trident crest, harbor sluice and kraken tentacles around sea stacks",
  footprintScale: 1,
  depthScale: 1,
  heightScale: 1,
  materials: {
    terrain: { color: "#0d4257", roughness: 0.22, metalness: 0.08, bump: "ice", bumpScale: 0.32, biomeSurface: true },
    kelp: { color: "#2e7d5c", roughness: 0.88, metalness: 0, flatShading: true },
    coralPink: { color: "#ef7f9a", roughness: 0.7, metalness: 0.04, flatShading: true },
    iron: metal("#5a6772", { roughness: 0.5, bump: "stone", bumpScale: 0.35 }),
    ironDark: metal("#323d47", { roughness: 0.62, bump: "stone", bumpScale: 0.4 }),
    stone: stone("#6d6a63", { roughness: 0.9 }),
    bronze: metal("#c97832", { roughness: 0.4, bump: "fine", bumpScale: 0.25 }),
    rust: { color: "#8a4a24", roughness: 0.82, metalness: 0.35, bump: "fine", bumpScale: 0.4 },
    tealGlow: glow("#7df5e2", "#19c9b4", 2.7),
    water: { color: "#1b7f99", roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.86, emissive: "#0b4a5e", emissiveIntensity: 0.65 },
    waterFoam: { color: "#e6fbff", roughness: 0.8, metalness: 0, flatShading: true },
    sail: { color: "#e8dcc0", roughness: 0.88, metalness: 0, doubleSided: true, bump: "fine", bumpScale: 0.25 },
    wood: { color: "#6d4a2f", roughness: 0.88, metalness: 0.03, bump: "wood", bumpScale: 0.5 },
    coral: { color: "#ef7f52", roughness: 0.72, metalness: 0.04, flatShading: true },
    lanternGlow: glow("#ffe2a1", "#ffb547", 2.8),
  },
};

export const HOUSE_MINIATURE_CONFIGS: Readonly<Record<HouseId, HouseMiniatureConfig>> = {
  VALKYRIE,
  DRAKONIS,
  NORTHWOLF,
  ELDERGROVE,
  ARCANUM,
  IRONCLAD,
};

/** Deterministic board order matching HOUSES indices 0..5. */
export const HOUSE_MINIATURE_ORDER: readonly HouseId[] = [
  "VALKYRIE",
  "DRAKONIS",
  "NORTHWOLF",
  "ELDERGROVE",
  "ARCANUM",
  "IRONCLAD",
];

export function houseMiniatureConfig(houseId: HouseId): HouseMiniatureConfig {
  return HOUSE_MINIATURE_CONFIGS[houseId];
}

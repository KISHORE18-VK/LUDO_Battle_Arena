import type { HouseId } from "@/types";

/**
 * Board artwork palette sampled from the six-section reference board. It is
 * intentionally separate from the authoritative team `colourHex` catalogue:
 * logical house identity/colour names stay fixed, while the drawn arena uses
 * the reference's saturated fills and warm paper background.
 */
export const BOARD_PALETTE = {
  background: "#fef7ec",
  cell: "#ffffff",
  ink: "#000000",
  star: "#666666",
  /** Neutral dark base under the 3D biome terrain (house colour lives in slots). */
  houseBase: "#26221f",
} as const;

export const BOARD_HOUSE_COLOURS: Readonly<Record<HouseId, string>> = {
  VALKYRIE: "#f30e1f", // Red
  DRAKONIS: "#0070fe", // Blue
  NORTHWOLF: "#04ae3f", // Green
  ELDERGROVE: "#fed506", // Yellow
  ARCANUM: "#8f31c7", // Purple
  IRONCLAD: "#fd7d03", // Orange
};

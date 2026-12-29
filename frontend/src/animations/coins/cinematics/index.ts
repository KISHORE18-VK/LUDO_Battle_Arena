/* Capture & Victory Cinematics public surface (presentation only). */

export * from "./houseCinematicIdentity";
export * from "./roleMatchup";
export * from "./captureDialogue";
export * from "./cinematicTypes";
export * from "./cinematicTriggers";
export * from "./cinematicAudio";
export * from "./cinematicAnchors";
export * from "./cinematicEffects";
export {
  default as useCinematicDirector,
  type CinematicDirectorController,
  type UseCinematicDirectorOptions,
} from "./useCinematicDirector";
export {
  default as CinematicOverlayHost,
  type CinematicOverlayHostProps,
} from "./components/CinematicOverlayHost";
export {
  default as CaptureCinematicOverlay,
  type CaptureCinematicOverlayProps,
} from "./components/CaptureCinematicOverlay";
export {
  default as VictoryCinematicOverlay,
  type VictoryCinematicOverlayProps,
  ordinalLabel,
} from "./components/VictoryCinematicOverlay";
export {
  HouseRealm,
  HouseSigil,
  RoleProp,
  type HouseRealmProps,
  type HouseSigilProps,
  type RolePropProps,
} from "./components/CinematicArt";
export {
  default as CinematicCharacter,
  type CinematicCharacterMood,
  type CinematicCharacterProps,
} from "./components/CinematicCharacter";

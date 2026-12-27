export { default as Dice3D, type Dice3DProps } from "./components/Dice3D";
export { default as DiceCanvas, type DiceCanvasProps } from "./components/DiceCanvas";
export {
  default as useDiceAnimation,
  type DiceAnimationController,
  type DiceAnimationPhase,
  type UseDiceAnimationOptions,
} from "./hooks/useDiceAnimation";
export {
  default as useAuthoritativeDiceAnimation,
  type AuthoritativeDice,
  type UseAuthoritativeDiceOptions,
} from "./hooks/useAuthoritativeDiceAnimation";
export {
  DICE_BOUNCE_SEGMENTS,
  DICE_CAMERA,
  DICE_GEOMETRY,
  DICE_GROUND_Y,
  DICE_MAX_VALUE,
  DICE_MIN_VALUE,
  DICE_PIPS,
  DICE_REST_FACE,
  DICE_TIMING,
  getDiceRestOffset,
  type DiceRollSequence,
  type DiceValue,
  type PipPosition,
} from "./constants/diceConfig";
export {
  DICE_FACE_NORMALS,
  DICE_OPPOSITE_FACES,
  DICE_UP_AXIS,
  getFaceNormal,
  getFinalOrientation,
  getOrientationForFace,
  getTopFaceForOrientation,
  isValidDiceValue,
  slerpOrientation,
} from "./utils/diceOrientation";

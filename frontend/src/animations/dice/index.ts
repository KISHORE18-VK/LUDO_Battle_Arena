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
  DICE_BOARD,
  DICE_CAMERA,
  DICE_GEOMETRY,
  DICE_MAX_LIFT,
  DICE_MAX_VALUE,
  DICE_MIN_VALUE,
  DICE_PIPS,
  DICE_REST_FACE,
  DICE_SAFE_APOTHEM,
  DICE_TIMING,
  getDiceStaticAnchor,
  getDiceStaticYaw,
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
  getRestingOrientation,
  getTopFaceForOrientation,
  isValidDiceValue,
  slerpOrientation,
} from "./utils/diceOrientation";
export {
  createRollPlan,
  evaluateRollPose,
  isInsideSafeHex,
  clampToSafeHex,
  type DiceBounceArc,
  type DiceRollPlan,
  type RollPose,
  type Vec2,
} from "./utils/diceTrajectory";
export {
  createBoardProjection,
  createDiceCamera,
  distanceInsideBoardHex,
  projectPointToBoard,
  type BoardGroundPoint,
  type BoardPoint,
  type BoardProjection,
} from "./utils/boardProjection";
export {
  computeTumbleQuaternion,
  createTumbleScratch,
  getCubeSupportHeight,
  type TumbleScratch,
} from "./utils/diceMotion";

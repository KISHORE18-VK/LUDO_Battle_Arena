import { useEffect, useMemo } from "react";
import { CanvasTexture, Vector3 } from "three";
import {
  BOARD_SIZE,
  HOUSE_GEOMETRIES,
  HOUSE_SLOT_RADIUS,
} from "@/features/game/board/boardGeometry";
import type { BoardProjection } from "@/animations/dice/utils/boardProjection";
import { calculateHouseMiniaturePlacement } from "../utils/houseMiniaturePlacement";
import DrakonisCitadel from "./DrakonisCitadel";

interface HouseEnvironment3DProps {
  projection: BoardProjection;
  enableTerrain?: boolean;
  enableFeatures?: boolean;
}

/** Drakonis volcanic citadel, positioned from its real house polygon. */
export default function HouseEnvironment3D({ projection, enableTerrain = true, enableFeatures = true }: HouseEnvironment3DProps) {
  const stoneBump = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 96;
    const context = canvas.getContext("2d");
    if (!context) return null;
    let seed = 19;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const image = context.createImageData(canvas.width, canvas.height);
    for (let index = 0; index < image.data.length; index += 4) {
      const value = Math.round(72 + random() * 142);
      image.data[index] = value;
      image.data[index + 1] = value;
      image.data[index + 2] = value;
      image.data[index + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    context.strokeStyle = "rgba(20, 20, 20, .82)";
    context.lineWidth = 1.2;
    context.beginPath();
    context.moveTo(13, 0); context.lineTo(9, 23); context.lineTo(16, 38);
    context.moveTo(68, 7); context.lineTo(61, 18); context.lineTo(66, 33);
    context.moveTo(37, 52); context.lineTo(42, 67); context.lineTo(35, 91);
    context.stroke();
    const texture = new CanvasTexture(canvas);
    texture.repeat.set(2, 2);
    return texture;
  }, []);
  useEffect(() => () => stoneBump?.dispose(), [stoneBump]);

  const placement = useMemo(() => {
    const house = HOUSE_GEOMETRIES.find((entry) => entry.houseId === "DRAKONIS");
    if (!house) return null;
    return calculateHouseMiniaturePlacement(house.polygon, { coinRadius: HOUSE_SLOT_RADIUS });
  }, []);

  const miniature = useMemo(() => {
    if (!placement) return null;
    const { center, maxFootprintRadius } = placement;
    const ground = projection.boardToGround(center.x, center.y);
    const onePixel = projection.boardToGround(center.x + 1, center.y);
    const worldPerPixel = Math.hypot(onePixel.x - ground.x, onePixel.z - ground.z);
    // Aim the actual gateway toward the shared gameplay camera so its opening
    // and stairs remain visible at the normal board view.
    const cameraFacing = new Vector3(
      projection.camera.position.x - ground.x,
      0,
      projection.camera.position.z - ground.z,
    );
    const screenY = (worldY: number) => {
      const ndcY = new Vector3(ground.x, worldY, ground.z).project(projection.camera).y;
      return (1 - ndcY) * (BOARD_SIZE / 2);
    };
    const baseline = screenY(0);
    let low = 0;
    let high = 1;
    while (Math.abs(screenY(high) - baseline) < 44 && high < 8) high *= 2;
    for (let index = 0; index < 20; index += 1) {
      const candidate = (low + high) * 0.5;
      if (Math.abs(screenY(candidate) - baseline) < 44) low = candidate;
      else high = candidate;
    }
    return {
      position: [ground.x, 0, ground.z] as [number, number, number],
      yaw: Math.atan2(cameraFacing.x, cameraFacing.z),
      width: worldPerPixel * maxFootprintRadius * 1.72,
      depth: worldPerPixel * maxFootprintRadius * 1.56,
      height: (low + high) * 0.5,
      unit: worldPerPixel,
    };
  }, [placement, projection]);

  if (!miniature) return null;
  return (
    <group position={miniature.position} rotation={[0, miniature.yaw, 0]}>
      <DrakonisCitadel
        width={miniature.width}
        depth={miniature.depth}
        height={miniature.height}
        unit={miniature.unit}
        stoneBump={stoneBump}
        enableTerrain={enableTerrain}
        enableFeatures={enableFeatures}
      />
    </group>
  );
}

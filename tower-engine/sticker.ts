import { type Matrix3, type Vector3, transformVector } from "./orientation";

export type StickerId = string;
export type TowerColour = "white" | "yellow" | "red" | "orange" | "blue" | "green";

export interface Sticker {
  readonly id: StickerId;
  readonly pieceId: string;
  readonly colour: TowerColour;
  readonly localPosition: Vector3;
  readonly localNormal: Vector3;
}

export interface WorldSticker extends Sticker {
  readonly worldPosition: Vector3;
  readonly worldNormal: Vector3;
}

export function deriveWorldSticker(
  sticker: Sticker,
  mechanismPosition: Vector3,
  orientation: Matrix3,
): WorldSticker {
  const offset = transformVector(orientation, sticker.localPosition);
  return {
    ...sticker,
    worldPosition: [
      mechanismPosition[0] + offset[0],
      mechanismPosition[1] + offset[1],
      mechanismPosition[2] + offset[2],
    ],
    worldNormal: transformVector(orientation, sticker.localNormal),
  };
}


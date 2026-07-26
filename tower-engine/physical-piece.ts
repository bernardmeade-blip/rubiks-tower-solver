import { type Matrix3, type Vector3, transformVector } from "./orientation";

export type PieceId = string;
export type PieceKind = "centre" | "extension";

export interface LocalCuboid {
  readonly id: string;
  readonly centre: Vector3;
  readonly size: Vector3;
}

export interface PhysicalPiece {
  readonly id: PieceId;
  readonly kind: PieceKind;
  readonly solvedMechanismPosition: Vector3;
  readonly localGeometry: readonly LocalCuboid[];
  readonly stickerIds: readonly string[];
}

export interface PieceTransform {
  readonly mechanismPosition: Vector3;
  readonly orientation: Matrix3;
}

export interface WorldCuboid extends LocalCuboid {
  readonly pieceId: PieceId;
  readonly worldCentre: Vector3;
  readonly orientation: Matrix3;
}

export function deriveWorldGeometry(piece: PhysicalPiece, transform: PieceTransform): WorldCuboid[] {
  return piece.localGeometry.map((cuboid) => {
    const offset = transformVector(transform.orientation, cuboid.centre);
    return {
      ...cuboid,
      pieceId: piece.id,
      worldCentre: [
        transform.mechanismPosition[0] + offset[0],
        transform.mechanismPosition[1] + offset[1],
        transform.mechanismPosition[2] + offset[2],
      ],
      orientation: transform.orientation,
    };
  });
}


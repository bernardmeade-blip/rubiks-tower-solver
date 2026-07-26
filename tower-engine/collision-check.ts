import { matrixMultiply, rotateAround, rotationMatrix, type Matrix3, type Vector3 } from "./orientation";
import { deriveWorldGeometry, type WorldCuboid } from "./physical-piece";
import { type PuzzleDefinition } from "./puzzle-definition";
import { type PuzzleState } from "./puzzle-state";
import { type TowerMove } from "./move-definition";

type OBB = { centre: Vector3; axes: [Vector3, Vector3, Vector3]; half: Vector3; pieceId: string };

const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const column = (matrix: Matrix3, index: number): Vector3 => [matrix[0][index], matrix[1][index], matrix[2][index]];

const toObb = (cuboid: WorldCuboid): OBB => ({
  centre: cuboid.worldCentre,
  axes: [column(cuboid.orientation, 0), column(cuboid.orientation, 1), column(cuboid.orientation, 2)],
  half: [cuboid.size[0] / 2, cuboid.size[1] / 2, cuboid.size[2] / 2],
  pieceId: cuboid.pieceId,
});

// Separating-axis test for two oriented boxes. A small tolerance represents the
// real puzzle's plastic clearance and permits face-to-face contact at a cut.
function boxesOverlap(a: OBB, b: OBB): boolean {
  const epsilon = 1e-7;
  const r = Array.from({ length: 3 }, (_, i) => Array.from({ length: 3 }, (_, j) => dot(a.axes[i], b.axes[j])));
  const absR = r.map((row) => row.map((value) => Math.abs(value) + epsilon));
  const delta: Vector3 = [b.centre[0] - a.centre[0], b.centre[1] - a.centre[1], b.centre[2] - a.centre[2]];
  const t = a.axes.map((axis) => dot(delta, axis));

  for (let i = 0; i < 3; i++) {
    const ra = a.half[i];
    const rb = b.half[0] * absR[i][0] + b.half[1] * absR[i][1] + b.half[2] * absR[i][2];
    if (Math.abs(t[i]) >= ra + rb) return false;
  }
  for (let j = 0; j < 3; j++) {
    const ra = a.half[0] * absR[0][j] + a.half[1] * absR[1][j] + a.half[2] * absR[2][j];
    const rb = b.half[j];
    if (Math.abs(t[0] * r[0][j] + t[1] * r[1][j] + t[2] * r[2][j]) >= ra + rb) return false;
  }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const i1 = (i + 1) % 3, i2 = (i + 2) % 3;
    const j1 = (j + 1) % 3, j2 = (j + 2) % 3;
    const ra = a.half[i1] * absR[i2][j] + a.half[i2] * absR[i1][j];
    const rb = b.half[j1] * absR[i][j2] + b.half[j2] * absR[i][j1];
    const projection = Math.abs(t[i2] * r[i1][j] - t[i1] * r[i2][j]);
    if (projection >= ra + rb) return false;
  }
  return true;
}

export interface CollisionResult {
  readonly collides: boolean;
  readonly atDegrees?: number;
  readonly movingPieceId?: string;
  readonly stationaryPieceId?: string;
}

export function checkRotationalPath(
  definition: PuzzleDefinition,
  state: PuzzleState,
  move: TowerMove,
  sampleStepDegrees = 7.5,
): CollisionResult {
  const affected = new Set(move.affectedPieceIds);
  const stationary = Object.values(state.pieces).filter((piece) => !affected.has(piece.id)).flatMap((piece) =>
    deriveWorldGeometry(definition.pieces[piece.id], piece).map(toObb),
  );
  const totalDegrees = move.direction * move.angle;
  const samples = Math.max(1, Math.ceil(move.angle / sampleStepDegrees));

  for (let sample = 1; sample <= samples; sample++) {
    const degrees = totalDegrees * sample / samples;
    const turn = rotationMatrix(move.axis, degrees);
    const moving = move.affectedPieceIds.flatMap((pieceId) => {
      const piece = state.pieces[pieceId];
      return deriveWorldGeometry(definition.pieces[pieceId], {
        mechanismPosition: rotateAround(piece.mechanismPosition, move.centre, move.axis, degrees),
        orientation: matrixMultiply(turn, piece.orientation),
      }).map(toObb);
    });
    for (const movingBox of moving) for (const stationaryBox of stationary) {
      if (boxesOverlap(movingBox, stationaryBox)) {
        return {
          collides: true,
          atDegrees: Math.round(Math.abs(degrees) * 10) / 10,
          movingPieceId: movingBox.pieceId,
          stationaryPieceId: stationaryBox.pieceId,
        };
      }
    }
  }
  return { collides: false };
}


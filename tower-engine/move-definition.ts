import { type Axis, type Vector3 } from "./orientation";
import { type MechanismLayer, type PuzzleDefinition } from "./puzzle-definition";
import { type PieceId } from "./physical-piece";
import { type PuzzleState } from "./puzzle-state";

export interface TowerMove {
  readonly id: string;
  readonly notation: string;
  readonly axis: Axis;
  readonly direction: 1 | -1;
  readonly angle: 90 | 180;
  readonly centre: Vector3;
  readonly selectedMechanismLayer: MechanismLayer;
  readonly affectedPieceIds: readonly PieceId[];
}

const pieceMatchesOrbit = (kind: "centre" | "extension", orbit: MechanismLayer["orbit"]) => orbit === "both" || orbit === kind;

export function createMove(
  definition: PuzzleDefinition,
  state: PuzzleState,
  layerId: string,
  direction: 1 | -1,
  angle: 90 | 180,
): TowerMove {
  const layer = definition.layers.find((candidate) => candidate.id === layerId);
  if (!layer) throw new Error(`Unknown mechanism layer ${layerId}`);
  const axisIndex = { x: 0, y: 1, z: 2 }[layer.axis];
  const affectedPieceIds = Object.values(state.pieces)
    .filter((piece) => {
      const definitionPiece = definition.pieces[piece.id];
      return pieceMatchesOrbit(definitionPiece.kind, layer.orbit)
        && Math.abs(piece.mechanismPosition[axisIndex] - layer.coordinate) < 1e-8;
    })
    .map((piece) => piece.id)
    .sort();
  const suffix = angle === 180 ? "2" : direction === layer.defaultDirection ? "" : "′";
  return {
    id: `${layer.id}:${angle}:${direction}`,
    notation: `${layer.shortLabel}${suffix}`,
    axis: layer.axis,
    direction,
    angle,
    centre: [0, 0, 0],
    selectedMechanismLayer: layer,
    affectedPieceIds,
  };
}

export function offeredMoves(definition: PuzzleDefinition, state: PuzzleState): TowerMove[] {
  return definition.layers.flatMap((layer) => [
    createMove(definition, state, layer.id, layer.defaultDirection, 90),
    createMove(definition, state, layer.id, 1, 180),
    createMove(definition, state, layer.id, layer.defaultDirection === 1 ? -1 : 1, 90),
  ]);
}

export function inverseMove(move: TowerMove): TowerMove {
  if (move.angle === 180) return { ...move };
  return {
    ...move,
    id: `${move.selectedMechanismLayer.id}:90:${move.direction === 1 ? -1 : 1}`,
    direction: move.direction === 1 ? -1 : 1,
    notation: move.notation.endsWith("′") ? move.notation.slice(0, -1) : `${move.notation}′`,
  };
}


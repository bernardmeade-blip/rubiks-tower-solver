import { checkRotationalPath } from "./collision-check";
import { matrixMultiply, rotateAround, rotationMatrix, vectorKey } from "./orientation";
import { deriveWorldGeometry } from "./physical-piece";
import { type PuzzleDefinition } from "./puzzle-definition";
import { type PuzzleState } from "./puzzle-state";
import { createMove, offeredMoves, type TowerMove } from "./move-definition";

export interface MoveLegalityResult {
  readonly legal: boolean;
  readonly reason: string | null;
  readonly move: TowerMove;
  readonly nextState: PuzzleState | null;
}

function shapeSignature(definition: PuzzleDefinition, state: PuzzleState): string {
  return Object.values(state.pieces)
    .flatMap((piece) => deriveWorldGeometry(definition.pieces[piece.id], piece).map((cuboid) => vectorKey(cuboid.worldCentre)))
    .sort()
    .join("|");
}

function reject(state: PuzzleState, move: TowerMove, reason: string): MoveLegalityResult {
  return { legal: false, reason, move, nextState: { ...state, lastRejectedMoveReason: reason } };
}

export function evaluateMove(
  definition: PuzzleDefinition,
  state: PuzzleState,
  move: TowerMove,
): MoveLegalityResult {
  if (state.definitionId !== definition.id) return reject(state, move, "Move and state use different puzzle definitions");
  if (move.angle !== 90 && move.angle !== 180) return reject(state, move, "The mechanism permits only 90° and 180° turns");
  const expected = createMove(definition, state, move.selectedMechanismLayer.id, move.direction, move.angle);
  if (expected.affectedPieceIds.join("|") !== [...move.affectedPieceIds].sort().join("|")) {
    return reject(state, move, "The selected physical pieces no longer match this mechanism layer");
  }
  const expectedCount = move.selectedMechanismLayer.orbit === "both" ? 8 : 4;
  if (move.affectedPieceIds.length !== expectedCount) {
    return reject(state, move, `The ${move.selectedMechanismLayer.label} is not mechanically connected to ${expectedCount} pieces`);
  }

  const collision = checkRotationalPath(definition, state, move);
  if (collision.collides) {
    return reject(state, move, `Blocked at ${collision.atDegrees}°: ${collision.movingPieceId} would strike ${collision.stationaryPieceId}`);
  }

  const turn = rotationMatrix(move.axis, move.direction * move.angle);
  const affected = new Set(move.affectedPieceIds);
  const pieces = Object.fromEntries(Object.values(state.pieces).map((piece) => [piece.id, affected.has(piece.id) ? {
    ...piece,
    mechanismPosition: rotateAround(piece.mechanismPosition, move.centre, move.axis, move.direction * move.angle),
    orientation: matrixMultiply(turn, piece.orientation),
  } : piece]));
  const next: PuzzleState = {
    ...state,
    revision: state.revision + 1,
    pieces,
    lastRejectedMoveReason: null,
    moveHistory: state.moveHistory,
  };

  const pieceIds = Object.keys(next.pieces);
  const stickerIds = Object.keys(next.stickers);
  if (new Set(pieceIds).size !== Object.keys(definition.pieces).length) return reject(state, move, "Piece inventory changed during the move");
  if (new Set(stickerIds).size !== Object.keys(definition.stickers).length) return reject(state, move, "Sticker inventory changed during the move");
  for (const kind of ["centre", "extension"] as const) {
    const positions = Object.values(next.pieces).filter((piece) => definition.pieces[piece.id].kind === kind).map((piece) => vectorKey(piece.mechanismPosition));
    if (new Set(positions).size !== 8) return reject(state, move, `${kind} mechanism positions overlap after the move`);
  }
  const occupied = Object.values(next.pieces).flatMap((piece) => deriveWorldGeometry(definition.pieces[piece.id], piece).map((cuboid) => vectorKey(cuboid.worldCentre)));
  if (new Set(occupied).size !== occupied.length) return reject(state, move, "Physical piece geometry overlaps after the move");

  const signature = shapeSignature(definition, next);
  return {
    legal: true,
    reason: null,
    move,
    nextState: {
      ...next,
      moveHistory: [...state.moveHistory, { moveId: move.id, notation: move.notation, resultingShape: signature }],
    },
  };
}

export function applyMove(definition: PuzzleDefinition, state: PuzzleState, move: TowerMove): PuzzleState {
  const result = evaluateMove(definition, state, move);
  if (!result.legal || !result.nextState) throw new Error(result.reason ?? "Move is not legal");
  return result.nextState;
}

export function currentlyLegalMoves(definition: PuzzleDefinition, state: PuzzleState): TowerMove[] {
  return offeredMoves(definition, state).filter((move) => evaluateMove(definition, state, move).legal);
}


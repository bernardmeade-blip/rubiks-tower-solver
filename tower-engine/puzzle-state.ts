import { IDENTITY_ORIENTATION, type Matrix3, type Vector3 } from "./orientation";
import { type PuzzleDefinition } from "./puzzle-definition";
import { type PieceId } from "./physical-piece";
import { type Sticker, type StickerId, type TowerColour } from "./sticker";

export interface PieceState {
  readonly id: PieceId;
  readonly mechanismPosition: Vector3;
  readonly orientation: Matrix3;
}

export interface MoveHistoryEntry {
  readonly moveId: string;
  readonly notation: string;
  readonly resultingShape: string;
}

export interface PuzzleState {
  readonly definitionId: PuzzleDefinition["id"];
  readonly revision: number;
  readonly pieces: Readonly<Record<PieceId, PieceState>>;
  readonly stickers: Readonly<Record<StickerId, Sticker>>;
  readonly moveHistory: readonly MoveHistoryEntry[];
  readonly lastRejectedMoveReason: string | null;
}

const cloneMatrix = (matrix: Matrix3): Matrix3 => matrix.map((row) => [...row]) as unknown as Matrix3;

export function createSolvedState(definition: PuzzleDefinition): PuzzleState {
  return {
    definitionId: definition.id,
    revision: 0,
    pieces: Object.fromEntries(Object.values(definition.pieces).map((piece) => [piece.id, {
      id: piece.id,
      mechanismPosition: [...piece.solvedMechanismPosition] as unknown as Vector3,
      orientation: cloneMatrix(IDENTITY_ORIENTATION),
    }])),
    stickers: Object.fromEntries(Object.values(definition.stickers).map((sticker) => [sticker.id, {
      ...sticker,
      localPosition: [...sticker.localPosition] as unknown as Vector3,
      localNormal: [...sticker.localNormal] as unknown as Vector3,
    }])),
    moveHistory: [],
    lastRejectedMoveReason: null,
  };
}

export function clonePuzzleState(state: PuzzleState): PuzzleState {
  return {
    ...state,
    pieces: Object.fromEntries(Object.values(state.pieces).map((piece) => [piece.id, {
      ...piece,
      mechanismPosition: [...piece.mechanismPosition] as unknown as Vector3,
      orientation: cloneMatrix(piece.orientation),
    }])),
    stickers: Object.fromEntries(Object.values(state.stickers).map((sticker) => [sticker.id, {
      ...sticker,
      localPosition: [...sticker.localPosition] as unknown as Vector3,
      localNormal: [...sticker.localNormal] as unknown as Vector3,
    }])),
    moveHistory: state.moveHistory.map((entry) => ({ ...entry })),
  };
}

export function paintSticker(state: PuzzleState, stickerId: StickerId, colour: TowerColour): PuzzleState {
  const sticker = state.stickers[stickerId];
  if (!sticker) throw new Error(`Unknown sticker ${stickerId}`);
  return {
    ...state,
    revision: state.revision + 1,
    stickers: { ...state.stickers, [stickerId]: { ...sticker, colour } },
  };
}


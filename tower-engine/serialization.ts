import { type PuzzleState } from "./puzzle-state";

const rounded = (value: number) => Math.round(value * 1e8) / 1e8;

export function canonicalState(state: PuzzleState): string {
  return JSON.stringify({
    definitionId: state.definitionId,
    pieces: Object.values(state.pieces).sort((a, b) => a.id.localeCompare(b.id)).map((piece) => ({
      id: piece.id,
      mechanismPosition: piece.mechanismPosition.map(rounded),
      orientation: piece.orientation.map((row) => row.map(rounded)),
    })),
    stickers: Object.values(state.stickers).sort((a, b) => a.id.localeCompare(b.id)).map((sticker) => ({
      id: sticker.id,
      pieceId: sticker.pieceId,
      colour: sticker.colour,
      localPosition: sticker.localPosition,
      localNormal: sticker.localNormal,
    })),
  });
}

export function serializeState(state: PuzzleState): string {
  return JSON.stringify(state);
}

export function deserializeState(serialized: string): PuzzleState {
  return JSON.parse(serialized) as PuzzleState;
}


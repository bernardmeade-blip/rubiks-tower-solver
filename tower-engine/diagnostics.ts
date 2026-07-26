import { deriveWorldGeometry } from "./physical-piece";
import { type PuzzleDefinition } from "./puzzle-definition";
import { type PuzzleState } from "./puzzle-state";
import { canonicalState } from "./serialization";
import { deriveWorldSticker } from "./sticker";
import { currentlyLegalMoves } from "./move-legality";
import { orientationKey, vectorKey } from "./orientation";

export interface PieceDiagnostic {
  readonly id: string;
  readonly kind: string;
  readonly mechanismPosition: string;
  readonly worldPosition: string;
  readonly orientation: string;
  readonly extensionDirection: string;
  readonly stickerNormals: string;
}

export function currentShapeSignature(definition: PuzzleDefinition, state: PuzzleState): string {
  return Object.values(state.pieces).flatMap((piece) =>
    deriveWorldGeometry(definition.pieces[piece.id], piece).map((cuboid) => vectorKey(cuboid.worldCentre)),
  ).sort().join("|");
}

export function pieceDiagnostics(definition: PuzzleDefinition, state: PuzzleState): PieceDiagnostic[] {
  return Object.values(state.pieces).sort((a, b) => a.id.localeCompare(b.id)).map((piece) => {
    const physical = definition.pieces[piece.id];
    const geometry = deriveWorldGeometry(physical, piece);
    const stickers = physical.stickerIds.map((id) => deriveWorldSticker(state.stickers[id], piece.mechanismPosition, piece.orientation));
    const extension = physical.kind === "extension"
      ? geometry[0].worldCentre.map((value, index) => value - piece.mechanismPosition[index])
      : [0, 0, 0];
    return {
      id: piece.id,
      kind: physical.kind,
      mechanismPosition: vectorKey(piece.mechanismPosition),
      worldPosition: vectorKey(geometry[0].worldCentre),
      orientation: orientationKey(piece.orientation),
      extensionDirection: vectorKey(extension as [number, number, number]),
      stickerNormals: stickers.map((sticker) => vectorKey(sticker.worldNormal)).join(" · "),
    };
  });
}

export function diagnosticsSnapshot(definition: PuzzleDefinition, state: PuzzleState) {
  return {
    shapeSignature: currentShapeSignature(definition, state),
    legalMoves: currentlyLegalMoves(definition, state).map((move) => move.notation),
    rejectedMoveReason: state.lastRejectedMoveReason,
    moveHistory: state.moveHistory,
    pieces: pieceDiagnostics(definition, state),
    canonicalState: canonicalState(state),
  };
}


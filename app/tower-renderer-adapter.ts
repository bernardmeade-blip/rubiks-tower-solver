import { deriveWorldGeometry } from "../tower-engine/physical-piece";
import { type Matrix3, type Vector3 } from "../tower-engine/orientation";
import { type PuzzleDefinition } from "../tower-engine/puzzle-definition";
import { type PuzzleState } from "../tower-engine/puzzle-state";
import { type TowerColour } from "../tower-engine/sticker";

export interface RenderSticker {
  readonly id: string;
  readonly colour: TowerColour;
  readonly localPosition: Vector3;
  readonly localNormal: Vector3;
}

export interface RenderPiece {
  readonly id: string;
  readonly kind: "centre" | "extension";
  readonly worldPosition: Vector3;
  readonly orientation: Matrix3;
  readonly stickers: readonly RenderSticker[];
}

export function buildRenderPieces(definition: PuzzleDefinition, state: PuzzleState): RenderPiece[] {
  return Object.values(state.pieces).sort((a, b) => a.id.localeCompare(b.id)).map((piece) => {
    const physical = definition.pieces[piece.id];
    const cuboid = deriveWorldGeometry(physical, piece)[0];
    const localCubeCentre = physical.localGeometry[0].centre;
    return {
      id: piece.id,
      kind: physical.kind,
      worldPosition: cuboid.worldCentre,
      orientation: piece.orientation,
      stickers: physical.stickerIds.map((id) => {
        const sticker = state.stickers[id];
        return {
          id,
          colour: sticker.colour,
          localPosition: [
            sticker.localPosition[0] - localCubeCentre[0],
            sticker.localPosition[1] - localCubeCentre[1],
            sticker.localPosition[2] - localCubeCentre[2],
          ],
          localNormal: sticker.localNormal,
        };
      }),
    };
  });
}


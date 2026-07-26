import { transformVector, type Vector3 } from "./orientation";
import { type PuzzleDefinition } from "./puzzle-definition";
import { type PuzzleState } from "./puzzle-state";
import { type TowerColour } from "./sticker";

export type TowerFace = "U" | "D" | "F" | "B" | "L" | "R";
export type TowerColourScheme = Readonly<Record<TowerFace, TowerColour>>;

export const TOWER_FACES: readonly TowerFace[] = ["U", "D", "F", "B", "L", "R"];
export const FACE_NORMALS: Readonly<Record<TowerFace, Vector3>> = {
  U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], L: [-1, 0, 0], R: [1, 0, 0],
};

const colours: readonly TowerColour[] = ["white", "yellow", "red", "orange", "blue", "green"];

const determinant = ([a, b, c]: readonly Vector3[]) =>
  a[0] * (b[1] * c[2] - b[2] * c[1])
  - b[0] * (a[1] * c[2] - a[2] * c[1])
  + c[0] * (a[1] * b[2] - a[2] * b[1]);

export function faceFromNormal(normal: Vector3): TowerFace {
  if (normal[0] === 1) return "R";
  if (normal[0] === -1) return "L";
  if (normal[1] === 1) return "U";
  if (normal[1] === -1) return "D";
  if (normal[2] === 1) return "F";
  if (normal[2] === -1) return "B";
  throw new Error(`Sticker normal ${normal.join(",")} is not aligned to a tower face`);
}

export interface ColourMapAnalysis {
  readonly valid: boolean;
  readonly reason: string | null;
  readonly counts: Readonly<Record<TowerColour, number>>;
  readonly endColours: readonly TowerColour[];
  readonly opposite: Readonly<Partial<Record<TowerColour, TowerColour>>>;
  readonly candidateSchemes: readonly TowerColourScheme[];
  readonly recommendedScheme: TowerColourScheme | null;
}

function schemeKey(scheme: TowerColourScheme): string {
  return TOWER_FACES.map((face) => scheme[face]).join("|");
}

function scoreScheme(definition: PuzzleDefinition, state: PuzzleState, scheme: TowerColourScheme): number {
  const colourFace = new Map<TowerColour, TowerFace>(TOWER_FACES.map((face) => [scheme[face], face]));
  let score = 0;
  for (const piece of Object.values(state.pieces)) {
    for (const stickerId of definition.pieces[piece.id].stickerIds) {
      const sticker = state.stickers[stickerId];
      const worldFace = faceFromNormal(transformVector(piece.orientation, sticker.localNormal));
      if (colourFace.get(sticker.colour) === worldFace) score += 1;
    }
  }
  return score;
}

function hasPhysicalHandedness(definition: PuzzleDefinition, state: PuzzleState, scheme: TowerColourScheme): boolean {
  const targetNormal = new Map<TowerColour, Vector3>(TOWER_FACES.map((face) => [scheme[face], FACE_NORMALS[face]]));
  return Object.values(definition.pieces).filter((piece) => piece.kind === "extension").every((piece) => {
    const stickers = piece.stickerIds.map((id) => state.stickers[id]).sort((a, b) => a.colour.localeCompare(b.colour));
    if (new Set(stickers.map((sticker) => sticker.colour)).size !== 3) return false;
    const localSign = Math.sign(determinant(stickers.map((sticker) => sticker.localNormal)));
    const target = stickers.map((sticker) => targetNormal.get(sticker.colour));
    return target.every(Boolean) && localSign === Math.sign(determinant(target as Vector3[]));
  });
}

export function analyseColourMap(definition: PuzzleDefinition, state: PuzzleState): ColourMapAnalysis {
  const counts = Object.fromEntries(colours.map((colour) => [colour, 0])) as Record<TowerColour, number>;
  for (const sticker of Object.values(state.stickers)) counts[sticker.colour] += 1;
  const endColours = colours.filter((colour) => counts[colour] === 4);
  const sideColours = colours.filter((colour) => counts[colour] === 8);
  const emptyResult = (reason: string): ColourMapAnalysis => ({
    valid: false, reason, counts, endColours, opposite: {}, candidateSchemes: [], recommendedScheme: null,
  });
  if (endColours.length !== 2 || sideColours.length !== 4) {
    return emptyResult("A 2×2×4 tower needs two colours with 4 stickers and four colours with 8 stickers");
  }

  const adjacent = new Map<TowerColour, Set<TowerColour>>(colours.map((colour) => [colour, new Set()]));
  for (const piece of Object.values(definition.pieces)) {
    const pieceColours = piece.stickerIds.map((id) => state.stickers[id].colour);
    if (new Set(pieceColours).size !== pieceColours.length) return emptyResult(`${piece.id} repeats a colour on one physical piece`);
    for (const first of pieceColours) for (const second of pieceColours) if (first !== second) adjacent.get(first)!.add(second);
  }
  const opposite: Partial<Record<TowerColour, TowerColour>> = {};
  for (const colour of colours) {
    const candidates = colours.filter((other) => other !== colour && !adjacent.get(colour)!.has(other));
    if (candidates.length !== 1) return emptyResult(`The pieces do not establish one opposite colour for ${colour}`);
    opposite[colour] = candidates[0];
  }
  if (opposite[endColours[0]] !== endColours[1]) return emptyResult("The two four-sticker end colours must be opposite");

  const candidates = new Map<string, TowerColourScheme>();
  for (const top of endColours) {
    const bottom = opposite[top]!;
    for (const front of sideColours) {
      const back = opposite[front]!;
      const remaining = sideColours.filter((colour) => colour !== front && colour !== back);
      for (const left of remaining) {
        const right = opposite[left]!;
        const scheme: TowerColourScheme = { U: top, D: bottom, F: front, B: back, L: left, R: right };
        if (hasPhysicalHandedness(definition, state, scheme)) candidates.set(schemeKey(scheme), scheme);
      }
    }
  }
  const candidateSchemes = [...candidates.values()].sort((a, b) => scoreScheme(definition, state, b) - scoreScheme(definition, state, a));
  if (!candidateSchemes.length) return emptyResult("The colour order on the corner pieces is mirrored or otherwise physically inconsistent");
  return {
    valid: true,
    reason: null,
    counts,
    endColours,
    opposite,
    candidateSchemes,
    recommendedScheme: candidateSchemes[0],
  };
}

export function isSolvedByColour(definition: PuzzleDefinition, state: PuzzleState, scheme: TowerColourScheme): boolean {
  for (const piece of Object.values(state.pieces)) {
    for (const stickerId of definition.pieces[piece.id].stickerIds) {
      const sticker = state.stickers[stickerId];
      const face = faceFromNormal(transformVector(piece.orientation, sticker.localNormal));
      if (sticker.colour !== scheme[face]) return false;
    }
  }
  return true;
}

import { type Axis, IDENTITY_ORIENTATION, type Vector3 } from "./orientation";
import { type PhysicalPiece, type PieceKind } from "./physical-piece";
import { type Sticker, type TowerColour } from "./sticker";

export type MechanismOrbit = PieceKind | "both";

export interface MechanismLayer {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly axis: Axis;
  readonly coordinate: -0.5 | 0.5;
  readonly orbit: MechanismOrbit;
  readonly defaultDirection: 1 | -1;
  readonly category: "long" | "end" | "inner";
}

export interface PuzzleDefinition {
  readonly id: "rubiks-tower-2x2x4";
  readonly dimensions: readonly [2, 2, 4];
  readonly pieces: Readonly<Record<string, PhysicalPiece>>;
  readonly stickers: Readonly<Record<string, Sticker>>;
  readonly layers: readonly MechanismLayer[];
}

const defaultScheme: Record<"U" | "D" | "F" | "B" | "L" | "R", TowerColour> = {
  U: "white",
  D: "blue",
  F: "green",
  B: "yellow",
  L: "orange",
  R: "red",
};

const faceForNormal = ([x, y, z]: Vector3): keyof typeof defaultScheme => {
  if (x === 1) return "R";
  if (x === -1) return "L";
  if (y === 1) return "U";
  if (y === -1) return "D";
  if (z === 1) return "F";
  return "B";
};

const signs = [-1, 1] as const;

export const TOWER_2X2X4_LAYERS: readonly MechanismLayer[] = [
  { id: "R", label: "Right long side", shortLabel: "R", axis: "x", coordinate: 0.5, orbit: "both", defaultDirection: 1, category: "long" },
  { id: "L", label: "Left long side", shortLabel: "L", axis: "x", coordinate: -0.5, orbit: "both", defaultDirection: -1, category: "long" },
  { id: "F", label: "Front long side", shortLabel: "F", axis: "z", coordinate: 0.5, orbit: "both", defaultDirection: -1, category: "long" },
  { id: "B", label: "Back long side", shortLabel: "B", axis: "z", coordinate: -0.5, orbit: "both", defaultDirection: 1, category: "long" },
  { id: "U", label: "Top end", shortLabel: "U", axis: "y", coordinate: 0.5, orbit: "extension", defaultDirection: 1, category: "end" },
  { id: "D", label: "Bottom end", shortLabel: "D", axis: "y", coordinate: -0.5, orbit: "extension", defaultDirection: -1, category: "end" },
  { id: "u", label: "Upper inner layer", shortLabel: "u", axis: "y", coordinate: 0.5, orbit: "centre", defaultDirection: 1, category: "inner" },
  { id: "d", label: "Lower inner layer", shortLabel: "d", axis: "y", coordinate: -0.5, orbit: "centre", defaultDirection: -1, category: "inner" },
];

export function createTower2x2x4Definition(
  scheme: typeof defaultScheme = defaultScheme,
): PuzzleDefinition {
  const pieces: Record<string, PhysicalPiece> = {};
  const stickers: Record<string, Sticker> = {};

  for (const ySign of signs) for (const xSign of signs) for (const zSign of signs) {
    const mechanismPosition: Vector3 = [xSign * 0.5, ySign * 0.5, zSign * 0.5];
    for (const kind of ["centre", "extension"] as const) {
      const pieceId = `${kind[0]}:${xSign > 0 ? "+" : "-"}${ySign > 0 ? "+" : "-"}${zSign > 0 ? "+" : "-"}`;
      const cubeCentre: Vector3 = kind === "centre" ? [0, 0, 0] : [0, ySign, 0];
      const normals: Vector3[] = [
        [xSign, 0, 0],
        [0, 0, zSign],
        ...(kind === "extension" ? [[0, ySign, 0] as Vector3] : []),
      ];
      const stickerIds = normals.map((normal) => {
        const face = faceForNormal(normal);
        const id = `${pieceId}:${face}`;
        stickers[id] = {
          id,
          pieceId,
          colour: scheme[face],
          localPosition: [
            cubeCentre[0] + normal[0] * 0.5,
            cubeCentre[1] + normal[1] * 0.5,
            cubeCentre[2] + normal[2] * 0.5,
          ],
          localNormal: normal,
        };
        return id;
      });
      pieces[pieceId] = {
        id: pieceId,
        kind,
        solvedMechanismPosition: mechanismPosition,
        localGeometry: [{ id: `${pieceId}:body`, centre: cubeCentre, size: [0.92, 0.92, 0.92] }],
        stickerIds,
      };
    }
  }

  return {
    id: "rubiks-tower-2x2x4",
    dimensions: [2, 2, 4],
    pieces,
    stickers,
    layers: TOWER_2X2X4_LAYERS,
  };
}

export { defaultScheme as DEFAULT_TOWER_COLOUR_SCHEME, IDENTITY_ORIENTATION };


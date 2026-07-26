import { analyseColourMap, FACE_NORMALS, faceFromNormal, isSolvedByColour, type TowerColourScheme, type TowerFace } from "./colour-scheme";
import { currentShapeSignature } from "./diagnostics";
import { applyMove, evaluateMove } from "./move-legality";
import { createMove, inverseMove, type TowerMove } from "./move-definition";
import { transformVector, vectorKey, type Vector3 } from "./orientation";
import { type PieceKind } from "./physical-piece";
import { type PuzzleDefinition } from "./puzzle-definition";
import { clonePuzzleState, createSolvedState, type PuzzleState } from "./puzzle-state";
import { validateSolution } from "./solver-validation";
import { type TowerColour } from "./sticker";

type MoveCommand = Readonly<{ layerId: string; direction: 1 | -1; angle: 90 | 180 }>;
type OrbitName = "ORBIT";
type SearchPattern = { ORBIT: { pieces: number[]; orientation: number[] } };
type SearchDefinition = {
  name: string;
  orbits: readonly [{ orbitName: OrbitName; numPieces: number; numOrientations: 1 }];
  defaultPattern: SearchPattern;
  moves: Record<string, { ORBIT: { permutation: number[]; orientationDelta: number[] } }>;
};

export interface SearchRequest {
  readonly definition: SearchDefinition;
  readonly pattern: SearchPattern;
  readonly generatorMoves: readonly string[];
  readonly maxDepth: number;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
}

export type AbstractSearch = (request: SearchRequest) => Promise<string>;

export interface SolverProgress {
  readonly phase: "shape" | "centre" | "ends" | "validate";
  readonly message: string;
}

export interface TowerSolution {
  readonly initialState: PuzzleState;
  readonly goalScheme: TowerColourScheme;
  readonly moves: readonly TowerMove[];
  readonly shapeMoveCount: number;
  readonly centreMoveCount: number;
  readonly endMoveCount: number;
}

const colourIndex: Record<TowerColour, number> = { white: 0, yellow: 1, red: 2, orange: 3, blue: 4, green: 5 };
const faceOrder: readonly TowerFace[] = ["U", "D", "R", "L", "F", "B"];
const cornerPositions = ([1, -1] as const).flatMap((y) => ([1, -1] as const).flatMap((x) => ([1, -1] as const).map((z) => ({
  coordinate: [x, y, z] as Vector3,
  faces: faceOrder.filter((face) => {
    const normal = FACE_NORMALS[face];
    return (normal[0] && normal[0] === x) || (normal[1] && normal[1] === y) || (normal[2] && normal[2] === z);
  }),
}))));
const cornerIndex = new Map(cornerPositions.map((corner, index) => [vectorKey(corner.coordinate), index]));

function normalKey(normal: Vector3): string { return vectorKey(normal); }

function localFaces(definition: PuzzleDefinition, state: PuzzleState, pieceId: string) {
  const physical = definition.pieces[pieceId];
  const result = physical.stickerIds.map((stickerId) => ({
    key: stickerId,
    localNormal: state.stickers[stickerId].localNormal,
    value: colourIndex[state.stickers[stickerId].colour],
  }));
  if (physical.kind === "centre") {
    const missing: Vector3 = [0, Math.sign(physical.solvedMechanismPosition[1]), 0];
    result.push({ key: `${pieceId}:blank`, localNormal: missing, value: 6 });
  }
  return result;
}

function slotIndex(position: Vector3, worldNormal: Vector3): number {
  const coordinate: Vector3 = [Math.sign(position[0]), Math.sign(position[1]), Math.sign(position[2])];
  const index = cornerIndex.get(vectorKey(coordinate));
  if (index === undefined) throw new Error(`Invalid mechanism corner ${coordinate.join(",")}`);
  const face = faceFromNormal(worldNormal);
  const faceIndex = cornerPositions[index].faces.indexOf(face);
  if (faceIndex < 0) throw new Error(`Sticker ${face} does not point outwards from ${coordinate.join(",")}`);
  return index * 3 + faceIndex;
}

function orbitPattern(definition: PuzzleDefinition, state: PuzzleState, kind: PieceKind): number[] {
  const pattern = Array<number>(24).fill(-1);
  for (const piece of Object.values(state.pieces).filter((candidate) => definition.pieces[candidate.id].kind === kind)) {
    for (const local of localFaces(definition, state, piece.id)) {
      const worldNormal = transformVector(piece.orientation, local.localNormal);
      pattern[slotIndex(piece.mechanismPosition, worldNormal)] = local.value;
    }
  }
  if (pattern.some((value) => value < 0)) throw new Error(`Incomplete ${kind} facelet pattern`);
  return pattern;
}

function goalPattern(scheme: TowerColourScheme, kind: PieceKind): number[] {
  return cornerPositions.flatMap((corner) => corner.faces.map((face) => kind === "centre" && (face === "U" || face === "D") ? 6 : colourIndex[scheme[face]]));
}

function commandMove(definition: PuzzleDefinition, state: PuzzleState, command: MoveCommand): TowerMove {
  return createMove(definition, state, command.layerId, command.direction, command.angle);
}

function applyCommands(definition: PuzzleDefinition, initial: PuzzleState, commands: readonly MoveCommand[]): { state: PuzzleState; moves: TowerMove[] } {
  let state = initial;
  const moves: TowerMove[] = [];
  for (const command of commands) {
    const move = commandMove(definition, state, command);
    const result = evaluateMove(definition, state, move);
    if (!result.legal || !result.nextState) throw new Error(`Solver proposed illegal move ${move.notation}: ${result.reason ?? "unknown reason"}`);
    moves.push(move);
    state = applyMove(definition, state, move);
  }
  return { state, moves };
}

function generatorPermutation(definition: PuzzleDefinition, kind: PieceKind, commands: readonly MoveCommand[]): number[] {
  const solved = createSolvedState(definition);
  const source = new Map<string, number>();
  for (const piece of Object.values(solved.pieces).filter((candidate) => definition.pieces[candidate.id].kind === kind)) {
    for (const local of localFaces(definition, solved, piece.id)) {
      source.set(`${piece.id}:${normalKey(local.localNormal)}`, slotIndex(piece.mechanismPosition, local.localNormal));
    }
  }
  const { state } = applyCommands(definition, solved, commands);
  const permutation = Array<number>(24).fill(-1);
  for (const piece of Object.values(state.pieces).filter((candidate) => definition.pieces[candidate.id].kind === kind)) {
    for (const local of localFaces(definition, state, piece.id)) {
      const sourceIndex = source.get(`${piece.id}:${normalKey(local.localNormal)}`);
      if (sourceIndex === undefined) throw new Error("Facelet source disappeared while building the solver model");
      const target = slotIndex(piece.mechanismPosition, transformVector(piece.orientation, local.localNormal));
      permutation[target] = sourceIndex;
    }
  }
  if (permutation.some((value) => value < 0)) throw new Error("Incomplete solver move permutation");
  return permutation;
}

function searchDefinition(definition: PuzzleDefinition, kind: PieceKind, scheme: TowerColourScheme, generators: Readonly<Record<string, readonly MoveCommand[]>>, name: string): SearchDefinition {
  const orientation = Array(24).fill(0);
  return {
    name,
    orbits: [{ orbitName: "ORBIT", numPieces: 24, numOrientations: 1 }],
    defaultPattern: { ORBIT: { pieces: goalPattern(scheme, kind), orientation } },
    moves: Object.fromEntries(Object.entries(generators).map(([token, commands]) => [token, { ORBIT: { permutation: generatorPermutation(definition, kind, commands), orientationDelta: orientation } }])),
  };
}

function parseAlgorithm(algorithm: string): { base: string; amount: 1 | 2 | -1 }[] {
  return algorithm.trim().split(/\s+/).filter(Boolean).map((raw) => {
    const match = raw.match(/^(.+?)(2|')?$/);
    if (!match) throw new Error(`Unknown solver token ${raw}`);
    return { base: match[1], amount: match[2] === "2" ? 2 : match[2] === "'" ? -1 : 1 };
  });
}

function inverseCommands(commands: readonly MoveCommand[]): MoveCommand[] {
  return [...commands].reverse().map((command) => ({ ...command, direction: command.angle === 180 ? command.direction : command.direction === 1 ? -1 : 1 }));
}

function expandAlgorithm(algorithm: string, generators: Readonly<Record<string, readonly MoveCommand[]>>): MoveCommand[] {
  return parseAlgorithm(algorithm).flatMap(({ base, amount }) => {
    const commands = generators[base];
    if (!commands) throw new Error(`Search returned unknown generator ${base}`);
    if (amount === -1) return inverseCommands(commands);
    if (amount === 2) return [...commands, ...commands];
    return [...commands];
  });
}

function half(layerId: string): MoveCommand { return { layerId, direction: 1, angle: 180 }; }
function quarter(definition: PuzzleDefinition, layerId: string): MoveCommand {
  const layer = definition.layers.find((candidate) => candidate.id === layerId);
  if (!layer) throw new Error(`Unknown solver layer ${layerId}`);
  return { layerId, direction: layer.defaultDirection, angle: 90 };
}

function centreGenerators(definition: PuzzleDefinition): Readonly<Record<string, readonly MoveCommand[]>> {
  return { A: [half("R")], B: [half("L")], C: [half("F")], E: [half("B")], U: [quarter(definition, "u")], D: [quarter(definition, "d")] };
}

function endGenerators(definition: PuzzleDefinition): Readonly<Record<string, readonly MoveCommand[]>> {
  const U = quarter(definition, "U"), D = quarter(definition, "D");
  const conjugate = (side: string, end: MoveCommand) => [half(side), end, half(side)] as const;
  return {
    U: [U], D: [D], A: conjugate("R", U), B: conjugate("R", D), C: conjugate("L", U), E: conjugate("L", D),
    F: conjugate("F", U), G: conjugate("F", D), H: conjugate("B", U), I: conjugate("B", D),
  };
}

function equalPattern(first: readonly number[], second: readonly number[]): boolean {
  return first.length === second.length && first.every((value, index) => value === second[index]);
}

function restoreShapeFromHistory(definition: PuzzleDefinition, initial: PuzzleState): { state: PuzzleState; moves: TowerMove[] } {
  const solvedShape = currentShapeSignature(definition, createSolvedState(definition));
  if (currentShapeSignature(definition, initial) === solvedShape) return { state: initial, moves: [] };
  let state = initial;
  const moves: TowerMove[] = [];
  for (let index = initial.moveHistory.length - 1; index >= 0; index--) {
    const [layerId, angleText, directionText] = initial.moveHistory[index].moveId.split(":");
    const angle = Number(angleText) as 90 | 180;
    const direction = Number(directionText) as 1 | -1;
    const historical = createMove(definition, state, layerId, direction, angle);
    const move = inverseMove(historical);
    const result = evaluateMove(definition, state, move);
    if (!result.legal || !result.nextState) throw new Error(`Cannot reverse ${initial.moveHistory[index].notation} while restoring the tower shape`);
    moves.push(move);
    state = applyMove(definition, state, move);
    if (currentShapeSignature(definition, state) === solvedShape) return { state, moves };
  }
  throw new Error("This shape has no reversible simulator history. Restore the cuboid shape before mapping its colours.");
}

export async function solveTower(
  definition: PuzzleDefinition,
  input: PuzzleState,
  search: AbstractSearch,
  options: { signal?: AbortSignal; onProgress?: (progress: SolverProgress) => void } = {},
): Promise<TowerSolution> {
  const initialState = clonePuzzleState(input);
  options.onProgress?.({ phase: "shape", message: "Restoring the tower silhouette" });
  const restored = restoreShapeFromHistory(definition, initialState);
  let state = restored.state;
  const moves = [...restored.moves];
  const analysis = analyseColourMap(definition, state);
  if (!analysis.valid || !analysis.recommendedScheme) throw new Error(analysis.reason ?? "The colour map is incomplete");

  let lastError: unknown = null;
  for (const scheme of analysis.candidateSchemes) {
    try {
      const centreGoal = goalPattern(scheme, "centre");
      const centreStart = orbitPattern(definition, state, "centre");
      const centre = centreGenerators(definition);
      let centreCommands: MoveCommand[] = [];
      options.onProgress?.({ phase: "centre", message: "Solving the central 2×2×2 relationship" });
      if (!equalPattern(centreStart, centreGoal)) {
        const algorithm = await search({
          definition: searchDefinition(definition, "centre", scheme, centre, "Tower centre phase"),
          pattern: { ORBIT: { pieces: centreStart, orientation: Array(24).fill(0) } },
          generatorMoves: Object.keys(centre), maxDepth: 16, timeoutMs: 20_000, signal: options.signal,
        });
        centreCommands = expandAlgorithm(algorithm, centre);
      }
      const centreApplied = applyCommands(definition, state, centreCommands);
      if (!equalPattern(orbitPattern(definition, centreApplied.state, "centre"), centreGoal)) throw new Error("Centre search did not reach its verified goal");
      state = centreApplied.state;
      moves.push(...centreApplied.moves);
      const centreMoveCount = centreApplied.moves.length;

      const endGoal = goalPattern(scheme, "extension");
      const endStart = orbitPattern(definition, state, "extension");
      const ends = endGenerators(definition);
      let endCommands: MoveCommand[] = [];
      options.onProgress?.({ phase: "ends", message: "Resolving the extended top and bottom pieces" });
      if (!equalPattern(endStart, endGoal)) {
        const algorithm = await search({
          definition: searchDefinition(definition, "extension", scheme, ends, "Tower end phase"),
          pattern: { ORBIT: { pieces: endStart, orientation: Array(24).fill(0) } },
          generatorMoves: Object.keys(ends), maxDepth: 16, timeoutMs: 20_000, signal: options.signal,
        });
        endCommands = expandAlgorithm(algorithm, ends);
      }
      const endApplied = applyCommands(definition, state, endCommands);
      state = endApplied.state;
      moves.push(...endApplied.moves);

      options.onProgress?.({ phase: "validate", message: "Replaying every move through the physical simulator" });
      const validation = validateSolution(definition, initialState, moves, (candidate) => isSolvedByColour(definition, candidate, scheme));
      if (!validation.allMovesLegal || !validation.isSolved) throw new Error(validation.reason ?? "The proposed sequence did not solve the mapped colours");
      return {
        initialState,
        goalScheme: scheme,
        moves,
        shapeMoveCount: restored.moves.length,
        centreMoveCount,
        endMoveCount: endApplied.moves.length,
      };
    } catch (error) {
      if (options.signal?.aborted) throw new DOMException("Search cancelled", "AbortError");
      lastError = error;
      state = restored.state;
      moves.splice(restored.moves.length);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("No simulator-verified solution was found for this colour orientation");
}

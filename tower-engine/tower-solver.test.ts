import assert from "node:assert/strict";
import test from "node:test";

import { KPattern, KPuzzle } from "cubing/kpuzzle";
// @ts-expect-error cubing.js does not publish types for its internal WASM entry.
import { wasmTwips } from "../node_modules/cubing/dist/lib/cubing/chunks/twips-YHXBF55O.js";

import { analyseColourMap, isSolvedByColour } from "./colour-scheme";
import { applyMove } from "./move-legality";
import { createMove } from "./move-definition";
import { transformVector, vectorKey } from "./orientation";
import { createTower2x2x4Definition } from "./puzzle-definition";
import { createSolvedState, paintSticker, type PuzzleState } from "./puzzle-state";
import { validateSolution } from "./solver-validation";
import { solveTower, type AbstractSearch } from "./tower-solver";

const definition = createTower2x2x4Definition();

const search: AbstractSearch = async (request) => {
  const puzzle = new KPuzzle(request.definition);
  const pattern = new KPattern(puzzle, request.pattern);
  return (await wasmTwips(request.definition, pattern, {
    generatorMoves: [...request.generatorMoves],
    maxDepth: request.maxDepth,
  })).toString();
};

function apply(state: PuzzleState, layerId: string, direction: 1 | -1, angle: 90 | 180 = 90): PuzzleState {
  return applyMove(definition, state, createMove(definition, state, layerId, direction, angle));
}

function mapVisibleColours(source: PuzzleState): PuzzleState {
  const slots = new Map<string, (typeof source.stickers)[string]["colour"]>();
  for (const piece of Object.values(source.pieces)) {
    for (const stickerId of definition.pieces[piece.id].stickerIds) {
      const sticker = source.stickers[stickerId];
      slots.set(`${definition.pieces[piece.id].kind}:${vectorKey(piece.mechanismPosition)}:${vectorKey(transformVector(piece.orientation, sticker.localNormal))}`, sticker.colour);
    }
  }
  let mapped = createSolvedState(definition);
  for (const piece of Object.values(mapped.pieces)) {
    for (const stickerId of definition.pieces[piece.id].stickerIds) {
      const sticker = mapped.stickers[stickerId];
      const colour = slots.get(`${definition.pieces[piece.id].kind}:${vectorKey(piece.mechanismPosition)}:${vectorKey(sticker.localNormal)}`);
      assert.ok(colour);
      mapped = paintSticker(mapped, stickerId, colour);
    }
  }
  return mapped;
}

test("automatic colour analysis detects white and blue as the four-sticker ends", () => {
  const analysis = analyseColourMap(definition, createSolvedState(definition));
  assert.equal(analysis.valid, true);
  assert.deepEqual([...analysis.endColours].sort(), ["blue", "white"]);
  assert.equal(analysis.opposite.white, "blue");
  assert.ok(analysis.recommendedScheme);
});

test("the two-phase solver solves a mapped cuboid state through legal physical moves", async () => {
  let scrambled = createSolvedState(definition);
  scrambled = apply(scrambled, "U", 1);
  scrambled = apply(scrambled, "R", 1, 180);
  scrambled = apply(scrambled, "u", 1);
  scrambled = apply(scrambled, "F", 1, 180);
  scrambled = apply(scrambled, "D", -1);
  scrambled = apply(scrambled, "d", -1);
  const mapped = mapVisibleColours(scrambled);
  const solution = await solveTower(definition, mapped, search);
  const validation = validateSolution(definition, mapped, solution.moves, (state) => isSolvedByColour(definition, state, solution.goalScheme));
  assert.equal(validation.allMovesLegal, true);
  assert.equal(validation.isSolved, true);
  assert.ok(solution.centreMoveCount > 0);
  assert.ok(solution.endMoveCount > 0);
});

test("shape restoration reverses simulator history before colour solving", async () => {
  let shifted = createSolvedState(definition);
  shifted = apply(shifted, "R", 1);
  shifted = apply(shifted, "F", -1);
  shifted = apply(shifted, "L", -1);
  const solution = await solveTower(definition, shifted, search);
  const validation = validateSolution(definition, shifted, solution.moves, (state) => isSolvedByColour(definition, state, solution.goalScheme));
  assert.equal(validation.isSolved, true);
  assert.equal(validation.allMovesLegal, true);
  assert.equal(solution.shapeMoveCount, 3);
});

test("deterministic longer cuboid scrambles all receive verified solutions", async () => {
  const generators = [
    ["U", 1, 90], ["D", -1, 90], ["u", 1, 90], ["d", -1, 90],
    ["R", 1, 180], ["L", 1, 180], ["F", 1, 180], ["B", 1, 180],
  ] as const;
  for (let sample = 0; sample < 4; sample++) {
    let scrambled = createSolvedState(definition);
    let previous = -1;
    for (let step = 0; step < 18; step++) {
      let selected = (sample * 11 + step * 5 + step * step) % generators.length;
      if (selected === previous) selected = (selected + 1) % generators.length;
      previous = selected;
      const [layer, direction, angle] = generators[selected];
      scrambled = apply(scrambled, layer, direction, angle);
    }
    const mapped = mapVisibleColours(scrambled);
    const solution = await solveTower(definition, mapped, search);
    const validation = validateSolution(definition, mapped, solution.moves, (state) => isSolvedByColour(definition, state, solution.goalScheme));
    assert.equal(validation.allMovesLegal, true, `sample ${sample}`);
    assert.equal(validation.isSolved, true, `sample ${sample}`);
  }
});

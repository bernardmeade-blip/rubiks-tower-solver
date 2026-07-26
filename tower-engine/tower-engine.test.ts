import assert from "node:assert/strict";
import test from "node:test";

import { checkRotationalPath } from "./collision-check";
import { currentShapeSignature, pieceDiagnostics } from "./diagnostics";
import { commitHistory, createHistory, redoHistory, undoHistory } from "./history";
import { applyMove, currentlyLegalMoves, evaluateMove } from "./move-legality";
import { createMove, inverseMove, offeredMoves, type TowerMove } from "./move-definition";
import { createTower2x2x4Definition } from "./puzzle-definition";
import { createSolvedState } from "./puzzle-state";
import { canonicalState, deserializeState, serializeState } from "./serialization";
import { createLegalScramble } from "./scramble";
import { validateSolution } from "./solver-validation";
import { buildRenderPieces } from "../app/tower-renderer-adapter";
import { deriveWorldGeometry } from "./physical-piece";

const definition = createTower2x2x4Definition();
const solved = createSolvedState(definition);
const move = (state: typeof solved, layer: string, direction: 1 | -1, angle: 90 | 180 = 90) =>
  createMove(definition, state, layer, direction, angle);

test("solved state contains every physical piece and sticker exactly once", () => {
  assert.equal(Object.keys(solved.pieces).length, 16);
  assert.equal(new Set(Object.keys(solved.pieces)).size, 16);
  assert.equal(Object.keys(solved.stickers).length, 40);
  assert.equal(new Set(Object.keys(solved.stickers)).size, 40);
  assert.equal(pieceDiagnostics(definition, solved).length, 16);
});

test("every move offered in the solved state is physically legal", () => {
  const offered = offeredMoves(definition, solved);
  assert.equal(offered.length, 24);
  for (const candidate of offered) {
    const result = evaluateMove(definition, solved, candidate);
    assert.equal(result.legal, true, `${candidate.notation}: ${result.reason}`);
  }
});

test("move plus inverse restores byte-equivalent canonical physical state", () => {
  for (const candidate of offeredMoves(definition, solved)) {
    const moved = applyMove(definition, solved, candidate);
    const restored = applyMove(definition, moved, inverseMove(candidate));
    assert.equal(canonicalState(restored), canonicalState(solved), candidate.notation);
  }
});

test("four quarter-turns and two half-turns restore the state", () => {
  for (const layer of definition.layers) {
    let quarter = solved;
    for (let index = 0; index < 4; index++) quarter = applyMove(definition, quarter, move(quarter, layer.id, layer.defaultDirection));
    assert.equal(canonicalState(quarter), canonicalState(solved), `${layer.id} quarter turns`);

    let half = solved;
    for (let index = 0; index < 2; index++) half = applyMove(definition, half, move(half, layer.id, 1, 180));
    assert.equal(canonicalState(half), canonicalState(solved), `${layer.id} half turns`);
  }
});

test("a three-quarter-turn shape-changing sequence reverses exactly", () => {
  let state = solved;
  const sequence: TowerMove[] = [];
  for (const layer of ["R", "F", "L"]) {
    const candidate = currentlyLegalMoves(definition, state).find((item) => item.selectedMechanismLayer.id === layer && item.angle === 90);
    assert.ok(candidate, `${layer} must be legal in the acceptance sequence`);
    sequence.push(candidate);
    state = applyMove(definition, state, candidate);
  }
  assert.notEqual(currentShapeSignature(definition, state), currentShapeSignature(definition, solved));
  for (const candidate of [...sequence].reverse()) state = applyMove(definition, state, inverseMove(candidate));
  assert.equal(canonicalState(state), canonicalState(solved));
});

test("collision checking rejects an obstructed move reached by legal turns", () => {
  // Search a bounded set of legal shapes for the first geometry-blocked move.
  const queue = [{ state: solved, depth: 0 }];
  const visited = new Set([canonicalState(solved)]);
  let blocked: ReturnType<typeof evaluateMove> | null = null;
  while (queue.length && !blocked) {
    const current = queue.shift()!;
    for (const candidate of offeredMoves(definition, current.state)) {
      const result = evaluateMove(definition, current.state, candidate);
      if (!result.legal && result.reason?.startsWith("Blocked")) {
        blocked = result;
        break;
      }
      if (result.legal && result.nextState && current.depth < 3) {
        const key = canonicalState(result.nextState);
        if (!visited.has(key)) {
          visited.add(key);
          queue.push({ state: result.nextState, depth: current.depth + 1 });
        }
      }
    }
  }
  assert.ok(blocked, "expected at least one obstructed move within three legal turns");
  assert.equal(checkRotationalPath(definition, blocked.nextState ?? solved, blocked.move).collides, true);
});

test("undo and redo preserve exact physical states", () => {
  const first = applyMove(definition, solved, move(solved, "R", 1));
  const second = applyMove(definition, first, move(first, "F", -1));
  const history = commitHistory(commitHistory(createHistory(solved), first), second);
  const undone = undoHistory(history);
  assert.equal(canonicalState(undone.present), canonicalState(first));
  const redone = redoHistory(undone);
  assert.equal(canonicalState(redone.present), canonicalState(second));
});

test("a scramble chooses only moves legal when applied and its inverse solves", () => {
  let state = solved;
  const scramble: TowerMove[] = [];
  for (let index = 0; index < 18; index++) {
    const candidates = currentlyLegalMoves(definition, state).filter((candidate) => candidate.angle === 90 && candidate.selectedMechanismLayer.id !== scramble.at(-1)?.selectedMechanismLayer.id);
    assert.ok(candidates.length);
    const candidate = candidates[(index * 7 + 3) % candidates.length];
    assert.equal(evaluateMove(definition, state, candidate).legal, true);
    scramble.push(candidate);
    state = applyMove(definition, state, candidate);
  }
  for (const candidate of [...scramble].reverse()) state = applyMove(definition, state, inverseMove(candidate));
  assert.equal(canonicalState(state), canonicalState(solved));
});

test("recorded scrambles cross the same validation boundary required of a future solver", () => {
  const values = [0.13, 0.72, 0.41, 0.94, 0.27];
  let index = 0;
  const scramble = createLegalScramble(definition, solved, 14, () => values[index++ % values.length]);
  const validation = validateSolution(definition, scramble.mixedState, scramble.solution);
  assert.equal(validation.allMovesLegal, true);
  assert.equal(validation.isSolved, true);
});

test("renderer adapter uses engine-derived world transforms", () => {
  const turned = applyMove(definition, solved, move(solved, "R", 1));
  const renderPieces = buildRenderPieces(definition, turned);
  assert.equal(renderPieces.length, 16);
  for (const renderPiece of renderPieces) {
    const enginePiece = turned.pieces[renderPiece.id];
    const world = deriveWorldGeometry(definition.pieces[renderPiece.id], enginePiece)[0];
    assert.deepEqual(renderPiece.worldPosition, world.worldCentre);
    assert.deepEqual(renderPiece.orientation, world.orientation);
    assert.deepEqual(renderPiece.stickers.map((sticker) => sticker.id).sort(), [...definition.pieces[renderPiece.id].stickerIds].sort());
  }
});

test("serialization round-trips the complete immutable state", () => {
  const moved = applyMove(definition, solved, move(solved, "R", 1));
  assert.deepEqual(deserializeState(serializeState(moved)), moved);
});

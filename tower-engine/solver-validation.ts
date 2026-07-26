import { applyMove, evaluateMove } from "./move-legality";
import { type TowerMove } from "./move-definition";
import { type PuzzleDefinition } from "./puzzle-definition";
import { clonePuzzleState, createSolvedState, type PuzzleState } from "./puzzle-state";
import { canonicalState } from "./serialization";

export interface SolutionValidation {
  readonly isSolved: boolean;
  readonly allMovesLegal: boolean;
  readonly rejectedAt: number | null;
  readonly reason: string | null;
  readonly finalState: PuzzleState;
}

export function validateSolution(
  definition: PuzzleDefinition,
  initialState: PuzzleState,
  proposedMoves: readonly TowerMove[],
  solvedPredicate: (state: PuzzleState) => boolean = (state) => canonicalState(state) === canonicalState(createSolvedState(definition)),
): SolutionValidation {
  let state = clonePuzzleState(initialState);
  for (let index = 0; index < proposedMoves.length; index++) {
    const result = evaluateMove(definition, state, proposedMoves[index]);
    if (!result.legal) {
      return { isSolved: false, allMovesLegal: false, rejectedAt: index, reason: result.reason, finalState: state };
    }
    state = applyMove(definition, state, proposedMoves[index]);
  }
  return {
    isSolved: solvedPredicate(state),
    allMovesLegal: true,
    rejectedAt: null,
    reason: null,
    finalState: state,
  };
}

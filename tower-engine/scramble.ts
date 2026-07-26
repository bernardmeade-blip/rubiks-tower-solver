import { applyMove, currentlyLegalMoves } from "./move-legality";
import { inverseMove, type TowerMove } from "./move-definition";
import { type PuzzleDefinition } from "./puzzle-definition";
import { clonePuzzleState, type PuzzleState } from "./puzzle-state";

export interface LegalScramble {
  readonly initialState: PuzzleState;
  readonly mixedState: PuzzleState;
  readonly scramble: readonly TowerMove[];
  readonly solution: readonly TowerMove[];
}

export function createLegalScramble(
  definition: PuzzleDefinition,
  initialState: PuzzleState,
  count = 14,
  random: () => number = Math.random,
): LegalScramble {
  let state = clonePuzzleState(initialState);
  const scramble: TowerMove[] = [];
  for (let index = 0; index < count; index++) {
    const candidates = currentlyLegalMoves(definition, state).filter((move) =>
      move.angle === 90 && move.selectedMechanismLayer.id !== scramble.at(-1)?.selectedMechanismLayer.id,
    );
    if (!candidates.length) throw new Error("No legal scramble move is available from this physical shape");
    const selected = candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
    scramble.push(selected);
    state = applyMove(definition, state, selected);
  }
  return {
    initialState: clonePuzzleState(initialState),
    mixedState: state,
    scramble,
    solution: [...scramble].reverse().map(inverseMove),
  };
}


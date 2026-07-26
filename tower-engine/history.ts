import { type PuzzleState } from "./puzzle-state";

export interface PuzzleHistory {
  readonly past: readonly PuzzleState[];
  readonly present: PuzzleState;
  readonly future: readonly PuzzleState[];
}

export const createHistory = (initial: PuzzleState): PuzzleHistory => ({ past: [], present: initial, future: [] });

export const commitHistory = (history: PuzzleHistory, next: PuzzleState): PuzzleHistory => ({
  past: [...history.past, history.present],
  present: next,
  future: [],
});

export const undoHistory = (history: PuzzleHistory): PuzzleHistory => history.past.length ? {
  past: history.past.slice(0, -1),
  present: history.past.at(-1)!,
  future: [history.present, ...history.future],
} : history;

export const redoHistory = (history: PuzzleHistory): PuzzleHistory => history.future.length ? {
  past: [...history.past, history.present],
  present: history.future[0],
  future: history.future.slice(1),
} : history;


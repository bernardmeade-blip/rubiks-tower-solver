/// <reference lib="webworker" />

import { KPattern, KPuzzle } from "cubing/kpuzzle";
// The public search entry creates its own worker. This worker owns the search
// directly so the hosted page stays responsive and never starts a nested worker.
// @ts-expect-error cubing.js does not publish types for its internal WASM entry.
import { wasmTwips } from "../node_modules/cubing/dist/lib/cubing/chunks/twips-YHXBF55O.js";

type RequestMessage = {
  id: number;
  definition: ConstructorParameters<typeof KPuzzle>[0];
  pattern: ConstructorParameters<typeof KPattern>[1];
  generatorMoves: string[];
  maxDepth: number;
};

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = async ({ data }: MessageEvent<RequestMessage>) => {
  try {
    const puzzle = new KPuzzle(data.definition);
    const pattern = new KPattern(puzzle, data.pattern);
    const algorithm = await wasmTwips(data.definition, pattern, { generatorMoves: data.generatorMoves, maxDepth: data.maxDepth });
    scope.postMessage({ id: data.id, algorithm: algorithm.toString() });
  } catch (error) {
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};

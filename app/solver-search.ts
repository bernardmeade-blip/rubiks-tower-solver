import { type AbstractSearch } from "../tower-engine/tower-solver";

let requestId = 0;

export const searchTowerPattern: AbstractSearch = ({ definition, pattern, generatorMoves, maxDepth, timeoutMs, signal }) => new Promise((resolve, reject) => {
  const worker = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
  const id = ++requestId;
  const finish = () => {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    worker.terminate();
  };
  const onAbort = () => {
    finish();
    reject(new DOMException("Search cancelled", "AbortError"));
  };
  const timer = window.setTimeout(() => {
    finish();
    reject(new Error("This phase reached its safe search limit. Check the colour map or try a different tower orientation."));
  }, timeoutMs);
  if (signal?.aborted) return onAbort();
  signal?.addEventListener("abort", onAbort, { once: true });
  worker.onmessage = ({ data }: MessageEvent<{ id: number; algorithm?: string; error?: string }>) => {
    if (data.id !== id) return;
    finish();
    if (data.error) reject(new Error(data.error));
    else resolve(data.algorithm ?? "");
  };
  worker.onerror = (event) => {
    finish();
    reject(new Error(`The background solver could not start: ${event.message || "unknown worker error"}`));
  };
  worker.postMessage({ id, definition, pattern, generatorMoves, maxDepth });
});

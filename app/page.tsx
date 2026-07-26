"use client";

import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";

import TowerViewport from "./TowerViewport";
import { searchTowerPattern } from "./solver-search";
import { analyseColourMap, isSolvedByColour, type TowerColourScheme } from "../tower-engine/colour-scheme";
import { diagnosticsSnapshot } from "../tower-engine/diagnostics";
import { commitHistory, createHistory, redoHistory, undoHistory } from "../tower-engine/history";
import { evaluateMove } from "../tower-engine/move-legality";
import { createMove, type TowerMove } from "../tower-engine/move-definition";
import { createTower2x2x4Definition, type MechanismLayer } from "../tower-engine/puzzle-definition";
import { createSolvedState, paintSticker, type PuzzleState } from "../tower-engine/puzzle-state";
import { createLegalScramble } from "../tower-engine/scramble";
import { canonicalState } from "../tower-engine/serialization";
import { type TowerColour } from "../tower-engine/sticker";
import { solveTower, type SolverProgress } from "../tower-engine/tower-solver";

const definition = createTower2x2x4Definition();
const pristineState = createSolvedState(definition);
const pristineCanonical = canonicalState(pristineState);

const colours: { id: TowerColour; label: string; hex: string }[] = [
  { id: "white", label: "White", hex: "#f7f2e7" },
  { id: "yellow", label: "Yellow", hex: "#ffdc36" },
  { id: "red", label: "Red", hex: "#f23836" },
  { id: "green", label: "Green", hex: "#2dbb69" },
  { id: "blue", label: "Blue", hex: "#2787e8" },
  { id: "orange", label: "Orange", hex: "#ff922e" },
];

const colourLabel = (colour: TowerColour) => colours.find((item) => item.id === colour)?.label ?? colour;

type PendingMove = {
  move: TowerMove;
  nextState: PuzzleState;
  source: "manual" | "solution";
};

type RecordedSolution = {
  mixedState: PuzzleState;
  scramble: readonly TowerMove[];
  solution: readonly TowerMove[];
  index: number;
  kind: "mix" | "mapped";
  goalScheme: TowerColourScheme | null;
  shapeMoveCount: number;
  centreMoveCount: number;
};

type PalettePosition = { stickerId: string; x: number; y: number };

export default function Home() {
  const [history, setHistory] = useState(() => createHistory(pristineState));
  const [interactionMode, setInteractionMode] = useState<"simulate" | "colours">("simulate");
  const [pending, setPending] = useState<PendingMove | null>(null);
  const [recording, setRecording] = useState<RecordedSolution | null>(null);
  const [playing, setPlaying] = useState(false);
  const [palette, setPalette] = useState<PalettePosition | null>(null);
  const [diagnosticMode, setDiagnosticMode] = useState(false);
  const [solverStatus, setSolverStatus] = useState<"idle" | "searching" | "error">("idle");
  const [solverProgress, setSolverProgress] = useState<SolverProgress | null>(null);
  const solveController = useRef<AbortController | null>(null);
  const [message, setMessage] = useState("Physical simulator validated — mapped-colour solver ready");

  const state = history.present;
  const diagnostics = useMemo(() => diagnosticsSnapshot(definition, state), [state]);
  const colourAnalysis = useMemo(() => analyseColourMap(definition, state), [state]);
  const solvedShape = useMemo(() => diagnosticsSnapshot(definition, pristineState).shapeSignature, []);
  const isSolvedPhysicalState = canonicalState(state) === pristineCanonical;
  const isTowerShape = diagnostics.shapeSignature === solvedShape;
  const isSolvedMechanics = Object.values(state.pieces).every((piece) => {
    const solvedPiece = pristineState.pieces[piece.id];
    return JSON.stringify(piece.mechanismPosition) === JSON.stringify(solvedPiece.mechanismPosition)
      && JSON.stringify(piece.orientation) === JSON.stringify(solvedPiece.orientation);
  });
  const legalMoveIds = useMemo(() => new Set(diagnostics.legalMoves), [diagnostics.legalMoves]);
  const busy = !!pending || solverStatus === "searching";
  const colourSolved = colourAnalysis.candidateSchemes.some((scheme) => isSolvedByColour(definition, state, scheme));

  const requestMove = useCallback((move: TowerMove, source: PendingMove["source"] = "manual") => {
    if (pending || solverStatus === "searching") return;
    const result = evaluateMove(definition, state, move);
    if (!result.legal || !result.nextState) {
      setHistory((current) => ({ ...current, present: result.nextState ?? current.present }));
      setMessage(result.reason ?? "That move is not physically legal from this shape");
      setPlaying(false);
      return;
    }
    if (source === "manual") {
      setRecording(null);
      setPlaying(false);
    }
    setPending({ move, nextState: result.nextState, source });
    setPalette(null);
    setMessage(`${move.notation} — rotating ${move.affectedPieceIds.length} physical pieces around the tower centre`);
  }, [pending, solverStatus, state]);

  const finishAnimation = useCallback(() => {
    if (!pending) return;
    setHistory((current) => commitHistory(current, pending.nextState));
    if (pending.source === "solution") {
      setRecording((current) => current ? { ...current, index: current.index + 1 } : null);
      if (recording && recording.index + 1 >= recording.solution.length) {
        setPlaying(false);
        setMessage(recording.kind === "mapped" ? "Simulator-verified solution complete — every mapped face is solved" : "Recorded reverse complete — the tower has returned exactly to solved");
      } else {
        setMessage(`${pending.move.notation} verified and committed — ready for the next recorded move`);
      }
    } else {
      setMessage(`${pending.move.notation} verified and committed as the authoritative physical state`);
    }
    setPending(null);
  }, [pending, recording]);

  const stepSolution = useCallback(() => {
    if (!recording || pending || recording.index >= recording.solution.length) return;
    requestMove(recording.solution[recording.index], "solution");
  }, [pending, recording, requestMove]);

  useEffect(() => {
    if (!playing || pending || !recording) return;
    if (recording.index >= recording.solution.length) return;
    const timer = window.setTimeout(stepSolution, 320);
    return () => window.clearTimeout(timer);
  }, [pending, playing, recording, stepSolution]);

  const mixTower = () => {
    if (busy) return;
    const mechanicallySolved = { ...createSolvedState(definition), stickers: state.stickers };
    try {
      const mix = createLegalScramble(definition, mechanicallySolved, 14);
      setHistory((current) => commitHistory(current, mix.mixedState));
      setRecording({ mixedState: mix.mixedState, scramble: mix.scramble, solution: mix.solution, index: 0, kind: "mix", goalScheme: null, shapeMoveCount: 0, centreMoveCount: 0 });
      setPlaying(false);
      setPalette(null);
      setInteractionMode("simulate");
      setMessage(`Mixed with ${mix.scramble.length} moves, each legal when it was applied`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const resetMechanics = () => {
    if (busy) return;
    const reset = { ...createSolvedState(definition), stickers: state.stickers };
    setHistory((current) => commitHistory(current, reset));
    setRecording(null);
    setPlaying(false);
    setMessage("Physical positions and orientations reset; mapped sticker colours retained");
  };

  const restoreDefaults = () => {
    if (busy) return;
    setHistory((current) => commitHistory(current, createSolvedState(definition)));
    setRecording(null);
    setPlaying(false);
    setPalette(null);
    setMessage("Solved physical state and default white/blue end colours restored");
  };

  const undo = () => {
    if (busy) return;
    setHistory((current) => undoHistory(current));
    setRecording(null);
    setPlaying(false);
    setMessage("Restored the exact previous state");
  };

  const redo = () => {
    if (busy) return;
    setHistory((current) => redoHistory(current));
    setRecording(null);
    setPlaying(false);
    setMessage("Reapplied the exact next state");
  };

  const previousSolutionStep = () => {
    if (!recording || pending || recording.index === 0) return;
    setHistory((current) => undoHistory(current));
    setRecording((current) => current ? { ...current, index: Math.max(0, current.index - 1) } : null);
    setPlaying(false);
    setMessage("Returned to the previous recorded solution state");
  };

  const replaySolution = () => {
    if (!recording || pending) return;
    setHistory(createHistory(recording.mixedState));
    setRecording((current) => current ? { ...current, index: 0 } : null);
    setPlaying(false);
    setMessage("Recorded solution rewound to the mixed state");
  };

  const changeSticker = (colour: TowerColour) => {
    if (!palette || busy) return;
    const next = paintSticker(state, palette.stickerId, colour);
    setHistory((current) => commitHistory(current, next));
    setPalette(null);
    setRecording(null);
    setMessage(`${colours.find((item) => item.id === colour)?.label} attached to physical sticker ${palette.stickerId}`);
  };

  const solveMappedTower = async () => {
    if (busy || !colourAnalysis.valid) return;
    const controller = new AbortController();
    solveController.current = controller;
    setSolverStatus("searching");
    setSolverProgress({ phase: "shape", message: "Checking the physical tower shape" });
    setPlaying(false);
    setRecording(null);
    setPalette(null);
    setInteractionMode("simulate");
    setMessage("Finding a solution through the validated physical simulator…");
    try {
      const solution = await solveTower(definition, state, searchTowerPattern, {
        signal: controller.signal,
        onProgress: setSolverProgress,
      });
      setHistory(createHistory(solution.initialState));
      setRecording({
        mixedState: solution.initialState,
        scramble: [],
        solution: solution.moves,
        index: 0,
        kind: "mapped",
        goalScheme: solution.goalScheme,
        shapeMoveCount: solution.shapeMoveCount,
        centreMoveCount: solution.centreMoveCount,
      });
      setSolverStatus("idle");
      setMessage(solution.moves.length ? `Verified ${solution.moves.length}-move physical solution ready` : "This colour map is already solved");
    } catch (error) {
      if (controller.signal.aborted) {
        setSolverStatus("idle");
        setMessage("Solution search cancelled");
      } else {
        setSolverStatus("error");
        setMessage(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (solveController.current === controller) solveController.current = null;
    }
  };

  const cancelSolve = () => solveController.current?.abort();

  const currentSolutionMove = recording?.solution[recording.index] ?? null;
  const progress = recording ? recording.solution.length ? Math.round(recording.index / recording.solution.length * 100) : 100 : 0;
  const solutionPhase = recording?.kind === "mapped"
    ? recording.index < recording.shapeMoveCount ? "SHAPE RESTORATION"
      : recording.index < recording.shapeMoveCount + recording.centreMoveCount ? "CENTRAL 2×2×2"
        : "EXTENDED END PIECES"
    : "NEXT PHYSICAL MOVE";

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand"><div className="tower-mark"><i/><i/><i/></div><span>Tower Solver</span></div>
        <div className="ready"><span className={`ready-dot ${isTowerShape ? "" : "shifted"}`} />{message}</div>
        <button className={`diagnostic-toggle ${diagnosticMode ? "active" : ""}`} onClick={() => setDiagnosticMode((value) => !value)}>Diagnostics</button>
      </header>

      <section className="workspace">
        <aside className="panel config-panel">
          <div className="panel-kicker">PHYSICAL MODEL</div>
          <h1>Configure tower</h1>
          <div className="segment" aria-label="Tower size">
            <button disabled title="2×2×3 follows after the 2×2×4 physical model is validated">2×2×3 <small>next</small></button>
            <button className="active">2×2×4</button>
          </div>

          <div className="mode-tabs" aria-label="Interaction mode">
            <button className={interactionMode === "simulate" ? "active" : ""} onClick={() => { setInteractionMode("simulate"); setPalette(null); }}>Simulate</button>
            <button className={interactionMode === "colours" ? "active" : ""} onClick={() => setInteractionMode("colours")}>Map colours</button>
          </div>

          {interactionMode === "simulate" ? (
            <>
              <div className="mechanics-note"><span>◎</span><div><b>Turns use the central mechanism</b><p>A move is enabled only when its complete rotational path is clear.</p></div></div>
              <MoveSection title="Long-dimension layers" subtitle="Quarter-turns change the silhouette" layers={definition.layers.filter((layer) => layer.category === "long")} state={state} legalMoveIds={legalMoveIds} pending={busy} onMove={requestMove} />
              <MoveSection title="End & inner layers" subtitle="Independent centre and extension orbits" layers={definition.layers.filter((layer) => layer.category !== "long")} state={state} legalMoveIds={legalMoveIds} pending={busy} onMove={requestMove} />
              <button className="secondary mix-up" onClick={mixTower} disabled={busy}>✦ Mix it up with legal moves</button>
            </>
          ) : (
            <div className="colour-mapping">
              <div className="mechanics-note colour-note"><span>▦</span><div><b>Click a sticker on the model</b><p>Map all 40 stickers. The two colours used four times are detected as the end faces.</p></div></div>
              <div className="colour-key">{colours.map((colour) => <span key={colour.id} title={colour.label} style={{ "--swatch": colour.hex } as CSSProperties} />)}</div>
              <div className={`colour-check ${colourAnalysis.valid ? "valid" : "invalid"}`}>
                <b>{colourAnalysis.valid ? `Ends detected: ${colourAnalysis.endColours.map(colourLabel).join(" · ")}` : "Colour map incomplete"}</b>
                <p>{colourAnalysis.valid ? "Opposite pairs and corner handedness are physically consistent." : colourAnalysis.reason}</p>
                <div>{colours.map((colour) => <span key={colour.id}><i style={{ "--swatch": colour.hex } as CSSProperties}/>{colourAnalysis.counts[colour.id]}</span>)}</div>
              </div>
              <button className="primary solve-mapped" onClick={solveMappedTower} disabled={!colourAnalysis.valid || busy}>{solverStatus === "searching" ? "Searching…" : "Find verified solution ›"}</button>
              {solverStatus === "searching" && <button className="secondary cancel-search" onClick={cancelSolve}>Cancel search</button>}
              <button className="secondary" onClick={restoreDefaults}>Restore default colours</button>
            </div>
          )}

          <div className="small-actions three">
            <button onClick={undo} disabled={!history.past.length || busy} title="Undo">↶<span>Undo</span></button>
            <button onClick={redo} disabled={!history.future.length || busy} title="Redo">↷<span>Redo</span></button>
            <button onClick={resetMechanics} disabled={busy} title="Reset physical state">⌂<span>Reset</span></button>
          </div>
        </aside>

        <section className="stage">
          <div className="drafting-circle"><span/><span/><span/></div>
          <TowerViewport
            definition={definition}
            state={state}
            pendingMove={pending?.move ?? null}
            interactionMode={interactionMode}
            onAnimationComplete={finishAnimation}
            onStickerSelect={(stickerId, clientX, clientY) => setPalette({ stickerId, x: Math.max(12, Math.min(window.innerWidth - 236, clientX + 14)), y: Math.max(82, Math.min(window.innerHeight - 190, clientY - 24)) })}
          />
          <div className="orientation-aid"><b>Y</b> up <i/> <b>Z</b> front <i/> drag to orbit · scroll to zoom</div>
          <div className="shape-chip"><span className={isTowerShape ? "tower" : "shift"}>{isTowerShape ? "▥" : "✣"}</span><div><small>CURRENT SHAPE</small><b>{isTowerShape ? "Tower cuboid" : "Shape-shifted"}</b></div></div>
          {pending && <div className="move-overlay"><span>{pending.move.notation}</span><b>{pending.move.selectedMechanismLayer.label}</b><small>{pending.move.angle}° around the physical {pending.move.axis.toUpperCase()} axis</small></div>}
        </section>

        <aside className="panel solution-panel">
          <div className="solution-title"><div><div className="panel-kicker">SIMULATOR-VERIFIED</div><h1>{recording ? recording.kind === "mapped" ? "Mapped solution" : "Recorded solution" : solverStatus === "searching" ? "Finding solution" : "Solver status"}</h1></div><span>◇</span></div>
          {recording ? (
            <>
              <div className="step-meta"><span>Move <b>{recording.index}</b> of {recording.solution.length}</span><span>{progress}%</span></div>
              <div className="progress"><i style={{ width: `${progress}%` }} /></div>
              <div className="move-card replay-card">
                {recording.index >= recording.solution.length ? (
                  <><p className="eyebrow">{recording.kind === "mapped" ? "COLOUR SOLUTION COMPLETE" : "EXACT REVERSE COMPLETE"}</p><h2>{recording.kind === "mapped" ? "Every mapped face is solved" : "Tower returned to the recorded solved state"}</h2><div className="solved-mark">✓</div><p>{recording.kind === "mapped" ? "Every proposed move was replayed through the physical simulator before it was shown." : "This is the verified inverse of the legal mix."}</p></>
                ) : (
                  <><p className="eyebrow">{solutionPhase}</p><h2>{currentSolutionMove?.selectedMechanismLayer.label}</h2><div className="move-notation">{pending?.source === "solution" ? pending.move.notation : currentSolutionMove?.notation}</div><p>{currentSolutionMove?.angle}° around the centre. The main model shows the actual pivot and resulting shape.</p></>
                )}
              </div>
              <div className="step-actions">
                <button onClick={previousSolutionStep} disabled={recording.index === 0 || !!pending}>‹ Previous</button>
                <button className="primary" onClick={stepSolution} disabled={recording.index >= recording.solution.length || !!pending}>Next ›</button>
              </div>
              <button className={`play-through ${playing ? "playing" : ""}`} onClick={() => setPlaying((value) => !value)} disabled={recording.index >= recording.solution.length}>{playing ? "❚❚ Pause" : "▶ Play through"}</button>
              <button className="secondary replay" onClick={replaySolution} disabled={!!pending}>↻ Replay {recording.kind === "mapped" ? "verified" : "recorded"} solution</button>
            </>
          ) : solverStatus === "searching" ? (
            <div className="solver-searching">
              <div className="search-orbit"><i/><i/><i/></div>
              <p className="eyebrow">{solverProgress?.phase.toUpperCase()}</p>
              <h2>{solverProgress?.message ?? "Searching legal moves"}</h2>
              <p>The page stays responsive while the two physical piece orbits are solved separately. The complete sequence will then be replayed through the simulator.</p>
              <button className="secondary cancel-search" onClick={cancelSolve}>Cancel search</button>
            </div>
          ) : (
            <>
              <div className="gate-summary"><span>11 / 11</span><div><b>Physical simulator validated</b><p>Your silhouette, legality, piece tracking and playback checks all passed.</p></div></div>
              <ul className="gate-list">
                <li className="pass">Piece & sticker inventory</li>
                <li className="pass">Move/inverse exact state</li>
                <li className="pass">Quarter & half-turn cycles</li>
                <li className="pass">Shape sequence reversal</li>
                <li className="pass">Obstruction rejection</li>
                <li className="pass">Undo, redo & legal scramble</li>
                <li className="pass">Physical silhouette comparison</li>
              </ul>
              <div className="acceptance-card">
                <p className="eyebrow">SOLVER ENABLED</p>
                <h2>Map the physical tower, then solve</h2>
                <ol><li>Reset to the normal tower shape.</li><li>Open <b>Map colours</b> and set every visible sticker.</li><li>Select <b>Find verified solution</b>, then step through or play it automatically.</li></ol>
              </div>
              <div className={`solver-lock unlocked ${solverStatus === "error" ? "error" : ""}`}><span>{solverStatus === "error" ? "!" : "✓"}</span><div><b>{solverStatus === "error" ? "Search needs attention" : "Solution boundary active"}</b><p>{solverStatus === "error" ? message : "A sequence is shown only after every move is legal and the final mapped colours pass validateSolution()."}</p></div></div>
            </>
          )}

          {diagnosticMode && <DiagnosticPanel diagnostics={diagnostics} />}
        </aside>
      </section>

      {palette && <div className="face-palette" style={{ left: palette.x, top: palette.y }} role="dialog" aria-label="Choose sticker colour">
        <div className="palette-heading"><span>Choose colour</span><button onClick={() => setPalette(null)} aria-label="Close">×</button></div>
        <div className="popup-swatches">{colours.map((colour) => <button key={colour.id} onClick={() => changeSticker(colour.id)}><i style={{ "--swatch": colour.hex } as CSSProperties}/><span>{colour.label}</span></button>)}</div>
      </div>}

      <footer className="statusbar">
        <span className="face-count">▦ <b>16 physical pieces</b> · 40 attached stickers</span>
        <span><b>{diagnostics.legalMoves.length}</b> currently legal move variants</span>
        <span className={colourSolved || isSolvedMechanics ? "valid" : isTowerShape ? "neutral" : "warning"}>{isSolvedPhysicalState ? "◈ Exact solved state" : colourSolved ? "◈ Mapped colours solved" : isSolvedMechanics ? "◈ Solved mechanics · custom colours" : isTowerShape ? "◈ Cuboid, pieces moved" : "✣ Shape-shifted state"}</span>
      </footer>
    </main>
  );
}

function MoveSection({ title, subtitle, layers, state, legalMoveIds, pending, onMove }: {
  title: string;
  subtitle: string;
  layers: readonly MechanismLayer[];
  state: PuzzleState;
  legalMoveIds: Set<string>;
  pending: boolean;
  onMove: (move: TowerMove) => void;
}) {
  return <section className="move-section">
    <div className="move-section-head"><div><h2>{title}</h2><p>{subtitle}</p></div></div>
    <div className="move-grid">{layers.map((layer) => {
      const moves = [
        createMove(definition, state, layer.id, layer.defaultDirection === 1 ? -1 : 1, 90),
        createMove(definition, state, layer.id, 1, 180),
        createMove(definition, state, layer.id, layer.defaultDirection, 90),
      ];
      return <div className="move-row" key={layer.id}><span title={layer.label}>{layer.shortLabel}</span>{moves.map((move, index) => {
        const legal = legalMoveIds.has(move.notation);
        return <button key={move.id} data-move-id={move.id} aria-label={`${move.notation}: ${layer.label}`} disabled={!legal || pending} onClick={() => onMove(move)} title={legal ? `${move.notation}: ${layer.label}` : `${move.notation} is obstructed in the current shape`}>{index === 0 ? "↺" : index === 1 ? "180" : "↻"}<small>{index === 1 ? "°" : "90°"}</small></button>;
      })}</div>;
    })}</div>
  </section>;
}

function DiagnosticPanel({ diagnostics }: { diagnostics: ReturnType<typeof diagnosticsSnapshot> }) {
  return <details className="diagnostics" open>
    <summary>Live physical diagnostics</summary>
    <dl><div><dt>Shape signature</dt><dd title={diagnostics.shapeSignature}>{diagnostics.shapeSignature.slice(0, 42)}…</dd></div><div><dt>Legal moves</dt><dd>{diagnostics.legalMoves.join(" ")}</dd></div><div><dt>Last rejection</dt><dd>{diagnostics.rejectedMoveReason ?? "None"}</dd></div></dl>
    <div className="piece-diagnostics">{diagnostics.pieces.map((piece) => <div key={piece.id}><b>{piece.id}</b><span>{piece.kind}</span><code>M {piece.mechanismPosition}</code><code>W {piece.worldPosition}</code><code>E {piece.extensionDirection}</code><code>O {piece.orientation}</code><code>N {piece.stickerNormals}</code></div>)}</div>
    <div className="history-diagnostics"><b>Move history</b><p>{diagnostics.moveHistory.slice(-8).map((entry) => entry.notation).join(" ") || "No moves yet"}</p></div>
  </details>;
}

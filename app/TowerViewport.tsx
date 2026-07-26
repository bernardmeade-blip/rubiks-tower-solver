"use client";

import { type CSSProperties, useEffect, useRef } from "react";

import { type PuzzleDefinition } from "../tower-engine/puzzle-definition";
import { type PuzzleState } from "../tower-engine/puzzle-state";
import { type TowerMove } from "../tower-engine/move-definition";
import { buildRenderPieces } from "./tower-renderer-adapter";
import { type TowerThreeRuntime } from "./tower-three-runtime";

const colourHex = {
  white: 0xf7f2e7,
  yellow: 0xffdc36,
  red: 0xf23836,
  orange: 0xff922e,
  blue: 0x2787e8,
  green: 0x2dbb69,
} as const;

interface TowerViewportProps {
  definition: PuzzleDefinition;
  state: PuzzleState;
  pendingMove: TowerMove | null;
  interactionMode: "simulate" | "colours";
  onAnimationComplete: () => void;
  onStickerSelect: (stickerId: string, clientX: number, clientY: number) => void;
  onCameraChange?: () => void;
}

export default function TowerViewport({
  definition,
  state,
  pendingMove,
  interactionMode,
  onAnimationComplete,
  onStickerSelect,
  onCameraChange,
}: TowerViewportProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<TowerThreeRuntime | null>(null);
  const stateRef = useRef(state);
  const modeRef = useRef(interactionMode);
  const selectRef = useRef(onStickerSelect);
  const completeRef = useRef(onAnimationComplete);

  useEffect(() => {
    stateRef.current = state;
    modeRef.current = interactionMode;
    selectRef.current = onStickerSelect;
    completeRef.current = onAnimationComplete;
  }, [interactionMode, onAnimationComplete, onStickerSelect, state]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let cancelled = false;
    mount.dataset.webgl = "loading";
    void import("./tower-three-runtime").then(({ createTowerThreeRuntime }) => {
      if (cancelled) return;
      const runtime = createTowerThreeRuntime({
        mount,
        getInteractionMode: () => modeRef.current,
        onStickerSelect: (stickerId, clientX, clientY) => selectRef.current(stickerId, clientX, clientY),
        onCameraChange,
      });
      if (!runtime) return;
      runtimeRef.current = runtime;
      runtime.sync(definition, stateRef.current);
    }).catch(() => {
      mount.dataset.webgl = "unavailable";
    });

    return () => {
      cancelled = true;
      runtimeRef.current?.dispose();
      runtimeRef.current = null;
    };
  }, [definition, onCameraChange]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    runtime.sync(definition, state);
  }, [definition, state]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!pendingMove) return;
    if (!runtime) {
      const fallbackTimer = window.setTimeout(() => completeRef.current(), 760);
      return () => window.clearTimeout(fallbackTimer);
    }
    return runtime.animate(definition, stateRef.current, pendingMove, () => completeRef.current());
  }, [definition, pendingMove]);

  return <div ref={mountRef} className="tower-canvas" aria-label="Interactive three-dimensional Rubik’s Tower">
    <CssTowerFallback definition={definition} state={state} pendingMove={pendingMove} interactionMode={interactionMode} onStickerSelect={onStickerSelect} />
  </div>;
}

const faceNormals = [
  { key: "r", normal: [1, 0, 0] },
  { key: "l", normal: [-1, 0, 0] },
  { key: "u", normal: [0, 1, 0] },
  { key: "d", normal: [0, -1, 0] },
  { key: "f", normal: [0, 0, 1] },
  { key: "b", normal: [0, 0, -1] },
] as const;

const vectorKey = (vector: readonly number[]) => vector.join(",");

function cssPose(position: readonly number[], orientation: readonly (readonly number[])[], unit = 76) {
  const flip = [1, -1, 1];
  const matrix = orientation.map((row, r) => row.map((value, c) => value * flip[r] * flip[c]));
  const values = [
    matrix[0][0], matrix[1][0], matrix[2][0], 0,
    matrix[0][1], matrix[1][1], matrix[2][1], 0,
    matrix[0][2], matrix[1][2], matrix[2][2], 0,
    0, 0, 0, 1,
  ];
  return `translate3d(${position[0] * unit}px,${-position[1] * unit}px,${position[2] * unit}px) matrix3d(${values.join(",")})`;
}

function CssTowerFallback({ definition, state, pendingMove, interactionMode, onStickerSelect }: {
  definition: PuzzleDefinition;
  state: PuzzleState;
  pendingMove: TowerMove | null;
  interactionMode: "simulate" | "colours";
  onStickerSelect: (stickerId: string, clientX: number, clientY: number) => void;
}) {
  const pieces = buildRenderPieces(definition, state);
  const affected = new Set(pendingMove?.affectedPieceIds ?? []);
  const renderPiece = (piece: (typeof pieces)[number]) => {
    const stickers = new Map(piece.stickers.map((sticker) => [vectorKey(sticker.localNormal), sticker]));
    return <div key={piece.id} className="css-cubie" style={{ "--piece-pose": cssPose(piece.worldPosition, piece.orientation) } as CSSProperties}>
      {faceNormals.map((face) => {
        const sticker = stickers.get(vectorKey(face.normal));
        return <div key={face.key} role={sticker && interactionMode === "colours" ? "button" : undefined} tabIndex={sticker && interactionMode === "colours" ? 0 : undefined} aria-label={sticker ? `${sticker.colour} sticker` : undefined} className={`css-cube-face css-face-${face.key} ${sticker ? "has-sticker" : ""}`} onPointerDown={(event) => { if (sticker && interactionMode === "colours") event.stopPropagation(); }} onClick={(event) => { if (sticker && interactionMode === "colours") onStickerSelect(sticker.id, event.clientX, event.clientY); }} onKeyDown={(event) => { if (sticker && interactionMode === "colours" && (event.key === "Enter" || event.key === " ")) { const rect = event.currentTarget.getBoundingClientRect(); onStickerSelect(sticker.id, rect.right, rect.top); } }} style={sticker ? { "--tile": `#${colourHex[sticker.colour].toString(16).padStart(6, "0")}` } as CSSProperties : undefined}>{sticker && <span />}</div>;
      })}
    </div>;
  };
  const turnDirection = pendingMove ? (pendingMove.axis === "y" ? pendingMove.direction : -pendingMove.direction) * pendingMove.angle : 0;
  return <div className={`css-tower-fallback ${interactionMode === "colours" ? "colour-edit" : ""}`}>
    <div className="css-tower-root">
      {pieces.filter((piece) => !affected.has(piece.id)).map(renderPiece)}
      {pendingMove && <div className={`css-turn-group css-axis-${pendingMove.axis}`} style={{ "--fallback-turn": `${turnDirection}deg` } as CSSProperties}>{pieces.filter((piece) => affected.has(piece.id)).map(renderPiece)}</div>}
    </div>
  </div>;
}

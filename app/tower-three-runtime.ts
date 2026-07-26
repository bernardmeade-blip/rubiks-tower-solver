import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import { matrixMultiply, rotateAround, rotationMatrix, type Matrix3 } from "../tower-engine/orientation";
import { type PuzzleDefinition } from "../tower-engine/puzzle-definition";
import { type PuzzleState } from "../tower-engine/puzzle-state";
import { type TowerMove } from "../tower-engine/move-definition";
import { buildRenderPieces } from "./tower-renderer-adapter";

const colourHex = {
  white: 0xf7f2e7,
  yellow: 0xffdc36,
  red: 0xf23836,
  orange: 0xff922e,
  blue: 0x2787e8,
  green: 0x2dbb69,
} as const;

export interface TowerThreeRuntime {
  sync(definition: PuzzleDefinition, state: PuzzleState): void;
  animate(
    definition: PuzzleDefinition,
    state: PuzzleState,
    move: TowerMove,
    onComplete: () => void,
  ): () => void;
  dispose(): void;
}

interface RuntimeOptions {
  mount: HTMLDivElement;
  getInteractionMode: () => "simulate" | "colours";
  onStickerSelect: (stickerId: string, clientX: number, clientY: number) => void;
  onCameraChange?: () => void;
}

function matrixToQuaternion(matrix: Matrix3): THREE.Quaternion {
  const four = new THREE.Matrix4().set(
    matrix[0][0], matrix[0][1], matrix[0][2], 0,
    matrix[1][0], matrix[1][1], matrix[1][2], 0,
    matrix[2][0], matrix[2][1], matrix[2][2], 0,
    0, 0, 0, 1,
  );
  return new THREE.Quaternion().setFromRotationMatrix(four);
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach((material) => material.dispose());
  });
}

export function createTowerThreeRuntime({
  mount,
  getInteractionMode,
  onStickerSelect,
  onCameraChange,
}: RuntimeOptions): TowerThreeRuntime | null {
  const probe = document.createElement("canvas");
  if (!probe.getContext("webgl2") && !probe.getContext("webgl")) {
    mount.dataset.webgl = "unavailable";
    return null;
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf4efe5, 10, 17);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(5.8, 4.2, 7.6);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  mount.appendChild(renderer.domElement);
  mount.dataset.webgl = "ready";

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.minDistance = 6.2;
  controls.maxDistance = 13;
  controls.target.set(0, 0, 0);
  controls.addEventListener("change", () => onCameraChange?.());

  scene.add(new THREE.HemisphereLight(0xfff9ea, 0x40534a, 2.2));
  const key = new THREE.DirectionalLight(0xfff1d3, 4.4);
  key.position.set(4, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fc4ff, 1.6);
  fill.position.set(-5, 1, -3);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 64),
    new THREE.ShadowMaterial({ color: 0x5c4b34, opacity: 0.13 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2.2;
  ground.receiveShadow = true;
  scene.add(ground);

  const guide = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(2.04, 2.04, 2.04)),
    new THREE.LineBasicMaterial({ color: 0x7d8f80, transparent: true, opacity: 0.16 }),
  );
  scene.add(guide);

  const puzzleGroup = new THREE.Group();
  scene.add(puzzleGroup);
  const pieces = new Map<string, THREE.Group>();
  let frame = 0;
  let pointerStart: { x: number; y: number } | null = null;
  let disposed = false;

  const resize = () => {
    const rect = mount.getBoundingClientRect();
    renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false);
    camera.aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(mount);
  resize();

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pointerDown = (event: PointerEvent) => {
    pointerStart = { x: event.clientX, y: event.clientY };
  };
  const pointerUp = (event: PointerEvent) => {
    const start = pointerStart;
    pointerStart = null;
    if (getInteractionMode() !== "colours" || !start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects([...pieces.values()], true).find((entry) => entry.object.userData.stickerId);
    if (hit?.object.userData.stickerId) onStickerSelect(hit.object.userData.stickerId, event.clientX, event.clientY);
  };
  renderer.domElement.addEventListener("pointerdown", pointerDown);
  renderer.domElement.addEventListener("pointerup", pointerUp);

  const render = () => {
    if (disposed) return;
    frame = requestAnimationFrame(render);
    controls.update();
    renderer.render(scene, camera);
  };
  render();

  return {
    sync(definition, state) {
      puzzleGroup.children.forEach(disposeObject);
      puzzleGroup.clear();
      pieces.clear();

      const bodyGeometry = new RoundedBoxGeometry(0.92, 0.92, 0.92, 4, 0.075);
      for (const renderPiece of buildRenderPieces(definition, state)) {
        const group = new THREE.Group();
        group.name = renderPiece.id;
        group.position.fromArray(renderPiece.worldPosition);
        group.quaternion.copy(matrixToQuaternion(renderPiece.orientation));

        const body = new THREE.Mesh(bodyGeometry.clone(), new THREE.MeshStandardMaterial({
          color: renderPiece.kind === "centre" ? 0x171a17 : 0x1c1e1a,
          roughness: 0.38,
          metalness: 0.02,
        }));
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        for (const sticker of renderPiece.stickers) {
          const material = new THREE.MeshStandardMaterial({
            color: colourHex[sticker.colour],
            roughness: 0.48,
            metalness: 0,
            side: THREE.FrontSide,
          });
          const tile = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.72, 0.035, 3, 0.06), material);
          const normal = new THREE.Vector3(...sticker.localNormal);
          tile.position.set(...sticker.localPosition).multiplyScalar(0.965);
          tile.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
          tile.userData.stickerId = sticker.id;
          tile.castShadow = true;
          group.add(tile);
        }
        puzzleGroup.add(group);
        pieces.set(renderPiece.id, group);
      }
      bodyGeometry.dispose();
    },

    animate(definition, state, move, onComplete) {
      const start = performance.now();
      const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 40 : 720;
      let animationFrame = 0;
      const selected = new Set(move.affectedPieceIds);
      const original = buildRenderPieces(definition, state).filter((piece) => selected.has(piece.id));

      for (const id of selected) {
        const group = pieces.get(id);
        group?.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
            child.material.emissive.setHex(0x2d2410);
          }
        });
      }

      const tick = (time: number) => {
        const linear = Math.min(1, (time - start) / duration);
        const eased = linear < 0.5 ? 4 * linear ** 3 : 1 - Math.pow(-2 * linear + 2, 3) / 2;
        const degrees = move.direction * move.angle * eased;
        const turn = rotationMatrix(move.axis, degrees);
        for (const piece of original) {
          const group = pieces.get(piece.id);
          if (!group) continue;
          group.position.fromArray(rotateAround(piece.worldPosition, move.centre, move.axis, degrees));
          group.quaternion.copy(matrixToQuaternion(matrixMultiply(turn, piece.orientation)));
        }
        if (linear < 1) animationFrame = requestAnimationFrame(tick);
        else onComplete();
      };
      animationFrame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(animationFrame);
    },

    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", pointerDown);
      renderer.domElement.removeEventListener("pointerup", pointerUp);
      controls.dispose();
      disposeObject(scene);
      renderer.dispose();
      renderer.domElement.remove();
      mount.dataset.webgl = "unavailable";
    },
  };
}

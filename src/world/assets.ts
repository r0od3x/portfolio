import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export const PIECES = ["pawn", "rook", "knight", "bishop", "queen", "king"] as const;
export type PieceName = (typeof PIECES)[number];
export const PROPS = ["bomb", "beam_me_up", "falling_hazard", "final_verdict", "identity_crisis"] as const;

export type Assets = Record<string, THREE.Object3D>;

/** All of them belong to the two games, so they stream in behind the page. */
export const MODELS = [...PIECES.map((p) => `piece_${p}`), ...PROPS.map((p) => `prop_${p}`), "nature", "rabbit", "fox"];

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

/** The game stores its vertex colours in sRGB; three.js expects linear ones. */
function linearise(geo: THREE.BufferGeometry) {
  const c = geo.getAttribute("color");
  if (!c || geo.userData.linear) return;
  const out = new Float32Array(c.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < c.count; i++) {
    col.setRGB(c.getX(i), c.getY(i), c.getZ(i), THREE.SRGBColorSpace);
    col.toArray(out, i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(out, 3));
  geo.userData.linear = true;
}

export async function loadModels(names: string[], into: Assets, onEach?: (done: number) => void) {
  let done = 0;
  await Promise.all(
    names.map(async (name) => {
      const { scene } = await loader.loadAsync(`/models/${name}.glb`);
      const chess = name.startsWith("piece_") || name.startsWith("prop_");
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (!chess) {
          linearise(m.geometry);
          mat.vertexColors = true;
          mat.roughness = 0.85;
          mat.metalness = 0;
          if (name === "nature") mat.side = THREE.DoubleSide;
        }
      });
      into[name] = scene;
      onEach?.(++done);
    }),
  );
}

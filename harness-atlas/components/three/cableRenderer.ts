import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  OrthographicCamera,
  PMREMGenerator,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { addExposure } from "@/lib/shaders";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export interface CableView {
  yaw: number;
  pitch: number;
  zoom: number;
  exploded: boolean;
}

export type CableRenderer = Awaited<ReturnType<typeof createRenderer>>;

// Offsets are relative to the Blender model's local +X axis. Keep each
// copper core concentric with its insulation even when the bundle fans out.
function separateLayers(model: Group) {
  // Shorten each internal section as it slides out of the next one.
  // The product cutaways have just a sleeve around the wires.
  const layered = model.getObjectByName("jacket");
  const sections = [
    { name: "sleeve", scale: 1, offset: layered ? 2.4 : 1.3 },
    { name: "shield", scale: 0.47, offset: 0.145 },
    { name: "jacket", scale: 0.26, offset: -1.70 },
    { name: "insulation", scale: layered ? 0.39 : 0.59, offset: layered ? -4.28 : -2.44 },
    { name: "conductors", scale: layered ? 0.44 : 0.64, offset: layered ? -4.44 : -2.61 },
  ];
  const moves: ((amount: number) => void)[] = [];
  for (const { name, scale, offset } of sections) {
    const node = model.getObjectByName(name);
    if (!node) continue;
    moves.push((amount) => {
      node.position.x = offset * amount;
      node.scale.x = MathUtils.lerp(1, scale, amount);
    });
  }
  model.traverse((node) => {
    const wire = /^(?:wire|copper)([1-6])$/.exec(node.name);
    if (!wire) return;
    const angle = ((Number(wire[1]) - 1) * Math.PI) / 3 + 0.28;
    const radial = new Vector3(0, Math.cos(angle), Math.sin(angle));
    moves.push((amount) => {
      node.position.copy(radial).multiplyScalar(0.23 * MathUtils.smoothstep(amount, 0.88, 1));
    });
  });
  return (amount: number) => moves.forEach((move) => move(amount));
}

export async function createRenderer(
  url: string,
  signal: AbortSignal,
  onUnavailable: () => void,
  exposure?: "thermal" | "emi",
) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) throw new Error("WebGL 2 unavailable");

  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Model unavailable");
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene: model } = await loader.parseAsync(await response.arrayBuffer(), "");
  signal.throwIfAborted();

  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
  renderer.toneMapping = ACESFilmicToneMapping;
  canvas.addEventListener("webglcontextlost", onUnavailable, { signal });

  const studio = new RoomEnvironment();
  const generator = new PMREMGenerator(renderer);
  const lightMap = generator.fromScene(studio, 0.04, 0.1, 100, { size: 64 });
  studio.dispose();
  generator.dispose();

  const scene = new Scene();
  scene.environment = lightMap.texture;
  scene.environmentIntensity = 0.44;
  const key = new DirectionalLight(0xfff8ef, 2.1);
  key.position.set(-3, 7, 2);
  const rim = new DirectionalLight(0xddeaff, 2.5);
  rim.position.set(1, 2, -4);
  scene.add(key, rim, new HemisphereLight(0xf7faff, 0x9ca7b7, 0.33));

  const camera = new OrthographicCamera(-3.2, 3.2, 8 / 3, -8 / 3, 0.1, 30);
  camera.position.z = 10;
  const orbit = new Group();
  model.rotation.set(0, MathUtils.degToRad(28), MathUtils.degToRad(32), "ZYX");
  const separate = separateLayers(model);
  const animate = exposure ? addExposure(model, exposure) : null;
  if (animate) renderer.setClearColor(0x1b2b43, 1);
  orbit.add(model);
  scene.add(orbit);

  let frame = 0;
  let target: CableView | null = null;
  let spread = 0;
  let progress = exposure ? 1 : 0;
  let lastFrame = 0;
  let poster: HTMLElement | null = null;
  let tilt = 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const axis = new Vector3();
  const extension = model.getObjectByName("jacket") ? 5.15 : 2.8;

  // The first frame uses the poster's exact projection. Ease to a fitted
  // orthographic view for inspection, then render only on input and resize.
  function draw(time: number) {
    frame = 0;
    if (!target || !poster) return;
    if (animate) {
      requestDraw();
      if (time - lastFrame < 1000 / 24) return;
      animate(time / 1000);
    }
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const step = reduced.matches ? 1 : MathUtils.clamp((time - lastFrame) / 380, 0, 1);
    lastFrame = time;
    const goal = Number(target.exploded);
    spread = MathUtils.clamp(goal, spread - step, spread + step);
    progress = Math.min(progress + step, 1);
    const eased = MathUtils.smoothstep(progress, 0, 1);
    const open = MathUtils.smoothstep(spread, 0, 1);
    model.rotation.y = MathUtils.degToRad(28 - 15 * open);
    model.rotation.z = MathUtils.degToRad(exposure ? 12 : 32 - tilt * (1 - eased));
    separate(open);
    orbit.rotation.set(target.pitch * eased, target.yaw * eased, 0);

    // Bound the projection of a cylinder, including its circular end caps.
    axis.set(1, 0, 0).applyQuaternion(model.quaternion).applyQuaternion(orbit.quaternion);
    const extent = (a: number) =>
      (6.5 + extension * open) * Math.abs(a) + (exposure ? 2.8 : 2) * Math.sqrt(Math.max(0, 1 - a * a));
    const fit = 1.09 * Math.max(6, extent(axis.x), extent(axis.y) * width / height);
    let span = fit / target.zoom;
    let cx = 0;
    let cy = 0;
    if (progress < 1) {
      const box = poster.getBoundingClientRect();
      const rect = canvas.getBoundingClientRect();
      span = MathUtils.lerp(6.4 * width / box.width, span, eased);
      cx = (0.5 - (box.left + box.width / 2 - rect.left) / width) * span * (1 - eased);
      cy = ((box.top + box.height / 2 - rect.top) / height - 0.5) * span * height / width * (1 - eased);
    }
    camera.left = cx - span / 2;
    camera.right = cx + span / 2;
    camera.top = cy + span * height / width / 2;
    camera.bottom = cy - span * height / width / 2;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    if (progress < 1 || spread !== goal) requestDraw();
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function resize() {
    tilt = poster ? parseFloat(getComputedStyle(poster).getPropertyValue("--poster-tilt")) || 0 : 0;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    requestDraw();
  }
  const observer = new ResizeObserver(resize);

  return {
    mount(host: HTMLElement, image: HTMLElement) {
      if (canvas.parentElement === host) return;
      poster = image;
      host.append(canvas);
      observer.observe(canvas);
      resize();
    },
    update(view: CableView | null) {
      if (!view) {
        spread = 0;
        progress = exposure ? 1 : 0;
      }
      if (!frame || !target) lastFrame = performance.now();
      target = view;
      requestDraw();
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.remove();
      model.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        node.geometry.dispose();
        for (const material of [node.material].flat()) material.dispose();
      });
      lightMap.dispose();
      renderer.dispose();
    },
  };
}

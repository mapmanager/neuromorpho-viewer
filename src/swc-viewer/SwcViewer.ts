import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildNeuronSceneGroup } from "./geometry.ts";
import { parseSwc } from "./parseSwc.ts";
import { DEFAULT_COMPARTMENT_COLORS } from "./types.ts";
import type {
  ParsedSwc,
  RenderMode,
  SwcQaReport,
  SwcViewerOptions,
} from "./types.ts";

export class SwcViewer {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly colors: Record<number, number>;
  private readonly minRadiusUm: number;
  private readonly radialSegments: number;

  private renderMode: RenderMode;
  private parsed: ParsedSwc | null = null;
  private neuronRoot: THREE.Group | null = null;
  private byType = new Map<number, THREE.Object3D>();
  private hiddenTypes = new Set<number>();
  private rafId = 0;

  constructor(container: HTMLElement, options: SwcViewerOptions = {}) {
    this.container = container;
    this.renderMode = options.renderMode ?? "frusta";
    this.minRadiusUm = options.minRadiusUm ?? 0.15;
    this.radialSegments = options.radialSegments ?? 8;
    this.colors = { ...DEFAULT_COMPARTMENT_COLORS };
    if (options.colors) {
      for (const [k, v] of Object.entries(options.colors)) {
        if (typeof v === "number") this.colors[Number(k)] = v;
      }
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(options.background ?? 0x0f172a);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 20000);
    this.camera.position.set(0, 0, 300);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 1.1);
    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(1, 1.5, 1.2);
    const rim = new THREE.DirectionalLight(0x94a3b8, 0.45);
    rim.position.set(-1, -1, -1);
    this.scene.add(hemi, key, rim);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  loadSwcText(text: string): SwcQaReport {
    this.parsed = parseSwc(text, { minRadiusUm: this.minRadiusUm });
    this.rebuildMesh();
    this.fitCamera();
    return this.parsed.qa;
  }

  setRenderMode(mode: RenderMode): void {
    if (this.renderMode === mode) return;
    this.renderMode = mode;
    this.rebuildMesh();
  }

  setCompartmentVisible(type: number, visible: boolean): void {
    if (visible) this.hiddenTypes.delete(type);
    else this.hiddenTypes.add(type);

    const obj = this.byType.get(type);
    if (obj) obj.visible = visible;
  }

  fitCamera(): void {
    if (!this.neuronRoot) return;
    const box = new THREE.Box3().setFromObject(this.neuronRoot);
    if (box.isEmpty()) return;

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() * 0.5, 10);
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const dist = (radius / Math.sin(fovRad * 0.5)) * 1.15;

    this.controls.target.copy(center);
    this.camera.position.set(center.x, center.y, center.z + dist);
    this.camera.near = Math.max(radius / 500, 0.05);
    this.camera.far = Math.max(dist * 20, 5000);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  /** World units per pixel at the OrbitControls target (1 unit = 1 um). */
  getUmPerPixel(): number {
    const dist = this.camera.position.distanceTo(this.controls.target);
    const heightPx = Math.max(this.container.clientHeight, 1);
    const visibleHeightUm =
      2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * dist;
    return visibleHeightUm / heightPx;
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.clearNeuron();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private rebuildMesh(): void {
    this.clearNeuron();
    if (!this.parsed) return;

    const built = buildNeuronSceneGroup(
      this.parsed,
      this.colors,
      this.renderMode,
      this.radialSegments
    );
    this.neuronRoot = built.root;
    this.byType = built.byType;

    for (const type of this.hiddenTypes) {
      const obj = this.byType.get(type);
      if (obj) obj.visible = false;
    }

    this.scene.add(this.neuronRoot);
  }

  private clearNeuron(): void {
    if (!this.neuronRoot) return;
    this.neuronRoot.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.LineSegments ||
        obj instanceof THREE.InstancedMesh
      ) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
    this.scene.remove(this.neuronRoot);
    this.neuronRoot = null;
    this.byType.clear();
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}

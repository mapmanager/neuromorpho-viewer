/**
 * Framework-agnostic Three.js host for one SWC morphology.
 *
 * Owns WebGL renderer, orbit controls, mesh rebuild, optional µm scale bar,
 * and optional Options chrome (render mode, line width, scale bar, fit,
 * screenshot). Does not know about NeuroMorpho or the demo shell.
 */

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { buildNeuronSceneGroup } from "./geometry.ts";
import { OptionsPanel } from "./OptionsPanel.ts";
import { parseSwc } from "./parseSwc.ts";
import { DEFAULT_COMPARTMENT_COLORS } from "./types.ts";
import type {
  ParsedSwc,
  RenderMode,
  SwcQaReport,
  SwcViewerOptions,
} from "./types.ts";

/**
 * Embeddable SWC viewer.
 *
 * Typical flow: `new SwcViewer(el)` → `loadSwcText(swc)` → optional
 * `setRenderMode` / `setLineWidth` / `setScalebarVisible` / `fitCamera` /
 * `capturePngBlob`. Display settings persist across `loadSwcText` swaps.
 * With `chrome: true` (default), an Options panel exposes the same controls.
 */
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
  private readonly scalebarEl: HTMLDivElement;
  private readonly scalebarBarEl: HTMLDivElement;
  private readonly scalebarLabelEl: HTMLSpanElement;

  private renderMode: RenderMode;
  private lineWidthPx: number;
  private scalebarVisible: boolean;
  private parsed: ParsedSwc | null = null;
  private neuronRoot: THREE.Group | null = null;
  private byType = new Map<number, THREE.Object3D>();
  private hiddenTypes = new Set<number>();
  private rafId = 0;

  private readonly optionsPanel: OptionsPanel | null = null;

  /**
   * @param container - Host element; canvas, scale bar, and optional chrome are appended.
   * @param options - Background, mode, line width, scale bar, chrome, colors, etc.
   */
  constructor(container: HTMLElement, options: SwcViewerOptions = {}) {
    this.container = container;
    this.renderMode = options.renderMode ?? "tubes";
    this.minRadiusUm = options.minRadiusUm ?? 0.15;
    this.radialSegments = options.radialSegments ?? 8;
    this.lineWidthPx = options.lineWidthPx ?? 2;
    this.scalebarVisible = options.scalebarVisible ?? false;
    this.colors = { ...DEFAULT_COMPARTMENT_COLORS };
    if (options.colors) {
      for (const [k, v] of Object.entries(options.colors)) {
        if (typeof v === "number") this.colors[Number(k)] = v;
      }
    }

    if (getComputedStyle(container).position === "static") {
      container.style.position = "relative";
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(options.background ?? 0x0f172a);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 20000);
    this.camera.position.set(0, 0, 300);

    // preserveDrawingBuffer so canvas capture / clipboard PNG works reliably.
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.renderer.domElement.addEventListener("dblclick", () => {
      this.fitCamera();
    });

    const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 1.1);
    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(1, 1.5, 1.2);
    const rim = new THREE.DirectionalLight(0x94a3b8, 0.45);
    rim.position.set(-1, -1, -1);
    this.scene.add(hemi, key, rim);

    this.scalebarEl = document.createElement("div");
    this.scalebarEl.className = "swc-viewer-scalebar";
    this.scalebarEl.setAttribute("aria-hidden", "true");
    Object.assign(this.scalebarEl.style, {
      position: "absolute",
      left: "12px",
      bottom: "12px",
      display: "none",
      flexDirection: "column",
      alignItems: "flex-start",
      gap: "4px",
      pointerEvents: "none",
      zIndex: "2",
      color: "#e2e8f0",
      fontFamily: "ui-sans-serif, system-ui, sans-serif",
      fontSize: "12px",
      textShadow: "0 1px 2px rgba(0,0,0,0.8)",
    } as CSSStyleDeclaration);

    this.scalebarBarEl = document.createElement("div");
    Object.assign(this.scalebarBarEl.style, {
      height: "3px",
      width: "100px",
      background: "#e2e8f0",
      borderRadius: "1px",
      boxShadow: "0 0 0 1px rgba(15,23,42,0.6)",
    } as CSSStyleDeclaration);

    this.scalebarLabelEl = document.createElement("span");
    this.scalebarLabelEl.textContent = "— µm";

    this.scalebarEl.append(this.scalebarBarEl, this.scalebarLabelEl);
    container.appendChild(this.scalebarEl);
    this.applyScalebarVisibility();

    if (options.chrome ?? true) {
      this.optionsPanel = new OptionsPanel(container, {
        setRenderMode: mode => this.setRenderMode(mode),
        setLineWidth: px => this.setLineWidth(px),
        setScalebarVisible: visible => this.setScalebarVisible(visible),
        resetView: () => this.fitCamera(),
        capturePng: () => this.capturePngBlob(),
      });
      this.syncOptions();
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  /**
   * Parse SWC text, rebuild the mesh, fit the camera, and return QA metrics.
   *
   * @param text - Full `.swc` / `.CNG.swc` file contents.
   * @returns Local parse/integrity report for the loaded morphology.
   */
  loadSwcText(text: string): SwcQaReport {
    this.parsed = parseSwc(text, { minRadiusUm: this.minRadiusUm });
    this.rebuildMesh();
    this.fitCamera();
    this.updateScalebar();
    this.syncOptions();
    return this.parsed.qa;
  }

  /**
   * Switch between tapered tubes and centerline rendering.
   *
   * @param mode - `tubes` or `lines`.
   */
  setRenderMode(mode: RenderMode): void {
    if (this.renderMode !== mode) {
      this.renderMode = mode;
      this.rebuildMesh();
    }
    this.syncOptions();
  }

  /**
   * Set screen-space line thickness for **lines** mode (CSS pixels).
   *
   * Updates existing `LineMaterial` instances without a full rebuild when
   * already in lines mode. Frusta mode ignores this until lines are selected.
   *
   * @param px - Linewidth in CSS pixels; clamped to ≥ 0.5.
   */
  setLineWidth(px: number): void {
    const next = Math.max(0.5, px);
    if (this.lineWidthPx !== next) {
      this.lineWidthPx = next;
      if (this.renderMode === "lines" && this.neuronRoot) {
        this.neuronRoot.traverse((obj) => {
          const mat = (obj as THREE.Mesh).material;
          if (mat instanceof LineMaterial) {
            mat.linewidth = next;
          }
        });
      }
    }
    this.syncOptions();
  }

  /**
   * Show or hide a compartment type group (by SWC type id).
   *
   * @param type - SWC compartment type.
   * @param visible - When false, the group stays hidden across rebuilds.
   */
  setCompartmentVisible(type: number, visible: boolean): void {
    if (visible) this.hiddenTypes.delete(type);
    else this.hiddenTypes.add(type);

    const obj = this.byType.get(type);
    if (obj) obj.visible = visible;
  }

  /**
   * Show or hide the HTML micrometre scale bar overlay.
   *
   * @param visible - When true and a morphology is loaded, the bar updates
   *   with camera zoom via {@link getUmPerPixel}.
   */
  setScalebarVisible(visible: boolean): void {
    this.scalebarVisible = visible;
    this.applyScalebarVisibility();
    if (visible) this.updateScalebar();
    this.syncOptions();
  }

  /**
   * Set the WebGL clear / scene background color and match scale-bar contrast.
   *
   * Options chrome stays dark (overlay). Call from a host light/dark toggle.
   *
   * @param hex - RGB as `0xRRGGBB` (e.g. `0x0f172a` dark, `0xf1f5f9` light).
   */
  setBackground(hex: number): void {
    this.scene.background = new THREE.Color(hex);
    const luminance =
      0.2126 * (((hex >> 16) & 0xff) / 255) +
      0.7152 * (((hex >> 8) & 0xff) / 255) +
      0.0722 * ((hex & 0xff) / 255);
    const lightFg = luminance < 0.45;
    const fg = lightFg ? "#e2e8f0" : "#0f172a";
    this.scalebarEl.style.color = fg;
    this.scalebarBarEl.style.background = fg;
    this.scalebarBarEl.style.boxShadow = lightFg
      ? "0 0 0 1px rgba(15,23,42,0.6)"
      : "0 0 0 1px rgba(226,232,240,0.7)";
    this.scalebarEl.style.textShadow = lightFg
      ? "0 1px 2px rgba(0,0,0,0.8)"
      : "0 1px 2px rgba(255,255,255,0.8)";
  }

  /**
   * Reset the camera to frame the loaded morphology (Options “Reset view” and
   * canvas double-click both call this). No-op when nothing is loaded.
   *
   * Orbit always targets the morphology bounding-box center (no panel offset).
   */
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
    this.updateScalebar();
  }

  /**
   * World units (µm) per CSS pixel at the OrbitControls target.
   *
   * @returns µm/px used by the scale bar.
   */
  getUmPerPixel(): number {
    const dist = this.camera.position.distanceTo(this.controls.target);
    const heightPx = Math.max(this.container.clientHeight, 1);
    const visibleHeightUm =
      2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * dist;
    return visibleHeightUm / heightPx;
  }

  /**
   * Capture the current WebGL view as a PNG blob.
   *
   * When the µm scale bar is visible, it is composited into the PNG (matched
   * to the on-screen overlay). Options chrome is never included.
   *
   * @returns PNG image bytes.
   * @throws If the browser cannot export the canvas.
   */
  async capturePngBlob(): Promise<Blob> {
    if (this.scalebarVisible && this.parsed) this.updateScalebar();
    this.renderer.render(this.scene, this.camera);
    const glCanvas = this.renderer.domElement;

    const exportCanvas =
      this.scalebarVisible && this.parsed
        ? this.compositeScalebarOntoCanvas(glCanvas)
        : glCanvas;

    const blob = await new Promise<Blob | null>((resolve) => {
      exportCanvas.toBlob((result) => resolve(result), "image/png");
    });
    if (!blob) {
      throw new Error("PNG capture failed (empty canvas blob).");
    }
    return blob;
  }

  /**
   * Draw the WebGL frame plus a scale bar matching the HTML overlay layout.
   *
   * @param glCanvas - Renderer canvas (may be DPR-scaled).
   * @returns A new 2D canvas ready for `toBlob`.
   */
  private compositeScalebarOntoCanvas(
    glCanvas: HTMLCanvasElement
  ): HTMLCanvasElement {
    const out = document.createElement("canvas");
    out.width = glCanvas.width;
    out.height = glCanvas.height;
    const ctx = out.getContext("2d");
    if (!ctx) {
      throw new Error("PNG capture failed (2D context unavailable).");
    }
    ctx.drawImage(glCanvas, 0, 0);

    const cssW = Math.max(this.container.clientWidth, 1);
    const scale = glCanvas.width / cssW;
    const label = this.scalebarLabelEl.textContent?.trim() || "";
    const barCssW = parseFloat(this.scalebarBarEl.style.width) || 100;
    const left = 12 * scale;
    const bottom = 12 * scale;
    const gap = 4 * scale;
    const barH = 3 * scale;
    const barW = Math.max(barCssW * scale, 1);
    const fontPx = 12 * scale;
    const fg = this.scalebarEl.style.color || "#e2e8f0";

    // Overlay is column: bar above label, group inset from bottom-left.
    const labelBottom = out.height - bottom;
    const barTop = labelBottom - fontPx * 1.2 - gap - barH;
    ctx.fillStyle = fg;
    ctx.fillRect(left, barTop, barW, barH);
    ctx.font = `${fontPx}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    ctx.fillText(label, left, labelBottom);
    return out;
  }

  /** Tear down RAF, observers, GPU resources, chrome, and overlay DOM. */
  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.clearNeuron();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.scalebarEl.remove();
    this.optionsPanel?.dispose();
  }

  /** Mirror the display state into the Options panel. */
  private syncOptions(): void {
    this.optionsPanel?.sync({
      renderMode: this.renderMode,
      lineWidthPx: this.lineWidthPx,
      scalebarVisible: this.scalebarVisible,
    }, this.parsed?.qa.typesPresent ?? [], this.colors);
  }

  private rebuildMesh(): void {
    this.clearNeuron();
    if (!this.parsed) return;

    const built = buildNeuronSceneGroup(
      this.parsed,
      this.colors,
      this.renderMode,
      this.radialSegments,
      { lineWidthPx: this.lineWidthPx }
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
    this.updateScalebar();
  }

  private applyScalebarVisibility(): void {
    this.scalebarEl.style.display = this.scalebarVisible ? "flex" : "none";
  }

  /**
   * Pick a 1–2–5 µm length near ~100 CSS px and size the overlay bar.
   */
  private updateScalebar(): void {
    if (!this.scalebarVisible || !this.parsed) {
      if (!this.parsed) this.scalebarLabelEl.textContent = "— µm";
      return;
    }
    const umPerPx = this.getUmPerPixel();
    if (!Number.isFinite(umPerPx) || umPerPx <= 0) return;

    const targetPx = 100;
    const rawUm = targetPx * umPerPx;
    const niceUm = niceLengthUm(rawUm);
    const widthPx = Math.max(niceUm / umPerPx, 1);
    this.scalebarBarEl.style.width = `${widthPx.toFixed(1)}px`;
    this.scalebarLabelEl.textContent = formatUmLabel(niceUm);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    if (!this.container.clientWidth || !this.container.clientHeight) return;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    if (this.scalebarVisible && this.parsed) this.updateScalebar();
  };
}

/**
 * Round a target length (µm) to a 1–2–5 × 10^n value for readable scale bars.
 *
 * @param rawUm - Desired bar length from target pixel width × µm/px.
 */
function niceLengthUm(rawUm: number): number {
  const clamped = Math.max(rawUm, 1e-6);
  const exp = Math.floor(Math.log10(clamped));
  const magnitude = 10 ** exp;
  const residual = clamped / magnitude;
  let nice: number;
  if (residual < 1.5) nice = 1;
  else if (residual < 3.5) nice = 2;
  else if (residual < 7.5) nice = 5;
  else nice = 10;
  return nice * magnitude;
}

/** Format a scale-bar length for the overlay label. */
function formatUmLabel(um: number): string {
  if (um >= 1000) {
    const mm = um / 1000;
    const text = Number.isInteger(mm) ? String(mm) : mm.toFixed(1);
    return `${text} mm`;
  }
  if (um >= 1) {
    const text = Number.isInteger(um) ? String(um) : um.toFixed(um < 10 ? 1 : 0);
    return `${text} µm`;
  }
  return `${um.toFixed(2)} µm`;
}

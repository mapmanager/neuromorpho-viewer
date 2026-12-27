/** Independent SWC viewports drawn with a single Three.js renderer. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { FIELD_OF_VIEW, fitDistance, framingOf, type Framing } from "./framing.ts";
import { buildNeuronSceneGroup } from "./geometry.ts";
import { OptionsPanel } from "./OptionsPanel.ts";
import { parseSwc } from "./parseSwc.ts";
import { DEFAULT_COMPARTMENT_COLORS, type RenderMode, type SwcGridDisplay, type SwcQaReport } from "./types.ts";

/** Grid placement and independent offsets in CSS pixels and SWC micrometers. */
export interface SwcGridPlacement {
  row?: number;
  column?: number;
  pixels?: { x: number; y: number };
  micrometers?: { x: number; y: number };
}

interface Tile {
  element: HTMLElement;
  surface: HTMLElement;
  message: HTMLElement;
  scale: HTMLElement;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  scene: THREE.Scene;
  placement: SwcGridPlacement;
  parsed?: ReturnType<typeof parseSwc>;
  /** Set with `parsed`. */
  framing?: Framing;
  model?: ReturnType<typeof buildNeuronSceneGroup>;
  mode: RenderMode;
  hidden: Set<number>;
}

/** Radius to show in a tile, in micrometers. An offset tracing needs more room. */
function tileRadius({ framing, placement: { micrometers } }: Tile): number {
  return framing ? framing.radius + Math.hypot(micrometers?.x ?? 0, micrometers?.y ?? 0) : 0;
}

/** Responsive gallery with independent cameras and a nullable selection. */
export class SwcGrid {
  private readonly renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  private readonly background = new THREE.Color(0x0f172a);
  /** Shared by all tiles, and used for tiles added later. */
  private display: SwcGridDisplay = { renderMode: "lines", lineWidthPx: 2, scalebarVisible: false, sameScale: false };
  /** Largest radius among the loaded tiles, in micrometers. Sets the shared scale. */
  private largestRadius = 0;
  private optionsPanel: OptionsPanel | undefined;
  private readonly tiles = new Map<string, Tile>();
  private selected: string | null = null;
  private frame = 0;
  private readonly layoutObserver = new ResizeObserver(() => this.invalidate());

  /**
   * Mount a gallery with responsive columns by default.
   * Supply a scroll container to clip the rendered viewports to its bounds.
   * @param onTileSelection Optional callback for selection via tile input.
   */
  constructor(
    private readonly host: HTMLElement,
    columns?: number,
    private readonly clip?: HTMLElement,
    private readonly onTileSelection?: (id: string | null) => void
  ) {
    if (columns !== undefined && (!Number.isInteger(columns) || columns < 1)) {
      throw new RangeError("Grid columns must be a positive integer");
    }
    Object.assign(host.style, {
      display: "grid", gap: "8px",
      gridTemplateColumns: columns === undefined
        ? "repeat(auto-fill, minmax(min(100%, 240px), 1fr))"
        : `repeat(${columns}, minmax(0, 1fr))`,
    });
    const canvas = this.renderer.domElement;
    Object.assign(canvas.style, { position: "fixed", inset: "0", pointerEvents: "none" });
    canvas.setAttribute("aria-hidden", "true");
    // A restored context starts blank, and tiles are only drawn on request.
    canvas.addEventListener("webglcontextrestored", this.invalidate);
    host.prepend(canvas);
    this.layoutObserver.observe(host);
    if (clip) this.layoutObserver.observe(clip);
    window.addEventListener("scroll", this.invalidate, true);
    window.addEventListener("resize", this.invalidate);
    this.invalidate();
  }

  /** Add a tile, optionally supplying morphology immediately. */
  add(id: string, label: string, text?: string, placement: SwcGridPlacement = {}): void {
    if (this.tiles.has(id)) throw new Error(`Duplicate SWC tile: ${id}`);
    const element = document.createElement("section");
    element.style.gridRowStart = String(placement.row ?? "auto");
    element.style.gridColumnStart = String(placement.column ?? "auto");
    element.style.transform = `translate(${placement.pixels?.x ?? 0}px, ${placement.pixels?.y ?? 0}px)`;
    const surface = document.createElement("div");
    Object.assign(surface.style, { height: "180px", position: "relative", touchAction: "none" });
    surface.tabIndex = 0;
    surface.setAttribute("aria-label", label);
    element.append(label, surface);
    const message = document.createElement("p");
    element.append(message);
    const scale = document.createElement("span");
    Object.assign(scale.style, { display: this.display.scalebarVisible ? "inline-block" : "none", position: "relative", borderBottom: "2px solid currentColor" });
    element.append(scale);
    const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 20000);
    camera.position.z = 300;
    surface.addEventListener("pointerdown", () => this.selectFromInput(id), { capture: true });
    surface.addEventListener("dblclick", () => {
      if (this.selected === id) this.resetView(id);
    });
    surface.addEventListener("keydown", event => {
      if (event.key === "Enter") this.selectFromInput(id);
      if (event.key === "Escape") this.selectFromInput(null);
    });
    const controls = new OrbitControls(camera, surface);
    controls.enabled = false;
    controls.addEventListener("change", this.invalidate);
    const scene = new THREE.Scene();
    scene.background = this.background;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 2));
    const light = new THREE.DirectionalLight(0xffffff, 1.5);
    light.position.set(1, 1, 2);
    scene.add(light);
    this.tiles.set(id, { element, surface, message, scale, camera, controls, scene, placement, mode: this.display.renderMode, hidden: new Set() });
    this.host.append(element);
    this.invalidate();
    if (text !== undefined) this.load(id, text);
  }

  /**
   * Set the background color for existing and future tile scenes.
   * @param hex - RGB color as 0xRRGGBB.
   */
  setBackground(hex: number): void {
    this.background.setHex(hex);
    this.invalidate();
  }

  /**
   * Set the screen-space thickness of all skeletons in the gallery.
   * @param px - Positive line width in CSS pixels.
   * @throws If the width is nonfinite or nonpositive.
   */
  setLineWidth(px: number): void {
    if (!Number.isFinite(px) || px <= 0) throw new RangeError("Line width must be positive and finite");
    if (px === this.display.lineWidthPx) return;
    this.display.lineWidthPx = px;
    this.syncOptions();
    for (const tile of this.tiles.values()) {
      if (!tile.model) continue;
      for (const object of tile.model.byType.values()) {
        if (object instanceof LineSegments2) object.material.linewidth = px;
      }
    }
    this.invalidate();
  }

  /** Return how the gallery is drawn, to restore it in another gallery with {@link setDisplay}. */
  getDisplay(): SwcGridDisplay { return { ...this.display }; }

  /**
   * Change how every tile is drawn, including tiles added later.
   * Changing `sameScale` keeps the viewing angles and resets the zoom.
   * @param changes - Settings to change. Others stay as they are.
   * @throws If the line width is nonfinite or nonpositive.
   */
  setDisplay(changes: Partial<SwcGridDisplay>): void {
    const { renderMode, lineWidthPx, scalebarVisible, sameScale } = changes;
    if (lineWidthPx !== undefined) this.setLineWidth(lineWidthPx);
    if (renderMode !== undefined) {
      this.display.renderMode = renderMode;
      for (const id of this.tiles.keys()) this.setRenderMode(id, renderMode);
    }
    if (scalebarVisible !== undefined) {
      this.display.scalebarVisible = scalebarVisible;
      for (const id of this.tiles.keys()) this.setScalebarVisible(id, scalebarVisible);
    }
    if (sameScale !== undefined && sameScale !== this.display.sameScale) {
      this.display.sameScale = sameScale;
      this.fitAll();
    }
    this.syncOptions();
  }

  /**
   * Add an Options button that controls every tile.
   * @param container - Positioned element above the gallery. The button sits at its top right.
   */
  showOptions(container: HTMLElement): void {
    this.optionsPanel ??= new OptionsPanel(container, {
      setRenderMode: renderMode => this.setDisplay({ renderMode }),
      setLineWidth: lineWidthPx => this.setDisplay({ lineWidthPx }),
      setScalebarVisible: scalebarVisible => this.setDisplay({ scalebarVisible }),
      setSameScale: sameScale => this.setDisplay({ sameScale }),
      resetView: () => this.resetAllViews(),
    });
    this.syncOptions();
  }

  private syncOptions(): void {
    if (!this.optionsPanel) return;
    const types = new Set([...this.tiles.values()].flatMap(tile => tile.parsed?.qa.typesPresent ?? []));
    this.optionsPanel.sync(this.display, [...types].sort((a, b) => a - b), DEFAULT_COMPARTMENT_COLORS);
  }

  /**
   * Put the tiles in a new order without reloading them.
   * @param ids - Tile IDs in display order. Tiles not listed keep their order, before these.
   * @throws If an ID is unknown.
   */
  reorder(ids: readonly string[]): void {
    this.host.append(...ids.map(id => this.tile(id).element));
    this.invalidate();
  }

  /** Return the vertical distance of a tile from the browser viewport in CSS pixels. */
  distanceFromViewport(id: string): number {
    const { top, bottom } = this.tile(id).surface.getBoundingClientRect();
    const clip = this.clip?.getBoundingClientRect();
    return Math.max(0, top - (clip?.bottom ?? window.innerHeight), (clip?.top ?? 0) - bottom);
  }

  /** Display status text for a placeholder or loaded tile. */
  setStatus(id: string, message: string): void {
    this.tile(id).message.textContent = message;
  }

  /**
   * Parse an SWC and initialize its framing. Geometry is built when visible.
   * @returns The QA report for the loaded morphology.
   */
  load(id: string, text: string): SwcQaReport {
    const tile = this.tile(id);
    const parsed = parseSwc(text);
    if (!parsed.nodes.size) throw new Error("SWC contains no valid nodes");
    this.release(tile);
    tile.parsed = parsed;
    tile.framing = framingOf(parsed.nodes.values());
    this.updateLargestRadius();
    tile.message.textContent = "";
    this.resetView(id);
    this.syncOptions();
    this.invalidate();
    return parsed.qa;
  }

  /**
   * Activate one viewport for input, or clear selection with null.
   * @param reveal Scroll the selected tile into view when true.
   */
  select(id: string | null, reveal = false): void {
    if (id !== null) this.tile(id);
    if (this.selected !== null) {
      const old = this.tile(this.selected);
      old.controls.enabled = false;
      old.element.style.outline = "";
    }
    this.selected = id;
    if (id !== null) {
      const tile = this.tile(id);
      tile.controls.enabled = true;
      tile.element.style.outline = "2px solid #38bdf8";
      if (reveal) tile.element.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  private selectFromInput(id: string | null): void {
    this.select(id);
    this.onTileSelection?.(id);
  }

  /** Change the branch geometry for an individual tile. */
  setRenderMode(id: string, mode: RenderMode): void {
    const tile = this.tile(id);
    if (tile.mode === mode) return;
    tile.mode = mode;
    this.release(tile);
    this.invalidate();
  }

  /** Show or hide an SWC compartment in a tile. */
  setCompartmentVisible(id: string, type: number, visible: boolean): void {
    const tile = this.tile(id);
    if (visible) tile.hidden.delete(type);
    else tile.hidden.add(type);
    const object = tile.model?.byType.get(type);
    if (object) object.visible = visible;
    this.invalidate();
  }

  /** Toggle the micrometer scale bar for a tile. */
  setScalebarVisible(id: string, visible: boolean): void {
    this.tile(id).scale.style.display = visible ? "inline-block" : "none";
    this.invalidate();
  }

  /** Fit a tile, or show it at the shared scale, while preserving the current viewing angle. */
  fit(id: string): void { this.frameTile(this.tile(id), false); }

  /** Restore the initial viewing angle and fit. */
  resetView(id: string): void { this.frameTile(this.tile(id), true); }

  /** Restore the initial viewing angle and fit of every tile. */
  resetAllViews(): void { for (const id of this.tiles.keys()) this.resetView(id); }

  /** Remove a tile and release its rendering and input resources. */
  remove(id: string): void {
    const tile = this.tile(id);
    if (this.selected === id) this.select(null);
    this.release(tile);
    tile.controls.dispose();
    tile.element.remove();
    this.tiles.delete(id);
    this.updateLargestRadius();
    this.invalidate();
  }

  /** Unmount the gallery and release the shared renderer. */
  dispose(): void {
    this.optionsPanel?.dispose();
    this.layoutObserver.disconnect();
    window.removeEventListener("scroll", this.invalidate, true);
    window.removeEventListener("resize", this.invalidate);
    for (const id of this.tiles.keys()) this.remove(id);
    cancelAnimationFrame(this.frame);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private tile(id: string): Tile {
    const tile = this.tiles.get(id);
    if (!tile) throw new Error(`Unknown SWC tile: ${id}`);
    return tile;
  }

  private fitAll(): void { for (const id of this.tiles.keys()) this.fit(id); }

  /** Follow the largest loaded tracing. The shared scale changes only when that size does. */
  private updateLargestRadius(): void {
    const largest = Math.max(0, ...[...this.tiles.values()].map(tileRadius));
    if (largest === this.largestRadius) return;
    this.largestRadius = largest;
    if (this.display.sameScale) this.fitAll();
  }

  private frameTile(tile: Tile, reset: boolean): void {
    if (!tile.framing) return;
    const { center } = tile.framing;
    const aspect = Math.max(tile.surface.clientWidth, 1) / Math.max(tile.surface.clientHeight, 1);
    const distance = fitDistance(this.display.sameScale ? this.largestRadius : tileRadius(tile), aspect);
    const direction = reset ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3().copy(tile.camera.position).sub(tile.controls.target).normalize();
    tile.controls.target.copy(center);
    tile.camera.position.copy(center).addScaledVector(direction, distance);
    tile.camera.far = Math.max(distance * 20, 5000);
    tile.camera.updateProjectionMatrix();
    tile.controls.update();
    this.invalidate();
  }

  private release(tile: Tile): void {
    if (!tile.model) return;
    tile.model.root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) material.dispose();
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    tile.model.root.removeFromParent();
    tile.model = undefined;
  }

  private invalidate = (): void => {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  };

  private draw = (): void => {
    this.frame = 0;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const canvas = this.renderer.domElement;
    if (canvas.width !== width || canvas.height !== height) this.renderer.setSize(width, height);
    this.renderer.setScissorTest(false);
    // Scene renders set the WebGL clear color; reset it for the tile gaps.
    this.renderer.setClearColor(0, 0);
    this.renderer.clear();
    this.renderer.setScissorTest(true);
    const clip = this.clip?.getBoundingClientRect();
    const clipLeft = Math.max(0, (clip?.left ?? 0) + (this.clip?.clientLeft ?? 0));
    const clipTop = Math.max(0, (clip?.top ?? 0) + (this.clip?.clientTop ?? 0));
    const clipRight = Math.min(width, this.clip ? clipLeft + this.clip.clientWidth : width);
    const clipBottom = Math.min(height, this.clip ? clipTop + this.clip.clientHeight : height);
    for (const tile of this.tiles.values()) {
      if (!tile.parsed) continue;
      const rect = tile.surface.getBoundingClientRect();
      const left = Math.max(rect.left, clipLeft);
      const top = Math.max(rect.top, clipTop);
      const right = Math.min(rect.right, clipRight);
      const bottom = Math.min(rect.bottom, clipBottom);
      if (right <= left || bottom <= top) {
        this.release(tile);
        continue;
      }
      if (!tile.model) {
        tile.model = buildNeuronSceneGroup(tile.parsed, DEFAULT_COMPARTMENT_COLORS, tile.mode, 6, {
          lineWidthPx: this.display.lineWidthPx,
        });
        const offset = tile.placement.micrometers;
        tile.model.root.position.set(offset?.x ?? 0, offset?.y ?? 0, 0);
        for (const [type, object] of tile.model.byType) object.visible = !tile.hidden.has(type);
        tile.scene.add(tile.model.root);
      }
      tile.camera.aspect = rect.width / rect.height;
      tile.camera.updateProjectionMatrix();
      this.renderer.setViewport(rect.left, height - rect.bottom, rect.width, rect.height);
      this.renderer.setScissor(left, height - bottom, right - left, bottom - top);
      this.renderer.render(tile.scene, tile.camera);
      if (tile.scale.style.display !== "none") {
        const umPerPixel = 2 * Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2)) * tile.camera.position.distanceTo(tile.controls.target) / rect.height;
        const length = Number((umPerPixel * 80).toPrecision(1));
        tile.scale.style.width = `${length / umPerPixel}px`;
        tile.scale.textContent = `${length} µm`;
      }
    }
  };
}

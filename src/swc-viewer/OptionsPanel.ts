/**
 * Options button and dropdown shared by {@link SwcViewer} and {@link SwcGrid}: render
 * mode, line width, scale bar, reset, and optional shared scale and screenshots. It holds no display state.
 */

import { COMPARTMENT_LABELS } from "./types.ts";
import type { RenderMode, SwcDisplay, SwcGridDisplay } from "./types.ts";

/** What the controls do. The owner calls {@link OptionsPanel.sync} after each change. */
export interface OptionsPanelActions {
  setRenderMode: (mode: RenderMode) => void;
  setLineWidth: (px: number) => void;
  setScalebarVisible: (visible: boolean) => void;
  resetView: () => void;
  /** Adds the Same scale checkbox when given. */
  setSameScale?: (sameScale: boolean) => void;
  /** Adds the screenshot buttons when given. */
  capturePng?: () => Promise<Blob>;
}

let panelCount = 0;

/** Dropdown that mirrors and changes one display. Dismiss it with the button, Close or Esc. */
export class OptionsPanel {
  private readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly tubes: HTMLInputElement;
  private readonly lines: HTMLInputElement;
  private readonly lineWidth: HTMLInputElement;
  private readonly scalebar: HTMLInputElement;
  private readonly sameScale: HTMLInputElement;
  private readonly legend: HTMLElement;
  private readonly status: HTMLElement;
  private hasTypes = false;
  // No click-away: choosing another cell elsewhere on the page must keep Options open.
  private readonly onDocumentKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && !this.panel.hidden) this.setOpen(false);
  };

  /**
   * Mount the button at the top right of a positioned container. Call {@link sync} next.
   * @param container - Host element.
   * @param actions - What the controls do.
   */
  constructor(container: HTMLElement, actions: OptionsPanelActions) {
    const { capturePng, setSameScale } = actions;
    const root = document.createElement("div");
    root.className = "swc-viewer-chrome";
    Object.assign(root.style, {
      position: "absolute",
      top: "10px",
      right: "10px",
      zIndex: "3",
      fontFamily: "ui-sans-serif, system-ui, sans-serif",
      fontSize: "12px",
      color: "#e2e8f0",
    } as CSSStyleDeclaration);

    const optionsBtn = document.createElement("button");
    optionsBtn.type = "button";
    optionsBtn.setAttribute("aria-label", "Options");
    const menuIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    menuIcon.setAttribute("viewBox", "0 0 24 24");
    menuIcon.setAttribute("width", "16");
    menuIcon.setAttribute("height", "16");
    menuIcon.setAttribute("aria-hidden", "true");
    const menuLines = document.createElementNS(menuIcon.namespaceURI, "path");
    menuLines.setAttribute("d", "M4 6h16M4 12h16M4 18h16");
    menuLines.setAttribute("stroke", "currentColor");
    menuLines.setAttribute("stroke-width", "2");
    menuLines.setAttribute("stroke-linecap", "round");
    menuIcon.append(menuLines);
    optionsBtn.append(menuIcon);
    optionsBtn.title = "Toggle options (Esc closes)";
    optionsBtn.setAttribute("aria-haspopup", "true");
    optionsBtn.setAttribute("aria-expanded", "false");
    styleChromeButton(optionsBtn);
    optionsBtn.style.display = "inline-grid";
    optionsBtn.style.placeItems = "center";

    const panel = document.createElement("div");
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Viewer options");
    Object.assign(panel.style, {
      position: "absolute",
      top: "calc(100% + 6px)",
      right: "0",
      width: "max-content",
      maxWidth: "min(320px, calc(100vw - 24px))",
      padding: "8px 10px",
      display: "none",
      flexDirection: "column",
      gap: "6px",
      background: "rgba(15, 23, 42, 0.96)",
      border: "1px solid #475569",
      borderRadius: "8px",
      boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
    } as CSSStyleDeclaration);

    const panelHeader = chromeRow();
    panelHeader.style.justifyContent = "space-between";
    const panelTitle = document.createElement("span");
    panelTitle.textContent = "Options";
    panelTitle.style.fontWeight = "600";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "Close";
    closeBtn.title = "Close options (Esc)";
    styleChromeButton(closeBtn);
    panelHeader.append(panelTitle, closeBtn);

    const modeRow = chromeRow();
    modeRow.setAttribute("role", "radiogroup");
    modeRow.setAttribute("aria-label", "Render mode");

    const radioName = `swc-viewer-render-mode-${panelCount++}`; // Radios with one name exclude each other page-wide.
    const tubesRadio = makeRadio(radioName, "tubes", "Tubes");
    const linesRadio = makeRadio(radioName, "lines", "Lines");
    const resetViewBtn = document.createElement("button");
    resetViewBtn.type = "button";
    resetViewBtn.textContent = "Reset view";
    resetViewBtn.title = "Reset the camera. Double-click a cell to reset it.";
    styleChromeButton(resetViewBtn);
    modeRow.append(tubesRadio.label, linesRadio.label, resetViewBtn);

    const lineRow = document.createElement("label");
    styleChromeRow(lineRow);
    const lineWidth = document.createElement("input");
    lineWidth.type = "number";
    lineWidth.min = "1";
    lineWidth.max = "12";
    lineWidth.step = "1";
    lineWidth.setAttribute("aria-label", "Line width in pixels");
    Object.assign(lineWidth.style, {
      width: "3.25rem",
      flex: "0 0 auto",
      background: "#020617",
      color: "#e2e8f0",
      border: "1px solid #475569",
      borderRadius: "4px",
      padding: "2px 4px",
      font: "inherit",
    } as CSSStyleDeclaration);
    const lineWidthLabel = document.createElement("span");
    lineWidthLabel.textContent = "Line width";
    const lineWidthUnit = document.createElement("span");
    lineWidthUnit.textContent = "px";
    lineRow.append(lineWidthLabel, lineWidth, lineWidthUnit);

    const scaleRow = document.createElement("label");
    styleChromeRow(scaleRow);
    scaleRow.style.cursor = "pointer";
    const scalebar = document.createElement("input");
    scalebar.type = "checkbox";
    const scalebarText = document.createElement("span");
    scalebarText.textContent = "Scale bar (µm)";
    scaleRow.append(scalebar, scalebarText);

    const sameScaleRow = document.createElement("label");
    styleChromeRow(sameScaleRow);
    sameScaleRow.style.cursor = "pointer";
    sameScaleRow.title = "Show every cell at the scale that fits the largest one, to compare their sizes.";
    const sameScale = document.createElement("input");
    sameScale.type = "checkbox";
    const sameScaleText = document.createElement("span");
    sameScaleText.textContent = "Same scale";
    sameScaleRow.append(sameScale, sameScaleText);

    const shotRow = chromeRow();
    const shotLabel = document.createElement("span");
    shotLabel.textContent = "Screenshot";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = "Copy";
    styleChromeButton(copyBtn);
    const downloadBtn = document.createElement("button");
    downloadBtn.type = "button";
    downloadBtn.textContent = "Download";
    styleChromeButton(downloadBtn);
    shotRow.append(shotLabel, copyBtn, downloadBtn);

    const legend = document.createElement("div");
    legend.setAttribute("aria-label", "Compartment colors in loaded SWC");
    Object.assign(legend.style, {
      display: "flex",
      flexDirection: "column",
      gap: "3px",
      fontSize: "11px",
      color: "#94a3b8",
      maxWidth: "280px",
    } as CSSStyleDeclaration);
    legend.textContent = "Types: (load an SWC)";

    const status = document.createElement("div");
    status.setAttribute("aria-live", "polite");
    Object.assign(status.style, {
      minHeight: "1.1em",
      fontSize: "11px",
      color: "#93c5fd",
    } as CSSStyleDeclaration);

    panel.append(panelHeader, modeRow, lineRow, scaleRow, ...(setSameScale ? [sameScaleRow] : []), ...(capturePng ? [shotRow] : []), legend, status);
    root.append(optionsBtn, panel);
    container.appendChild(root);

    this.root = root;
    this.panel = panel;
    this.toggle = optionsBtn;
    this.tubes = tubesRadio.input;
    this.lines = linesRadio.input;
    this.lineWidth = lineWidth;
    this.scalebar = scalebar;
    this.sameScale = sameScale;
    this.legend = legend;
    this.status = status;

    optionsBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.setOpen(panel.hidden);
    });
    closeBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.setOpen(false);
    });

    tubesRadio.input.addEventListener("change", () => {
      if (tubesRadio.input.checked) actions.setRenderMode("tubes");
    });
    linesRadio.input.addEventListener("change", () => {
      if (linesRadio.input.checked) actions.setRenderMode("lines");
    });
    lineWidth.addEventListener("change", () => {
      const px = Number(lineWidth.value);
      if (!Number.isFinite(px)) return;
      const clamped = Math.min(12, Math.max(1, Math.round(px)));
      lineWidth.value = String(clamped);
      actions.setLineWidth(clamped);
    });
    scalebar.addEventListener("change", () => {
      actions.setScalebarVisible(scalebar.checked);
    });
    sameScale.addEventListener("change", () => setSameScale?.(sameScale.checked));
    resetViewBtn.addEventListener("click", () => {
      actions.resetView();
      this.setStatus(this.hasTypes ? "View reset." : "Load an SWC first.");
    });
    if (capturePng) {
      copyBtn.addEventListener("click", () => void this.report(copyPng(capturePng), "Copied PNG to clipboard."));
      downloadBtn.addEventListener("click", () => void this.report(downloadPng(capturePng), "Downloaded swc-snapshot.png."));
    }

    document.addEventListener("keydown", this.onDocumentKeyDown);
  }

  /**
   * Show the current display state.
   * @param display - Render mode, line width and scale bar, and the shared scale of a gallery.
   * @param types - SWC type codes present, for the color legend.
   * @param colors - Hex color of each type.
   */
  sync(display: SwcDisplay & Partial<SwcGridDisplay>, types: readonly number[], colors: Readonly<Record<number, number>>): void {
    this.tubes.checked = display.renderMode === "tubes";
    this.lines.checked = display.renderMode === "lines";
    this.lineWidth.value = String(Math.round(display.lineWidthPx));
    this.lineWidth.disabled = display.renderMode !== "lines";
    this.scalebar.checked = display.scalebarVisible;
    this.sameScale.checked = display.sameScale ?? false;
    this.hasTypes = types.length > 0;
    this.showLegend(types, colors);
  }

  /** Remove the button and panel. */
  dispose(): void {
    document.removeEventListener("keydown", this.onDocumentKeyDown);
    this.root.remove();
  }

  private setOpen(open: boolean): void {
    this.panel.hidden = !open;
    this.panel.style.display = open ? "flex" : "none";
    this.toggle.setAttribute("aria-expanded", String(open));
    if (!open) this.setStatus("");
  }

  /** Show SWC type codes present with their render colors. */
  private showLegend(types: readonly number[], colors: Readonly<Record<number, number>>): void {
    this.legend.replaceChildren();
    if (types.length === 0) {
      this.legend.textContent = "Types: (load an SWC)";
      return;
    }
    const title = document.createElement("div");
    title.textContent = "Types";
    this.legend.append(title);
    for (const type of types) {
      const row = chromeRow();
      row.style.gap = "6px";
      const swatch = document.createElement("span");
      const hex = colors[type] ?? 0x94a3b8;
      Object.assign(swatch.style, {
        width: "10px",
        height: "10px",
        borderRadius: "2px",
        background: `#${hex.toString(16).padStart(6, "0")}`,
        flex: "0 0 auto",
        boxShadow: "0 0 0 1px rgba(148,163,184,0.5)",
      } as CSSStyleDeclaration);
      const text = document.createElement("span");
      text.textContent = `${type}: ${COMPARTMENT_LABELS[type] ?? `type ${type}`}`;
      text.style.color = "#cbd5e1";
      row.append(swatch, text);
      this.legend.append(row);
    }
  }

  private setStatus(message: string, isError = false): void {
    this.status.textContent = message;
    this.status.style.color = isError ? "#fca5a5" : "#93c5fd";
  }

  /** Show how an action ended. */
  private async report(action: Promise<void>, done: string): Promise<void> {
    try {
      await action;
      this.setStatus(done);
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error), true);
    }
  }
}

async function copyPng(capture: () => Promise<Blob>): Promise<void> {
  const blob = await capture();
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("Clipboard image API unavailable in this browser.");
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

async function downloadPng(capture: () => Promise<Blob>): Promise<void> {
  const url = URL.createObjectURL(await capture());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "swc-snapshot.png";
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Horizontal nowrap row used throughout Options chrome. */
function chromeRow(): HTMLDivElement {
  const row = document.createElement("div");
  styleChromeRow(row);
  return row;
}

/** Force a single horizontal row (overrides demo `label { flex-direction: column }`). */
function styleChromeRow(el: HTMLElement): void {
  Object.assign(el.style, {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    gap: "8px",
    flexWrap: "nowrap",
    whiteSpace: "nowrap",
  } as CSSStyleDeclaration);
}

/** Shared compact button look for Options chrome. */
function styleChromeButton(button: HTMLButtonElement): void {
  Object.assign(button.style, {
    cursor: "pointer",
    background: "#1e293b",
    color: "#e2e8f0",
    border: "1px solid #475569",
    borderRadius: "6px",
    padding: "4px 8px",
    font: "inherit",
    fontSize: "12px",
    flex: "0 0 auto",
  } as CSSStyleDeclaration);
}

/** Radio + label pair for the Options render-mode group. */
function makeRadio(
  name: string,
  value: RenderMode,
  text: string
): { input: HTMLInputElement; label: HTMLLabelElement } {
  const label = document.createElement("label");
  styleChromeRow(label);
  label.style.gap = "4px";
  label.style.cursor = "pointer";
  const input = document.createElement("input");
  input.type = "radio";
  input.name = name;
  input.value = value;
  const caption = document.createElement("span");
  caption.textContent = text;
  label.append(input, caption);
  return { input, label };
}

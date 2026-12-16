// This project has no bundler (see README / tauri.conf.json `app.withGlobalTauri`),
// so the Tauri JS APIs are read off the `window.__TAURI__` global injected at
// runtime rather than imported as ES modules (bare specifiers like
// "@tauri-apps/api/core" don't resolve without a bundler).
const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const { getCurrentWebview } = window.__TAURI__.webview;
const { ask, open, save } = window.__TAURI__.dialog;
const { revealItemInDir } = window.__TAURI__.opener;
const { getVersion } = window.__TAURI__.app;

const IMAGE_FILTERS = [
  { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif", "gif"] },
];

// Models at or above this size get a confirmation dialog before downloading.
const LARGE_MODEL_THRESHOLD = 100 * 1024 * 1024;

// Android has no folder-picker: `tauri-plugin-dialog`'s `open({ directory:
// true })` always rejects there (`FolderPickerNotImplemented` - there's no
// Storage Access Framework tree-picker wired up), and scoped storage means
// an arbitrary chosen folder usually isn't even writable via a plain path
// anyway. Exports already auto-publish to the Gallery on Android
// regardless (see the Rust `publish_to_gallery` export path), so the
// custom-output-folder UI is simply hidden there instead of silently
// failing when tapped.
const IS_ANDROID = /Android/i.test(navigator.userAgent);
const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);

const $ = (id) => document.getElementById(id);

// ---- Shared elements ----
const statusLine = $("status-line");
const resourceUsageEl = $("resource-usage");
const outputDirDisplay = $("output-dir-display");
const clearOutputDirBtn = $("clear-output-dir-btn");

// ---- Model bar ----
const modelSelect = $("model-select");
const modelBadge = $("model-badge");
const modelDownloadBtn = $("model-download-btn");
const modelDownloadProgress = $("model-download-progress");
const modelProgressFill = $("model-progress-fill");
const modelProgressLabel = $("model-progress-label");
const modelDesc = $("model-desc");

// ---- Settings modal ----
const settingsBtn = $("settings-btn");
const settingsOverlay = $("settings-overlay");
const settingsCloseBtn = $("settings-close-btn");
const themeSelect = $("theme-select");
const exportFormatSelect = $("export-format-select");
const webpQualityRow = $("webp-quality-row");
const webpQualityInput = $("webp-quality-input");
const webpQualityLabel = $("webp-quality-label");
const settingsModelList = $("settings-model-list");
const clearAllModelsBtn = $("clear-all-models-btn");

// ---- Tabs ----
const tabSingle = $("tab-single");
const tabBatch = $("tab-batch");
const panelSingle = $("panel-single");
const panelBatch = $("panel-batch");

// ---- Single mode ----
const singleDropzone = $("single-dropzone");
const singlePickBtn = $("single-pick-btn");
const singleLoading = $("single-loading");
const singleLoadingText = $("single-loading-text");
const singleProgressFill = $("single-progress-fill");
const singleProgressLabel = $("single-progress-label");
const singleResult = $("single-result");
const previewBefore = $("preview-before");
const previewAfter = $("preview-after");
const singleOutputPathEl = $("single-output-path");
const singleRevealBtn = $("single-reveal-btn");
const singleResetBtn = $("single-reset-btn");
const singleEditBgBtn = $("single-edit-bg-btn");
const singleRefineBtn = $("single-refine-btn");
const singleMaskBtn = $("single-mask-btn");
const singleCopyBtn = $("single-copy-btn");
const singlePasteBtn = $("single-paste-btn");
const singlePasteHint = $("single-paste-hint");
const previewViewToggle = $("preview-view-toggle");
const previewGrid = $("preview-grid");
const previewCompare = $("preview-compare");
const compareFrame = $("compare-frame");
const compareBefore = $("compare-before");
const compareAfter = $("compare-after");
const compareRange = $("compare-range");

// ---- Refine editor ----
const refineOverlay = $("refine-editor-overlay");
const refineToolRow = $("refine-tool-row");
const refineBrushPanel = $("refine-brush-panel");
const refineRetouchPanel = $("refine-retouch-panel");
const refineRetouchHint = $("refine-retouch-hint");
const retouchMaskModeRow = $("retouch-mask-mode-row");
const retouchBrushSizeInput = $("retouch-brush-size");
const retouchBrushSizeLabel = $("retouch-brush-size-label");
const retouchFillRow = $("retouch-fill-row");
const retouchFillHint = $("retouch-fill-hint");
const retouchPickSourceBtn = $("retouch-pick-source-btn");
const retouchSourceLabel = $("retouch-source-label");
const retouchStatus = $("retouch-status");
const retouchUndoStrokeBtn = $("retouch-undo-stroke-btn");
const retouchClearBtn = $("retouch-clear-btn");
const retouchPreviewBtn = $("retouch-preview-btn");
const retouchApplyBtn = $("retouch-apply-btn");
const refineCanvas = $("refine-canvas");
const refineLoading = $("refine-loading");
const refineDoneBtn = $("refine-done-btn");
const refineDownloadBtn = $("refine-download-btn");
const refineUndoBtn = $("refine-undo-btn");
const refineRedoBtn = $("refine-redo-btn");
const refineModeRow = $("refine-mode-row");
const refineModeHint = $("refine-mode-hint");
const refineBrushSizeInput = $("refine-brush-size");
const refineBrushSizeLabel = $("refine-brush-size-label");
const refineRestoreToGroup = $("refine-restore-to-group");
const refineRestoreRow = $("refine-restore-row");
const refineRestoreOriginalThumb = $("refine-restore-original-thumb");
const refineRestoreStartThumb = $("refine-restore-start-thumb");
const refineClearBtn = $("refine-clear-btn");
const refineApplyBtn = $("refine-apply-btn");
const refineMaskBtn = $("refine-mask-btn");
const refineCanvasWrap = $("refine-canvas-wrap");
const refineZoomOutBtn = $("refine-zoom-out");
const refineZoomLevel = $("refine-zoom-level");
const refineZoomInBtn = $("refine-zoom-in");
const refineZoomFitBtn = $("refine-zoom-fit");
const refinePanToggleBtn = $("refine-pan-toggle");
const edgeHint = $("edge-hint");
const edgeShiftInput = $("edge-shift");
const edgeSmoothInput = $("edge-smooth");
const edgeFeatherInput = $("edge-feather");
const edgeShiftLabel = $("edge-shift-label");
const edgeSmoothLabel = $("edge-smooth-label");
const edgeFeatherLabel = $("edge-feather-label");
const edgeResetBtn = $("edge-reset-btn");
const edgeApplyBtn = $("edge-apply-btn");

// ---- Background editor ----
const bgEditorOverlay = $("background-editor-overlay");
const bgEditorPreview = $("bg-editor-preview");
const bgEditorLoading = $("bg-editor-loading");
const bgEditorDoneBtn = $("bg-editor-done-btn");
const bgEditorDownloadBtn = $("bg-editor-download-btn");
const bgEditorCopyBtn = $("bg-editor-copy-btn");
const bgSwatchesId = $("bg-swatches-id");
const bgSwatchesGradient = $("bg-swatches-gradient");
const bgGradientControls = $("bg-gradient-controls");
const bgGradientFromInput = $("bg-gradient-from");
const bgGradientToInput = $("bg-gradient-to");
const bgGradientAngleInput = $("bg-gradient-angle");
const bgGradientAngleLabel = $("bg-gradient-angle-label");
const bgSizeSelect = $("bg-size-select");
const bgSizeHint = $("bg-size-hint");
const bgCropEnable = $("bg-crop-enable");
const bgPaddingInput = $("bg-padding");
const bgPaddingLabel = $("bg-padding-label");
const bgSwatchesBasic = $("bg-swatches-basic");
const bgSwatchesPastel = $("bg-swatches-pastel");
const bgSwatchesNeutral = $("bg-swatches-neutral");
const bgSwatchesImageGroup = $("bg-swatches-image-group");
const bgSwatchesImage = $("bg-swatches-image");
const bgShadowEnable = $("bg-shadow-enable");
const bgShadowControls = $("bg-shadow-controls");
const bgShadowPresetsEl = $("bg-shadow-presets");
const bgShadowCustomControls = $("bg-shadow-custom-controls");
const bgShadowAngleInput = $("bg-shadow-angle");
const bgShadowDistanceInput = $("bg-shadow-distance");
const bgShadowOpacityInput = $("bg-shadow-opacity");
const bgShadowOpacityLabel = $("bg-shadow-opacity-label");
const bgShadowOffsetXInput = $("bg-shadow-offset-x");
const bgShadowOffsetXLabel = $("bg-shadow-offset-x-label");
const bgShadowOffsetYInput = $("bg-shadow-offset-y");
const bgShadowOffsetYLabel = $("bg-shadow-offset-y-label");
const bgShadowBlurInput = $("bg-shadow-blur");
const bgShadowBlurLabel = $("bg-shadow-blur-label");
const bgShadow3dControls = $("bg-shadow-3d-controls");
const bgShadowSkew3dInput = $("bg-shadow-skew-3d");
const bgShadowSkew3dLabel = $("bg-shadow-skew-3d-label");
const bgShadowPersp3dInput = $("bg-shadow-persp-3d");
const bgShadowPersp3dLabel = $("bg-shadow-persp-3d-label");
const bgShadowTilt3dInput = $("bg-shadow-tilt-3d");
const bgShadowTilt3dLabel = $("bg-shadow-tilt-3d-label");
const bgShadowContact3dInput = $("bg-shadow-contact-3d");
const bgShadowContact3dLabel = $("bg-shadow-contact-3d-label");
const bgCustomSizeRow = $("bg-custom-size-row");
const bgCustomWidthInput = $("bg-custom-width");
const bgCustomHeightInput = $("bg-custom-height");
const bgBrightnessInput = $("bg-brightness");
const bgInsetTopInput = $("bg-inset-top");
const bgInsetBottomInput = $("bg-inset-bottom");
const bgInsetLeftInput = $("bg-inset-left");
const bgInsetRightInput = $("bg-inset-right");
const bgInsetLabels = {
  top: $("bg-inset-top-label"),
  bottom: $("bg-inset-bottom-label"),
  left: $("bg-inset-left-label"),
  right: $("bg-inset-right-label"),
};
const bgInsetPresets = $("bg-inset-presets");
const bgWatermarkEnable = $("bg-watermark-enable");
const bgWatermarkControls = $("bg-watermark-controls");
const bgWatermarkText = $("bg-watermark-text");
const bgWatermarkFileInput = $("bg-watermark-file-input");
const bgWatermarkLogoBtn = $("bg-watermark-logo-btn");
const bgWatermarkLogoClear = $("bg-watermark-logo-clear");
const bgWatermarkLogoPreview = $("bg-watermark-logo-preview");
const bgWatermarkLogoImg = $("bg-watermark-logo-img");
const bgWatermarkOpacity = $("bg-watermark-opacity");
const bgWatermarkOpacityLabel = $("bg-watermark-opacity-label");
const bgWatermarkSize = $("bg-watermark-size");
const bgWatermarkSizeLabel = $("bg-watermark-size-label");
const bgWatermarkMargin = $("bg-watermark-margin");
const bgWatermarkMarginLabel = $("bg-watermark-margin-label");
const bgWatermarkPositions = $("bg-watermark-positions");
const bgWatermarkColor = $("bg-watermark-color");
const bgWatermarkColorAuto = $("bg-watermark-color-auto");
const bgWatermarkTile = $("bg-watermark-tile");
const bgWatermarkAngleRow = $("bg-watermark-angle-row");
const bgWatermarkAngle = $("bg-watermark-angle");
const bgWatermarkAngleLabel = $("bg-watermark-angle-label");
const bgBrightnessLabel = $("bg-brightness-label");
const bgOverlayFileInput = $("bg-overlay-file-input");
const bgOverlayAddBtn = $("bg-overlay-add-btn");
const bgOverlayList = $("bg-overlay-list");

// ---- Batch mode ----
const batchOptionsEl = $("batch-options");
const batchPreviewPickBtn = $("batch-preview-pick-btn");
const batchSetupEl = $("batch-setup");
const batchPreviewStage = $("batch-preview-stage");
const batchPreviewImg = $("batch-preview-img");
const batchPreviewLoading = $("batch-preview-loading");
const batchSwatchesEl = $("batch-swatches");
const batchShadowEnable = $("batch-shadow-enable");
const batchShadowControls = $("batch-shadow-controls");
const batchShadowPresetsEl = $("batch-shadow-presets");
const batchShadowOpacityInput = $("batch-shadow-opacity");
const batchShadowOpacityLabel = $("batch-shadow-opacity-label");
const batchShadowOffsetXInput = $("batch-shadow-offset-x");
const batchShadowOffsetXLabel = $("batch-shadow-offset-x-label");
const batchShadowOffsetYInput = $("batch-shadow-offset-y");
const batchShadowOffsetYLabel = $("batch-shadow-offset-y-label");
const batchShadowBlurInput = $("batch-shadow-blur");
const batchShadowBlurLabel = $("batch-shadow-blur-label");
const batchShadow3dControls = $("batch-shadow-3d-controls");
const batchShadowSkew3dInput = $("batch-shadow-skew-3d");
const batchShadowSkew3dLabel = $("batch-shadow-skew-3d-label");
const batchShadowPersp3dInput = $("batch-shadow-persp-3d");
const batchShadowPersp3dLabel = $("batch-shadow-persp-3d-label");
const batchShadowTilt3dInput = $("batch-shadow-tilt-3d");
const batchShadowTilt3dLabel = $("batch-shadow-tilt-3d-label");
const batchShadowContact3dInput = $("batch-shadow-contact-3d");
const batchShadowContact3dLabel = $("batch-shadow-contact-3d-label");
const batchNameTemplateInput = $("batch-name-template");
const batchInsetTopInput = $("batch-inset-top");
const batchInsetBottomInput = $("batch-inset-bottom");
const batchInsetLeftInput = $("batch-inset-left");
const batchInsetRightInput = $("batch-inset-right");
const batchInsetLabels = {
  top: $("batch-inset-top-label"),
  bottom: $("batch-inset-bottom-label"),
  left: $("batch-inset-left-label"),
  right: $("batch-inset-right-label"),
};
const batchInsetPresets = $("batch-inset-presets");
const batchOverlayFileInput = $("batch-overlay-file-input");
const batchOverlayAddBtn = $("batch-overlay-add-btn");
const batchOverlayList = $("batch-overlay-list");
const batchSizeSelect = $("batch-size-select");
const batchCustomSizeRow = $("batch-custom-size-row");
const batchCustomWidthInput = $("batch-custom-width");
const batchCustomHeightInput = $("batch-custom-height");
const batchPaddingRow = $("batch-padding-row");
const batchPaddingInput = $("batch-padding");
const batchPaddingLabel = $("batch-padding-label");
const batchBrightnessInput = $("batch-brightness");
const batchBrightnessLabel = $("batch-brightness-label");
const batchDropzone = $("batch-dropzone");
const batchPickFilesBtn = $("batch-pick-files-btn");
const batchStartBtn = $("batch-start-btn");
const batchPreviewBackBtn = $("batch-preview-back-btn");
const batchPickFolderBtn = $("batch-pick-folder-btn");
const batchResult = $("batch-result");
const batchProgressFill = $("batch-progress-fill");
const batchProgressLabel = $("batch-progress-label");
const batchFileList = $("batch-file-list");
const batchRevealBtn = $("batch-reveal-btn");
const batchResetBtn = $("batch-reset-btn");
const batchCancelBtn = $("batch-cancel-btn");
const batchRetryBtn = $("batch-retry-btn");
const batchZipBtn = $("batch-zip-btn");
const batchSummaryEl = $("batch-summary");
const chooseOutputDirBtn = $("choose-output-dir-btn");

// ---- App state ----
let outputDir = null; // null = default: same folder as each source image
let models = []; // ModelInfo[] from the backend
let selectedModelKey = null;
let exportFormat = "png"; // "png" | "webp" | "svg"
const activeProgress = {}; // key -> { downloaded, total } for in-flight downloads

/**
 * Backend model names/descriptions are English. Rather than duplicating them
 * in the HTML dictionary, keep a small table keyed by the model's stable key.
 */
const MODEL_RU = {
  "isnet-general-use": { name: "IS-Net — универсальная", description: "Универсальное вырезание объекта: товары, люди, животные." },
  "isnet-anime": { name: "IS-Net — аниме", description: "Для персонажей и рисунков в стиле аниме." },
  "u2net": { name: "U²-Net — универсальная", description: "Классическая модель вырезания, работает быстро." },
  "u2netp": { name: "U²-Net — облегчённая", description: "Меньше и быстрее, но край чуть грубее." },
  "u2net-human-seg": { name: "U²-Net — люди", description: "Только люди: волосы, одежда, силуэт." },
  "u2net-cloth-seg": { name: "U²-Net — одежда", description: "Одежда по частям: верх, низ, платье." },
  "silueta": { name: "Silueta", description: "Лёгкая модель, близкая к U²-Net по качеству." },
  "birefnet-general": { name: "BiRefNet — универсальная", description: "Самое точное вырезание, включая волосы и полупрозрачные края. Требует больше памяти." },
  "birefnet-portrait": { name: "BiRefNet — портрет", description: "Лучший выбор для людей и портретов." },
  "birefnet-massive": { name: "BiRefNet — повышенная точность", description: "Максимальное качество края, самый требовательный к памяти." },
};
const downloadPromises = new Map(); // key -> in-flight download promise (dedupe)
let lastSingleOutputPath = null;
let lastBatchOutputDir = null;
let busy = false;

// Background editor state (single-image mode only).
let bgBackgroundHex = null; // null = transparent (or a gradient is set)
let bgGradient = null; // { from, to, angleDeg } | null; takes precedence over bgBackgroundHex
let bgSizeKey = "original"; // key into SIZE_PRESETS
let bgCropToSubject = false;
let bgPaddingPct = 0; // 0-50, % of the subject's longer side
let bgShadowEnabled = false;
let bgShadowPreset = "floor3d"; // "floor3d" | "natural" | "overhead" | "left" | "right" | "custom"
let bgShadowOpacity = 45;
let bgShadowAngle = 0;
let bgShadowDistance = 8;
let bgShadowOffsetX = 0;
let bgShadowOffsetY = 0;
let bgShadowBlur = 45;
let bgShadowSkew3d = -45;
let bgShadowPersp3d = 22;
let bgShadowTilt3d = 30;
let bgShadowContact3d = 60;
let bgCustomWidth = 2000;
let bgCustomHeight = 1500;
let bgBrightness = 0;
let bgOverlays = []; // { id, name, dataUrl, xPct, yPct, scalePct }[]
let bgNextOverlayId = 1;

// Position on the output canvas: margins from each edge, in percent.
let bgInsets = { top: 0, bottom: 0, left: 0, right: 0 };

/** Watermark look, shared shape between single mode and batch. */
function emptyWatermark() {
  return {
    enabled: false,
    text: "",
    dataUrl: null,
    colorHex: null, // null = white
    opacity: 40,
    sizePct: 6,
    marginPct: 3,
    position: "bottom-left",
    tile: false,
    tileAngleDeg: -20,
  };
}
let bgWatermark = emptyWatermark();
let batchWatermark = emptyWatermark();
let batchInsets = { top: 0, bottom: 0, left: 0, right: 0 };
let batchOverlays = []; // { id, name, dataUrl, xPct, yPct, scalePct }[]
let batchNextOverlayId = 1;
let bgPreviewDebounceTimer = null;
let bgPreviewRequestId = 0;

// Pristine snapshots of the current single-image session, captured once
// right after processing and never overwritten by later edits — these are
// the refine panel's "Original" (raw source photo) and "Start" (the
// model's own cutout) restore targets.
let sessionOriginalDataUrl = null;
let sessionStartDataUrl = null;

// Refine editor state (single-image mode only).
let refineMode = "erase"; // "erase" | "restore"
let refineRestoreTo = "original"; // "original" | "start"
let refineBrushPercent = 10; // 1-40, % of the image's longer side
let refineStrokes = []; // uncommitted strokes since the last apply/clear
let refineCurrentStroke = null; // in-progress stroke while the pointer is down
let refineUndoDepth = 0; // mirrors the backend's undo stack size
let refineRedoDepth = 0; // mirrors the backend's redo stack size
let refineBaseImg = null; // last committed/previewed result, backs the canvas
let refineOriginalImg = null; // preloaded "Original" source, for the local live-paint proxy
let refineStartImg = null; // preloaded "Start" source, for the local live-paint proxy
let refineSourceImg = null; // whichever of the above matches refineRestoreTo
let refinePointerDown = false;
let refineLastPoint = null;
let refineZoom = 1; // display magnification relative to the fitted view; never changes source resolution
let refineFitScale = 1;
let refinePanMode = false;
let refinePanPointerId = null;
let refinePanStart = null;
const refineTouchPointers = new Map();
let refinePinchStart = null;
let refineTouchGestureConsumed = false;
let refinePreviewDebounceTimer = null;
let refinePreviewRequestId = 0;
let refineLocked = false; // true while an apply/undo/redo request is in flight
// Refine tool selection and mask-first manual removal state.
let refineTool = "brush"; // "brush" | "retouch"
// Exact user-painted mask, optional clone sample, and separate preview/apply.
// The red mask is drawn on this offscreen canvas, never baked into the image.
let retouchStrokes = []; // { points: [{x,y}], radius, erase }
let retouchCurrentStroke = null;
let retouchMaskMode = "paint"; // "paint" | "erase"
let retouchBrushUnits = 10; // tenths of a percent of image diameter
let retouchFillMode = "transparent"; // "transparent" | "clone"
let retouchSamplePoint = null; // normalized point; maps to mask centroid
let retouchPickingSource = false;
let retouchPreviewImage = null;
let retouchPreviewRequestId = 0;
let retouchPreviewReady = false;
let retouchPreviewShown = false;
let retouchPreviewing = false;
let retouchDrawing = false;
const retouchOverlayCanvas = document.createElement("canvas");
// Edge sliders, in the sliders' own integer units (each is 0.1% of the
// image's longer side - see `currentEdgeSpec`). Non-zero means an edge
// adjustment is previewed on the canvas but not yet applied.
let edgeShift = 0; // -20..20
let edgeSmooth = 0; // 0..10
let edgeFeather = 0; // 0..20
let edgePreviewDebounceTimer = null;
let edgePreviewRequestId = 0;

// Batch mode: what the results list currently on screen is showing.
// `entries[i]` is the i-th file of the batch (its position is also the
// `index` the backend reports progress with); `options` and `outputDir` are
// captured when the run starts so a retry produces consistent output.
let batch = null; // { entries, options, outputDir } | null
let batchBackgroundHex = null; // null = keep transparent
let batchGradient = null; // { from, to, angleDeg } | null
let batchShadowPreset = "floor3d";
let batchPreviewLoaded = false;
let batchPreviewDebounceTimer = null;
let batchPreviewRequestId = 0;

const COLOR_NAMES_RU = {
  "#ffffff": "Белый", "#000000": "Чёрный",
  "#dbeafe": "Светло-голубой", "#fbe4ea": "Светло-розовый",
  "#fbe8d3": "Светло-персиковый", "#fdf6e3": "Сливочный",
  "#f3f4f6": "Светло-серый", "#e5e7eb": "Серый",
};

function setStatus(text) {
  text = t(text);
  statusLine.textContent = text;
  // The status line sits at the bottom of the page - off-screen on a phone
  // and hidden under the editors - so a failure is also raised as a toast.
  if (text.startsWith("Failed:")) showToast(text, { kind: "error" });
}

// ---------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------

const toastRegion = $("toast-region");
const TOAST_LIMIT = 3;
const TOAST_MS = { success: 4500, warning: 6500, error: 7000 };

function dismissToast(el) {
  clearTimeout(el._timer);
  if (el.classList.contains("is-leaving")) return;
  el.classList.add("is-leaving");
  setTimeout(() => el.remove(), 180);
}

function armToast(el, duration) {
  clearTimeout(el._timer);
  el._timer = setTimeout(() => dismissToast(el), duration);
}

/**
 * Shows a short-lived confirmation. `kind` is "success" | "warning" |
 * "error". With `actionLabel` + `onAction` a button is added (e.g. "Show").
 * An identical toast that's still up just has its timer refreshed, so a
 * burst of the same error doesn't stack up.
 */
function showToast(message, { kind = "success", actionLabel = null, onAction = null, duration = null } = {}) {
  if (!toastRegion) return;
  message = t(message);
  actionLabel = actionLabel ? t(actionLabel) : actionLabel;
  const ms = duration ?? TOAST_MS[kind] ?? TOAST_MS.success;

  for (const existing of toastRegion.children) {
    if (existing.dataset.message === message && existing.dataset.kind === kind) {
      existing.classList.remove("is-leaving");
      existing._ms = ms;
      armToast(existing, ms);
      return;
    }
  }

  const el = document.createElement("div");
  el.className = `toast toast--${kind}`;
  el.dataset.message = message;
  el.dataset.kind = kind;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  el._ms = ms;

  const text = document.createElement("span");
  text.className = "toast__text";
  text.textContent = message;
  el.appendChild(text);

  // `data-keep-enabled`: setBusy() disables every button while work runs,
  // but a toast's own controls should stay usable.
  if (actionLabel && onAction) {
    const action = document.createElement("button");
    action.type = "button";
    action.className = "toast__action";
    action.textContent = actionLabel;
    action.setAttribute("data-keep-enabled", "");
    action.addEventListener("click", () => {
      dismissToast(el);
      onAction();
    });
    el.appendChild(action);
  }

  const close = document.createElement("button");
  close.type = "button";
  close.className = "toast__close";
  close.textContent = "✕";
  close.setAttribute("aria-label", "Dismiss");
  close.setAttribute("data-keep-enabled", "");
  close.addEventListener("click", () => dismissToast(el));
  el.appendChild(close);

  // Hovering pauses the countdown so there's time to reach the button.
  el.addEventListener("mouseenter", () => clearTimeout(el._timer));
  el.addEventListener("mouseleave", () => armToast(el, el._ms));

  toastRegion.appendChild(el);
  while (toastRegion.children.length > TOAST_LIMIT) {
    toastRegion.firstElementChild.remove();
  }
  armToast(el, ms);
}

/** Last path segment, for showing a file name instead of a long path. */
function baseName(path) {
  return String(path).split(/[/\\]/).pop() || String(path);
}

/** Reveals `path` in the file manager (or opens it in the Gallery on Android, where that's unsupported). */
function revealSavedFile(path) {
  if (!path) return;
  revealItemInDir(path).catch(() => {
    invoke("reveal_last_export_in_gallery").catch((err) => setStatus(String(err)));
  });
}

/** "Saved" toast with a Show action for a file the app just wrote. */
function toastSaved(label, path) {
  showToast(`${label} - ${baseName(path)}`, {
    actionLabel: "Show",
    onAction: () => revealSavedFile(path),
  });
}

function setBusy(isBusy) {
  busy = isBusy;
  for (const btn of document.querySelectorAll("button")) {
    // Controls that must stay usable while work is running (batch Cancel).
    if (btn.hasAttribute("data-keep-enabled")) continue;
    btn.disabled = isBusy;
  }
  // `Start batch` is only enabled once a batch has been chosen.
  if (typeof updateBatchStartState === "function") updateBatchStartState();
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "";
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

function findModel(key) {
  return models.find((m) => m.key === key);
}

// ---------------------------------------------------------------------
// Models: list, select, download, clear
// ---------------------------------------------------------------------

async function refreshModelsList() {
  models = await invoke("list_models");
  populateModelSelect();
  renderModelBar();
  if (!settingsOverlay.hidden) renderSettingsModelList();
}

function populateModelSelect() {
  modelSelect.innerHTML = "";
  for (const m of models) {
    const opt = document.createElement("option");
    opt.value = m.key;
    const shownName = MODEL_RU[m.key]?.name ?? m.displayName;
    opt.textContent = m.downloaded ? shownName : `${shownName} (${formatBytes(m.sizeBytes)})`;
    modelSelect.appendChild(opt);
  }
  if (selectedModelKey) modelSelect.value = selectedModelKey;
}

function renderModelBar() {
  const info = findModel(selectedModelKey);
  if (!info) return;
  modelDesc.textContent = MODEL_RU[info.key]?.description ?? info.description;

  const progress = activeProgress[selectedModelKey];
  if (progress) {
    modelDownloadBtn.hidden = true;
    modelDownloadProgress.hidden = false;
    const pct = progress.total > 0 ? Math.min(100, (progress.downloaded / progress.total) * 100) : 0;
    modelProgressFill.style.width = `${pct}%`;
    modelProgressLabel.textContent = `${formatBytes(progress.downloaded)} / ${formatBytes(progress.total)}`;
    modelBadge.textContent = "Downloading…";
    modelBadge.className = "model-badge badge-warn";
    return;
  }

  modelDownloadProgress.hidden = true;
  if (info.downloaded) {
    modelDownloadBtn.hidden = true;
    modelBadge.textContent = "Ready";
    modelBadge.className = "model-badge badge-ready";
  } else {
    modelDownloadBtn.hidden = false;
    modelBadge.textContent = `Not downloaded (${formatBytes(info.sizeBytes)})`;
    modelBadge.className = "model-badge badge-warn";
  }
}

function renderSettingsModelList() {
  settingsModelList.innerHTML = "";
  for (const m of models) {
    const li = document.createElement("li");
    li.className = "settings-model-row";
    const isSelected = m.key === selectedModelKey;
    const progress = activeProgress[m.key];

    const info = document.createElement("div");
    info.className = "settings-model-info";

    const nameEl = document.createElement("div");
    nameEl.className = "settings-model-name";
    nameEl.textContent = MODEL_RU[m.key]?.name ?? m.displayName;
    if (isSelected) {
      const badge = document.createElement("span");
      badge.className = "model-current-badge";
      badge.textContent = "Current";
      nameEl.appendChild(badge);
    }
    info.appendChild(nameEl);

    const descEl = document.createElement("div");
    descEl.className = "settings-model-desc";
    descEl.textContent = m.description;
    info.appendChild(descEl);

    const metaEl = document.createElement("div");
    metaEl.className = "settings-model-meta";
    metaEl.textContent = `${formatBytes(m.sizeBytes)}${m.downloaded ? " · Downloaded" : ""}`;
    info.appendChild(metaEl);

    li.appendChild(info);

    const actions = document.createElement("div");
    actions.className = "settings-model-actions";

    if (progress) {
      const pct = progress.total > 0 ? Math.min(100, (progress.downloaded / progress.total) * 100) : 0;
      const bar = document.createElement("div");
      bar.className = "settings-model-progress";
      const track = document.createElement("div");
      track.className = "progress-track";
      const fill = document.createElement("div");
      fill.className = "progress-fill";
      fill.style.width = `${pct}%`;
      track.appendChild(fill);
      const label = document.createElement("span");
      label.textContent = `${formatBytes(progress.downloaded)} / ${formatBytes(progress.total)}`;
      bar.append(track, label);
      actions.appendChild(bar);
    } else {
      if (!isSelected) {
        const useBtn = document.createElement("button");
        useBtn.className = "btn btn-secondary btn-sm";
        useBtn.type = "button";
        useBtn.textContent = "Use";
        useBtn.addEventListener("click", () => selectModel(m.key));
        actions.appendChild(useBtn);
      }
      if (m.downloaded) {
        const clearBtn = document.createElement("button");
        clearBtn.className = "btn btn-link";
        clearBtn.type = "button";
        clearBtn.textContent = "Clear";
        if (isSelected) {
          clearBtn.disabled = true;
          clearBtn.title = t("Can't clear the model currently in use");
        }
        clearBtn.addEventListener("click", () => clearOneModel(m.key));
        actions.appendChild(clearBtn);
      } else {
        const dlBtn = document.createElement("button");
        dlBtn.className = "btn btn-primary btn-sm";
        dlBtn.type = "button";
        dlBtn.textContent = "Download";
        dlBtn.addEventListener("click", () => downloadOneModel(m.key));
        actions.appendChild(dlBtn);
      }
    }

    li.appendChild(actions);
    settingsModelList.appendChild(li);
  }
}

/** Downloads `key`, deduping concurrent callers onto the same in-flight request. */
function downloadModelWithProgress(key) {
  if (downloadPromises.has(key)) return downloadPromises.get(key);
  const promise = (async () => {
    activeProgress[key] = { downloaded: 0, total: 0 };
    renderModelBar();
    renderSettingsModelList();
    try {
      const info = await invoke("download_model", { key });
      const idx = models.findIndex((m) => m.key === key);
      if (idx >= 0) models[idx] = info;
      showToast(`${info.displayName} downloaded`);
      return info;
    } finally {
      delete activeProgress[key];
      downloadPromises.delete(key);
      renderModelBar();
      renderSettingsModelList();
    }
  })();
  downloadPromises.set(key, promise);
  return promise;
}

/** Ensures `key` is downloaded, asking for confirmation first if it's large. */
async function ensureModelReady(key) {
  const info = findModel(key);
  if (info?.downloaded) return info;
  if (info && info.sizeBytes >= LARGE_MODEL_THRESHOLD) {
    const proceed = await ask(
      currentLang === "ru"
        ? `«${info.displayName}» занимает ${formatBytes(info.sizeBytes)}. Скачать сейчас? ` +
          "Это произойдёт один раз — потом модель хранится на устройстве."
        : `"${info.displayName}" is ${formatBytes(info.sizeBytes)}. Download it now? ` +
          "This happens once — it's cached on your device afterward.",
      { title: t("Download model"), kind: "info" },
    );
    if (!proceed) throw new Error("Download cancelled.");
  }
  return downloadModelWithProgress(key);
}

async function selectModel(key) {
  const previous = selectedModelKey;
  selectedModelKey = key;
  populateModelSelect();
  renderModelBar();
  renderSettingsModelList();
  try {
    await ensureModelReady(key);
    await invoke("set_selected_model", { key });
  } catch (err) {
    selectedModelKey = previous;
    populateModelSelect();
    renderModelBar();
    renderSettingsModelList();
    setStatus(`Failed: ${err}`);
    return;
  }
  await refreshModelsList();
  setStatus("Ready.");
}

async function downloadOneModel(key) {
  try {
    await ensureModelReady(key);
    await refreshModelsList();
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
}

async function clearOneModel(key) {
  try {
    await invoke("clear_model", { key });
    await refreshModelsList();
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
}

modelSelect.addEventListener("change", () => {
  selectModel(modelSelect.value).catch(() => {});
});

modelDownloadBtn.addEventListener("click", async () => {
  try {
    await ensureModelReady(selectedModelKey);
    await refreshModelsList();
    setStatus("Ready.");
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
});

clearAllModelsBtn.addEventListener("click", async () => {
  const proceed = await ask(
    "Remove all downloaded models from disk? You'll need to re-download them next time you use them.",
    { title: "Clear all models", kind: "warning" },
  );
  if (!proceed) return;
  try {
    await invoke("clear_all_models");
    await refreshModelsList();
    setStatus("Cleared all cached models.");
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
});

// ---------------------------------------------------------------------
// Settings modal
// ---------------------------------------------------------------------

function applyTheme(theme) {
  if (theme === "system") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = theme;
  }
}

settingsBtn.addEventListener("click", () => {
  renderSettingsModelList();
  settingsOverlay.hidden = false;
});

settingsCloseBtn.addEventListener("click", () => {
  settingsOverlay.hidden = true;
});

settingsOverlay.addEventListener("click", (event) => {
  if (event.target === settingsOverlay) settingsOverlay.hidden = true;
});

themeSelect.addEventListener("change", async () => {
  const theme = themeSelect.value;
  applyTheme(theme);
  try {
    await invoke("set_theme", { theme });
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
});

function updateWebpQualityUI(quality) {
  webpQualityRow.hidden = exportFormat !== "webp";
  webpQualityInput.value = String(quality);
  webpQualityLabel.textContent = quality >= 100 ? "Lossless" : `${quality}%`;
}

exportFormatSelect.addEventListener("change", async () => {
  const previous = exportFormat;
  exportFormat = exportFormatSelect.value;
  webpQualityRow.hidden = exportFormat !== "webp";
  try {
    await invoke("set_export_format", { format: exportFormat });
  } catch (err) {
    exportFormat = previous;
    exportFormatSelect.value = previous;
    webpQualityRow.hidden = exportFormat !== "webp";
    setStatus(`Failed: ${err}`);
  }
});

webpQualityInput.addEventListener("input", () => {
  const q = Number(webpQualityInput.value);
  webpQualityLabel.textContent = q >= 100 ? "Lossless" : `${q}%`;
});

webpQualityInput.addEventListener("change", async () => {
  const q = Number(webpQualityInput.value);
  try {
    await invoke("set_webp_quality", { quality: q });
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
});

// ---------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------

function activateTab(which) {
  const single = which === "single";
  tabSingle.classList.toggle("active", single);
  tabBatch.classList.toggle("active", !single);
  tabSingle.setAttribute("aria-selected", String(single));
  tabBatch.setAttribute("aria-selected", String(!single));
  panelSingle.hidden = !single;
  panelBatch.hidden = single;
}

tabSingle.addEventListener("click", () => activateTab("single"));
tabBatch.addEventListener("click", () => activateTab("batch"));

// ---------------------------------------------------------------------
// Output directory
// ---------------------------------------------------------------------

function refreshOutputDirDisplay() {
  outputDirDisplay.textContent = IS_ANDROID
    ? "Saved next to the source photo, and to your Gallery"
    : (outputDir ?? "Same folder as the original image");
  clearOutputDirBtn.hidden = outputDir === null;
}

if (IS_ANDROID) {
  chooseOutputDirBtn.hidden = true;
} else {
  chooseOutputDirBtn.addEventListener("click", async () => {
    try {
      const picked = await open({ multiple: false, directory: true });
      if (picked) {
        outputDir = picked;
        refreshOutputDirDisplay();
      }
    } catch (err) {
      setStatus(String(err));
    }
  });
}

clearOutputDirBtn.addEventListener("click", () => {
  outputDir = null;
  refreshOutputDirDisplay();
});

// ---------------------------------------------------------------------
// Single mode
// ---------------------------------------------------------------------

singlePickBtn.addEventListener("click", async () => {
  const picked = await open({ multiple: false, directory: false, filters: IMAGE_FILTERS });
  if (picked) {
    await processSingle(picked);
  }
});

singleResetBtn.addEventListener("click", () => {
  singleResult.hidden = true;
  singleDropzone.hidden = false;
});

/** Writes the working image's alpha channel as a black-and-white mask file. */
async function exportMask() {
  if (busy) return;
  setBusy(true);
  try {
    setStatus("Saving mask…");
    const outputPath = await invoke("export_mask", { outputDir, exportFormat });
    setStatus(`Saved mask to ${outputPath}`);
    toastSaved("Mask saved", outputPath);
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    setBusy(false);
    if (!refineOverlay.hidden) updateRefineControls();
  }
}

singleMaskBtn.addEventListener("click", exportMask);
refineMaskBtn.addEventListener("click", exportMask);

singleRevealBtn.addEventListener("click", () => {
  // On Android this falls back to opening the exported photo in the
  // gallery app, since there's no "reveal in folder" there.
  revealSavedFile(lastSingleOutputPath);
});

/** Runs a clipboard copy command, with the usual busy/status/toast handling. */
async function copyToClipboard(command, args = {}) {
  if (busy) return;
  setBusy(true);
  try {
    setStatus("Copying…");
    await invoke(command, args);
    setStatus("Copied to the clipboard.");
    showToast("Copied to the clipboard");
  } catch (err) {
    setStatus(`Copy failed: ${err}`);
    showToast(`Copy failed: ${err}`, { kind: "error" });
  } finally {
    setBusy(false);
  }
}

singleCopyBtn.addEventListener("click", () => copyToClipboard("copy_result_to_clipboard"));

// ---- Paste (Cmd/Ctrl+V or the "Paste image" button) ----

/** File name for a pasted image, after the local time: `pasted-20261109-143005`. */
function pastedFileStem() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, "0");
  return `pasted-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
}

function isEditableTarget(target) {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    Boolean(target?.isContentEditable)
  );
}

/** Pasting starts a new single-image run, so only while nothing else is open or running. */
function canAcceptPaste() {
  return !busy && settingsOverlay.hidden && bgEditorOverlay.hidden && refineOverlay.hidden;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error ?? new Error("could not read the pasted file"));
    reader.readAsDataURL(file);
  });
}

async function processPastedPath(path) {
  activateTab("single");
  await processSingle(path);
}

/** Reads the system clipboard through the backend (desktop only). */
async function pasteFromSystemClipboard() {
  if (!canAcceptPaste()) return;
  try {
    const path = await invoke("paste_clipboard_image", { fileStem: pastedFileStem() });
    await processPastedPath(path);
  } catch (err) {
    setStatus(`Paste failed: ${err}`);
    showToast(`Nothing to paste: ${err}`, { kind: "warning" });
  }
}

// Time of the last paste event this page handled. Cmd/Ctrl+V reaches the
// page as a DOM `paste` event on some platforms and not others (it depends
// on the webview and on whether an Edit menu routes it), so the keydown
// handler below falls back to reading the clipboard itself only if no
// paste event shows up shortly after the key press.
let lastPasteEventAt = 0;

document.addEventListener("paste", async (event) => {
  if (isEditableTarget(event.target)) return;
  lastPasteEventAt = Date.now();
  if (!canAcceptPaste()) return;
  event.preventDefault();

  const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
  if (!file) {
    if (!IS_ANDROID) await pasteFromSystemClipboard();
    return;
  }
  try {
    const dataUrl = await readFileAsDataUrl(file);
    const path = await invoke("save_pasted_image", { dataUrl, fileStem: pastedFileStem() });
    await processPastedPath(path);
  } catch (err) {
    setStatus(`Paste failed: ${err}`);
    showToast(`Paste failed: ${err}`, { kind: "error" });
  }
});

document.addEventListener("keydown", (event) => {
  const isPasteKey =
    (IS_MAC ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "v";
  if (!isPasteKey || IS_ANDROID || isEditableTarget(event.target)) return;
  const pressedAt = Date.now();
  setTimeout(() => {
    if (lastPasteEventAt < pressedAt) pasteFromSystemClipboard();
  }, 250);
});

singlePasteBtn.addEventListener("click", pasteFromSystemClipboard);

if (IS_ANDROID) {
  // No backend clipboard on Android; a long-press "Paste" still arrives as a DOM paste event.
  singlePasteBtn.hidden = true;
  singlePasteHint.hidden = true;
  singleCopyBtn.hidden = true;
  bgEditorCopyBtn.hidden = true;
} else {
  $("paste-shortcut").textContent = IS_MAC ? "⌘V" : "Ctrl+V";
}

// ---- Before/after: side by side, or one image with a draggable divider ----

const PREVIEW_VIEW_KEY = "unbagrnd.previewView";

function setPreviewView(view) {
  const compare = view === "compare";
  previewGrid.hidden = compare;
  previewCompare.hidden = !compare;
  for (const btn of previewViewToggle.querySelectorAll(".bg-shadow-preset")) {
    btn.classList.toggle("active", btn.dataset.view === view);
  }
  try {
    localStorage.setItem(PREVIEW_VIEW_KEY, view);
  } catch {
    // Storage unavailable: the choice just isn't remembered.
  }
}

previewViewToggle.addEventListener("click", (event) => {
  const btn = event.target.closest(".bg-shadow-preset");
  if (btn) setPreviewView(btn.dataset.view);
});

compareRange.addEventListener("input", () => {
  compareFrame.style.setProperty("--pos", `${compareRange.value}%`);
});

// The compare view mirrors the side-by-side images, including every refine
// edit that updates the "after" preview.
previewBefore.addEventListener("load", () => {
  compareBefore.src = previewBefore.src;
});
previewAfter.addEventListener("load", () => {
  compareAfter.src = previewAfter.src;
});

try {
  setPreviewView(localStorage.getItem(PREVIEW_VIEW_KEY) === "compare" ? "compare" : "split");
} catch {
  setPreviewView("split");
}

/**
 * There's no real per-percent progress signal for a single inference call
 * (ONNX Runtime doesn't expose one), so this eases a fill toward 90% while
 * the request is in flight and snaps to 100% the moment it resolves — an
 * honest "still working" indicator rather than a claim of exact progress.
 */
function startFakeProgress(fillEl, labelEl) {
  let pct = 0;
  fillEl.style.width = "0%";
  labelEl.textContent = "0%";
  const timer = setInterval(() => {
    pct += (90 - pct) * 0.1 + 0.4;
    if (pct > 90) pct = 90;
    fillEl.style.width = `${pct}%`;
    labelEl.textContent = `${Math.round(pct)}%`;
  }, 150);
  return {
    finish() {
      clearInterval(timer);
      fillEl.style.width = "100%";
      labelEl.textContent = "100%";
    },
    stop() {
      clearInterval(timer);
    },
  };
}

async function processSingle(path) {
  if (busy) return;
  setBusy(true);
  singleDropzone.hidden = true;
  singleResult.hidden = true;
  singleLoadingText.textContent = "Preparing…";
  singleLoading.hidden = false;
  const progress = startFakeProgress(singleProgressFill, singleProgressLabel);
  try {
    setStatus("Preparing…");
    await ensureModelReady(selectedModelKey);

    setStatus("Removing background…");
    singleLoadingText.textContent = "Removing background…";
    const result = await invoke("remove_background_single", {
      inputPath: path,
      outputDir,
      modelKey: selectedModelKey,
      exportFormat,
    });

    progress.finish();
    previewBefore.src = result.beforeDataUrl;
    previewAfter.src = result.afterDataUrl;
    compareRange.value = "50";
    compareFrame.style.setProperty("--pos", "50%");
    sessionOriginalDataUrl = result.beforeDataUrl;
    sessionStartDataUrl = result.afterDataUrl;
    singleOutputPathEl.textContent = result.outputPath;
    lastSingleOutputPath = result.outputPath;

    singleLoading.hidden = true;
    singleDropzone.hidden = true;
    singleResult.hidden = false;
    setStatus("Done.");
  } catch (err) {
    progress.stop();
    singleLoading.hidden = true;
    singleDropzone.hidden = false;
    setStatus(`Failed: ${err}`);
  } finally {
    setBusy(false);
  }
}

// ---------------------------------------------------------------------
// Background editor (single-image mode only)
// ---------------------------------------------------------------------

const BASIC_COLORS = ["#ffffff", "#000000", "#ef4444", "#14b8a6"];
const PASTEL_COLORS = ["#fbe4ea", "#fbe8d3", "#fdf6e3", "#e3f7ea", "#dbeafe", "#e6e6fa"];
const NEUTRAL_COLORS = ["#d1d5db", "#9ca3af", "#6b7280", "#e7d9c9", "#c9a97e", "#7c5a3a"];
// The usual red and blue backdrops for Indonesian ID photos (pas foto).
const ID_PHOTO_COLORS = [
  { hex: "#d7262b", title: "ID photo red (merah)" },
  { hex: "#1e4fa3", title: "ID photo blue (biru)" },
];
const ID_PHOTO_RED = ID_PHOTO_COLORS[0].hex;
const GRADIENT_PRESETS = [
  { from: "#ffffff", to: "#e2e8f0", angleDeg: 180, title: "Studio light" },
  { from: "#a1c4fd", to: "#c2e9fb", angleDeg: 180, title: "Sky" },
  { from: "#ffecd2", to: "#fcb69f", angleDeg: 135, title: "Peach" },
  { from: "#fbc2eb", to: "#a6c1ee", angleDeg: 135, title: "Candy" },
  { from: "#d4fc79", to: "#96e6a1", angleDeg: 135, title: "Mint" },
  { from: "#4b5563", to: "#111827", angleDeg: 180, title: "Studio dark" },
];

/**
 * Output size presets shared by the background editor and batch options.
 * `crop`/`padding` are the defaults applied when a preset is picked (the
 * editor lets you tweak them afterwards); `w`/`h` a fixed output size in
 * pixels; `align: "bottom"` sits the subject on the bottom edge (ID photos,
 * where the shoulders run off the frame). ID photo sizes are at 300 dpi.
 */
const SIZE_PRESETS = [
  { key: "original", label: "Original size", crop: false, padding: 0 },
  { key: "subject", label: "Crop to subject", crop: true, padding: 5 },
  { key: "custom", label: "Custom size...", crop: true, padding: 6, custom: true },
  { key: "portrait-3x4-1500x2000", group: "Marketplace", label: "Portrait 3:4 — 1500×2000", w: 1500, h: 2000, crop: true, padding: 6 },
  { key: "landscape-4x3-2000x1500", group: "Marketplace", label: "Landscape 4:3 — 2000×1500", w: 2000, h: 1500, crop: true, padding: 6 },
  { key: "square-1000", group: "Marketplace", label: "Square 1:1 — 1000×1000", w: 1000, h: 1000, crop: true, padding: 8 },
  { key: "square-2000", group: "Marketplace", label: "Square 1:1 HD — 2000×2000", w: 2000, h: 2000, crop: true, padding: 8 },
  { key: "id-2x3", group: "ID photo (pas foto)", label: "2×3 cm — 236×354", w: 236, h: 354, crop: true, padding: 8, align: "bottom", idPhoto: true },
  { key: "id-3x4", group: "ID photo (pas foto)", label: "3×4 cm — 354×472", w: 354, h: 472, crop: true, padding: 8, align: "bottom", idPhoto: true },
  { key: "id-4x6", group: "ID photo (pas foto)", label: "4×6 cm — 472×709", w: 472, h: 709, crop: true, padding: 8, align: "bottom", idPhoto: true },
  { key: "ig-square", group: "Social", label: "Instagram post 1:1 — 1080×1080", w: 1080, h: 1080, crop: true, padding: 8 },
  { key: "ig-portrait", group: "Social", label: "Instagram portrait 4:5 — 1080×1350", w: 1080, h: 1350, crop: true, padding: 8 },
  { key: "ig-story", group: "Social", label: "Story 9:16 — 1080×1920", w: 1080, h: 1920, crop: true, padding: 10 },
  { key: "wa-sticker", group: "Social", label: "WhatsApp sticker — 512×512", w: 512, h: 512, crop: true, padding: 4, sticker: true },
];

function findSizePreset(key) {
  return SIZE_PRESETS.find((p) => p.key === key) ?? SIZE_PRESETS[0];
}

/** Fills a <select> with SIZE_PRESETS, grouped by `group`. */
function populateSizeSelect(select) {
  select.innerHTML = "";
  const groups = new Map();
  for (const preset of SIZE_PRESETS) {
    const option = document.createElement("option");
    option.value = preset.key;
    option.textContent = preset.label;
    if (!preset.group) {
      select.appendChild(option);
      continue;
    }
    if (!groups.has(preset.group)) {
      const optgroup = document.createElement("optgroup");
      optgroup.label = preset.group;
      groups.set(preset.group, optgroup);
      select.appendChild(optgroup);
    }
    groups.get(preset.group).appendChild(option);
  }
}

/** The backend's FrameSpec for a preset plus crop/padding choices, or null for "leave the image as is". */
function frameSpecFor(preset, crop, paddingPct, customW = null, customH = null, insets = null) {
  const w = preset.custom ? Math.max(1, Math.min(8192, Math.round(Number(customW) || 2000))) : (preset.w ?? null);
  const h = preset.custom ? Math.max(1, Math.min(8192, Math.round(Number(customH) || 1500))) : (preset.h ?? null);
  if (!crop && paddingPct <= 0 && !w) return null;
  // Per-edge margins only make sense on a fixed output size; with "Original
  // size" the canvas is the subject's own bounds, so they are ignored.
  const inset = w ? (insets && hasInsets(insets) ? insets : null) : null;
  return {
    cropToSubject: crop,
    paddingPct,
    width: w,
    height: h,
    // A free position overrides the preset's own alignment (ID photos).
    align: inset ? null : preset.align ?? null,
    insetLeftPct: inset ? clampPct(inset.left) : null,
    insetRightPct: inset ? clampPct(inset.right) : null,
    insetTopPct: inset ? clampPct(inset.top) : null,
    insetBottomPct: inset ? clampPct(inset.bottom) : null,
  };
}

/** True if the user gave the photo a position of its own. */
function hasInsets(insets) {
  return ["top", "bottom", "left", "right"].some((side) => Number(insets[side] || 0) > 0);
}

function clampPct(value) {
  return Math.max(0, Math.min(45, Math.round(Number(value) || 0)));
}

/**
 * The backend's WatermarkSpec for a watermark state, or null when it is off
 * or empty (nothing to draw).
 */
function watermarkSpecOrNull(wm) {
  if (!wm.enabled) return null;
  const text = (wm.text || "").trim();
  if (!text && !wm.dataUrl) return null;
  return {
    text,
    dataUrl: wm.dataUrl,
    colorHex: wm.colorHex,
    opacity: Math.max(0, Math.min(100, Math.round(Number(wm.opacity)))),
    sizePct: Math.max(1, Math.min(40, Number(wm.sizePct))),
    marginPct: Math.max(0, Math.min(25, Number(wm.marginPct))),
    position: wm.position,
    tile: Boolean(wm.tile),
    tileAngleDeg: Number(wm.tileAngleDeg) || 0,
  };
}

function cssGradient(g) {
  return `linear-gradient(${g.angleDeg}deg, ${g.from}, ${g.to})`;
}

function markSwatchSelected(btn) {
  for (const el of bgEditorOverlay.querySelectorAll(".swatch")) el.classList.remove("selected");
  btn.classList.add("selected");
}

function selectBackgroundSwatch(hex, btn) {
  bgBackgroundHex = hex; // null for transparent
  bgGradient = null;
  bgGradientControls.hidden = true;
  markSwatchSelected(btn);
  scheduleBgPreviewUpdate();
}

function selectBackgroundGradient(gradient, btn) {
  bgBackgroundHex = null;
  bgGradient = { from: gradient.from, to: gradient.to, angleDeg: gradient.angleDeg };
  bgGradientFromInput.value = gradient.from;
  bgGradientToInput.value = gradient.to;
  bgGradientAngleInput.value = String(gradient.angleDeg);
  bgGradientAngleLabel.textContent = `${gradient.angleDeg}°`;
  bgGradientControls.hidden = false;
  markSwatchSelected(btn);
  scheduleBgPreviewUpdate();
}

function buildGradientRow(container, onSelect) {
  container.innerHTML = "";
  for (const gradient of GRADIENT_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch gradient-swatch";
    btn.style.background = cssGradient(gradient);
    btn.title = t(gradient.title);
    btn.addEventListener("click", () => onSelect(gradient, btn));
    container.appendChild(btn);
  }
}

/** Builds the ID-photo color row and returns its red swatch, for auto-selecting it. */
function buildIdPhotoRow() {
  bgSwatchesId.innerHTML = "";
  let red = null;
  for (const { hex, title } of ID_PHOTO_COLORS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.style.background = hex;
    btn.title = t(title);
    btn.addEventListener("click", () => selectBackgroundSwatch(hex, btn));
    bgSwatchesId.appendChild(btn);
    if (hex === ID_PHOTO_RED) red = btn;
  }
  return red;
}

/** Live-edits the selected gradient from its from/to/angle controls. */
function onGradientControlInput() {
  if (!bgGradient) return;
  bgGradient = {
    from: bgGradientFromInput.value,
    to: bgGradientToInput.value,
    angleDeg: Number(bgGradientAngleInput.value),
  };
  bgGradientAngleLabel.textContent = `${bgGradient.angleDeg}°`;
  const selected = bgSwatchesGradient.querySelector(".swatch.selected");
  if (selected) selected.style.background = cssGradient(bgGradient);
  scheduleBgPreviewUpdate();
}

bgGradientFromInput.addEventListener("input", onGradientControlInput);
bgGradientToInput.addEventListener("input", onGradientControlInput);
bgGradientAngleInput.addEventListener("input", onGradientControlInput);

function currentFrameSpecOrNull() {
  return frameSpecFor(
    findSizePreset(bgSizeKey),
    bgCropToSubject,
    bgPaddingPct,
    bgCustomWidth,
    bgCustomHeight,
    bgInsets,
  );
}

function renderBgSizeControls() {
  const preset = findSizePreset(bgSizeKey);
  bgSizeSelect.value = preset.key;
  bgCustomSizeRow.hidden = !preset.custom;
  bgCustomWidthInput.value = String(bgCustomWidth);
  bgCustomHeightInput.value = String(bgCustomHeight);
  bgCropEnable.checked = bgCropToSubject;
  bgPaddingInput.value = String(bgPaddingPct);
  bgPaddingLabel.textContent = `${bgPaddingPct}%`;
  let hint = "";
  if (preset.idPhoto) {
    hint = "Pick a red or blue ID photo background above. Printed at 300 dpi.";
  } else if (preset.sticker) {
    hint = "Tip: choose WebP in Settings, and keep the background transparent, for a WhatsApp sticker.";
  } else if (preset.custom) {
    hint = `Saved at exactly ${bgCustomWidth}×${bgCustomHeight} px; the subject is scaled to fit.`;
  } else if (preset.w) {
    hint = `Saved at exactly ${preset.w}×${preset.h} px; the subject is scaled to fit.`;
  }
  bgSizeHint.textContent = hint;
}

bgCustomWidthInput.addEventListener("input", () => {
  bgCustomWidth = Math.max(1, Math.min(8192, Math.round(Number(bgCustomWidthInput.value) || 1)));
  if (bgSizeKey === "custom") {
    bgSizeHint.textContent = `Saved at exactly ${bgCustomWidth}×${bgCustomHeight} px; the subject is scaled to fit.`;
    scheduleBgPreviewUpdate();
  }
});

bgCustomHeightInput.addEventListener("input", () => {
  bgCustomHeight = Math.max(1, Math.min(8192, Math.round(Number(bgCustomHeightInput.value) || 1)));
  if (bgSizeKey === "custom") {
    bgSizeHint.textContent = `Saved at exactly ${bgCustomWidth}×${bgCustomHeight} px; the subject is scaled to fit.`;
    scheduleBgPreviewUpdate();
  }
});

bgBrightnessInput.addEventListener("input", () => {
  bgBrightness = Number(bgBrightnessInput.value);
  bgBrightnessLabel.textContent = `${bgBrightness > 0 ? "+" : ""}${bgBrightness}%`;
  scheduleBgPreviewUpdate();
});

function renderBgOverlayList() {
  bgOverlayList.innerHTML = "";
  for (const ov of bgOverlays) {
    const card = document.createElement("div");
    card.className = "bg-overlay-item";
    card.innerHTML = `
      <div class="bg-overlay-header">
        <span class="bg-overlay-name" title="${ov.name}">${ov.name}</span>
        <button type="button" class="bg-overlay-remove" aria-label="Remove layer">×</button>
      </div>
      <label class="bg-shadow-opacity">
        X
        <input type="range" class="ov-x" min="0" max="100" value="${ov.xPct}" />
        <span class="ov-x-val">${ov.xPct}%</span>
      </label>
      <label class="bg-shadow-opacity">
        Y
        <input type="range" class="ov-y" min="0" max="100" value="${ov.yPct}" />
        <span class="ov-y-val">${ov.yPct}%</span>
      </label>
      <label class="bg-shadow-opacity">
        Scale
        <input type="range" class="ov-scale" min="10" max="120" value="${ov.scalePct}" />
        <span class="ov-scale-val">${ov.scalePct}%</span>
      </label>
    `;
    card.querySelector(".bg-overlay-remove").addEventListener("click", () => {
      bgOverlays = bgOverlays.filter((item) => item.id !== ov.id);
      renderBgOverlayList();
      scheduleBgPreviewUpdate();
    });
    const xInput = card.querySelector(".ov-x");
    const xVal = card.querySelector(".ov-x-val");
    xInput.addEventListener("input", () => {
      ov.xPct = Number(xInput.value);
      xVal.textContent = `${ov.xPct}%`;
      scheduleBgPreviewUpdate();
    });
    const yInput = card.querySelector(".ov-y");
    const yVal = card.querySelector(".ov-y-val");
    yInput.addEventListener("input", () => {
      ov.yPct = Number(yInput.value);
      yVal.textContent = `${ov.yPct}%`;
      scheduleBgPreviewUpdate();
    });
    const sInput = card.querySelector(".ov-scale");
    const sVal = card.querySelector(".ov-scale-val");
    sInput.addEventListener("input", () => {
      ov.scalePct = Number(sInput.value);
      sVal.textContent = `${ov.scalePct}%`;
      scheduleBgPreviewUpdate();
    });
    bgOverlayList.appendChild(card);
  }
}

bgOverlayAddBtn.addEventListener("click", () => {
  bgOverlayFileInput.value = "";
  bgOverlayFileInput.click();
});

bgOverlayFileInput.addEventListener("change", async () => {
  const files = Array.from(bgOverlayFileInput.files || []);
  if (files.length === 0) return;
  for (const file of files) {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    bgOverlays.push({
      id: bgNextOverlayId++,
      name: file.name,
      dataUrl,
      xPct: 50,
      yPct: 50,
      scalePct: 50,
    });
  }
  renderBgOverlayList();
  scheduleBgPreviewUpdate();
});

bgSizeSelect.addEventListener("change", () => {
  const preset = findSizePreset(bgSizeSelect.value);
  bgSizeKey = preset.key;
  bgCropToSubject = preset.crop;
  bgPaddingPct = preset.padding;
  renderBgSizeControls();
  // An ID photo needs a backdrop; default to red if none is picked yet.
  if (preset.idPhoto && bgBackgroundHex === null && bgGradient === null) {
    const red = bgSwatchesId.querySelector(`[title^="ID photo red"]`);
    if (red) {
      selectBackgroundSwatch(ID_PHOTO_RED, red);
      return;
    }
  }
  scheduleBgPreviewUpdate();
});

bgCropEnable.addEventListener("change", () => {
  bgCropToSubject = bgCropEnable.checked;
  scheduleBgPreviewUpdate();
});

bgPaddingInput.addEventListener("input", () => {
  bgPaddingPct = Number(bgPaddingInput.value);
  bgPaddingLabel.textContent = `${bgPaddingPct}%`;
  scheduleBgPreviewUpdate();
});

/** The background editor's current options, as the preview/export/copy commands take them. */
function currentBgEditArgs() {
  return {
    backgroundHex: bgBackgroundHex,
    gradient: bgGradient,
    shadow: currentShadowSpecOrNull(),
    frame: currentFrameSpecOrNull(),
    brightness: bgBrightness !== 0 ? bgBrightness : null,
    overlays: bgOverlays.length > 0
      ? bgOverlays.map((ov) => ({
          dataUrl: ov.dataUrl,
          xPct: ov.xPct,
          yPct: ov.yPct,
          scalePct: ov.scalePct,
        }))
      : null,
    watermark: watermarkSpecOrNull(bgWatermark),
  };
}

function buildSwatchRow(container, colors) {
  container.innerHTML = "";
  for (const hex of colors) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.style.background = hex;
    btn.title = t(hex);
    btn.addEventListener("click", () => selectBackgroundSwatch(hex, btn));
    container.appendChild(btn);
  }
}

/** Builds the basic-colors row (transparent + fixed swatches + a custom color picker) and returns the transparent swatch button, so the caller can mark it selected by default. */
function buildBasicSwatchRow() {
  bgSwatchesBasic.innerHTML = "";

  const transparentBtn = document.createElement("button");
  transparentBtn.type = "button";
  transparentBtn.className = "swatch transparent-swatch";
  transparentBtn.title = t("Transparent");
  transparentBtn.addEventListener("click", () => selectBackgroundSwatch(null, transparentBtn));
  bgSwatchesBasic.appendChild(transparentBtn);

  for (const hex of BASIC_COLORS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.style.background = hex;
    btn.title = t(hex);
    btn.addEventListener("click", () => selectBackgroundSwatch(hex, btn));
    bgSwatchesBasic.appendChild(btn);
  }

  const customInput = document.createElement("input");
  customInput.type = "color";
  customInput.className = "swatch custom-swatch";
  customInput.title = "Custom color";
  customInput.value = "#8855ee";
  customInput.addEventListener("input", () => selectBackgroundSwatch(customInput.value, customInput));
  bgSwatchesBasic.appendChild(customInput);

  return transparentBtn;
}

/**
 * Samples the (already capped-size) "after" preview image client-side to
 * pick two representative colors for the "From your image" swatch row: the
 * average color of the subject's visible pixels, and its most saturated
 * color. Everything here runs locally in a throwaway canvas — no backend
 * round trip needed for a couple of swatch colors.
 */
function extractImageColors(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 40;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, size, size);

      let data;
      try {
        data = ctx.getImageData(0, 0, size, size).data;
      } catch {
        resolve([]);
        return;
      }

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let n = 0;
      let vivid = null;
      let vividSat = -1;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
        if (a < 32) continue;
        rSum += r;
        gSum += g;
        bSum += b;
        n++;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const sat = max === 0 ? 0 : (max - min) / max;
        if (sat > vividSat) {
          vividSat = sat;
          vivid = [r, g, b];
        }
      }
      if (n === 0) {
        resolve([]);
        return;
      }

      const toHex = ([r, g, b]) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
      const avgHex = toHex([Math.round(rSum / n), Math.round(gSum / n), Math.round(bSum / n)]);
      const colors = [avgHex];
      if (vivid && toHex(vivid) !== avgHex) colors.push(toHex(vivid));
      resolve(colors);
    };
    img.onerror = () => resolve([]);
    img.src = dataUrl;
  });
}

function currentShadowSpecOrNull() {
  if (!bgShadowEnabled) return null;
  const is3d = bgShadowPreset === "floor3d";
  return {
    preset: bgShadowPreset,
    opacity: bgShadowOpacity,
    angleDeg: bgShadowPreset === "custom" ? bgShadowAngle : null,
    distancePct: bgShadowPreset === "custom" ? bgShadowDistance : null,
    offsetXPct: bgShadowOffsetX,
    offsetYPct: bgShadowOffsetY,
    blurPct: bgShadowBlur,
    skew3d: is3d ? bgShadowSkew3d : null,
    perspective3d: is3d ? bgShadowPersp3d : null,
    tilt3d: is3d ? bgShadowTilt3d : null,
    contact3d: is3d ? bgShadowContact3d : null,
  };
}

function scheduleBgPreviewUpdate() {
  // Shown immediately on interaction rather than after the debounce delay,
  // so picking a color or toggling the shadow always gives instant
  // feedback that something is happening, not just a frozen preview.
  bgEditorLoading.hidden = false;
  bgEditorPreview.classList.add("is-loading");
  clearTimeout(bgPreviewDebounceTimer);
  bgPreviewDebounceTimer = setTimeout(updateBgPreview, 90);
}

async function updateBgPreview() {
  const requestId = ++bgPreviewRequestId;
  try {
    const dataUrl = await invoke("preview_background", currentBgEditArgs());
    if (requestId !== bgPreviewRequestId) return; // superseded by a newer request
    bgEditorPreview.src = dataUrl;
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    // Only the most recent request gets to clear the loading state — an
    // older, superseded request finishing later must not hide it while a
    // newer one is still in flight.
    if (requestId === bgPreviewRequestId) {
      bgEditorLoading.hidden = true;
      bgEditorPreview.classList.remove("is-loading");
    }
  }
}

singleEditBgBtn.addEventListener("click", async () => {
  bgBackgroundHex = null;
  bgGradient = null;
  bgGradientControls.hidden = true;
  bgSizeKey = "original";
  bgCropToSubject = false;
  bgPaddingPct = 0;
  bgBrightness = 0;
  bgBrightnessInput.value = "0";
  bgBrightnessLabel.textContent = "0%";
  bgOverlays = [];
  renderBgOverlayList();
  renderBgSizeControls();
  bgShadowEnabled = false;
  bgShadowPreset = "floor3d";
  bgShadowOpacity = 45;
  bgShadowAngle = 0;
  bgShadowDistance = 8;
  bgShadowOffsetX = 0;
  bgShadowOffsetY = 0;
  bgShadowBlur = 45;
  bgShadowSkew3d = -45;
  bgShadowPersp3d = 22;
  bgShadowTilt3d = 30;
  bgShadowContact3d = 60;

  bgShadowEnable.checked = false;
  bgShadowControls.hidden = true;
  bgShadowOpacityInput.value = "45";
  bgShadowOpacityLabel.textContent = "45%";
  bgShadowAngleInput.value = "0";
  bgShadowDistanceInput.value = "8";
  bgShadowOffsetXInput.value = "0";
  bgShadowOffsetXLabel.textContent = "0%";
  bgShadowOffsetYInput.value = "0";
  bgShadowOffsetYLabel.textContent = "0%";
  bgShadowBlurInput.value = "45";
  bgShadowBlurLabel.textContent = "45%";
  bgShadowSkew3dInput.value = "-45";
  bgShadowSkew3dLabel.textContent = "-45%";
  bgShadowPersp3dInput.value = "22";
  bgShadowPersp3dLabel.textContent = "22%";
  bgShadowTilt3dInput.value = "30";
  bgShadowTilt3dLabel.textContent = "30%";
  bgShadowContact3dInput.value = "60";
  bgShadowContact3dLabel.textContent = "60%";
  bgShadowCustomControls.hidden = true;
  bgShadow3dControls.hidden = false;
  for (const btn of bgShadowPresetsEl.querySelectorAll(".bg-shadow-preset")) {
    btn.classList.toggle("active", btn.dataset.preset === "floor3d");
  }

  const transparentBtn = buildBasicSwatchRow();
  buildSwatchRow(bgSwatchesPastel, PASTEL_COLORS);
  buildSwatchRow(bgSwatchesNeutral, NEUTRAL_COLORS);
  buildIdPhotoRow();
  buildGradientRow(bgSwatchesGradient, selectBackgroundGradient);
  transparentBtn.classList.add("selected");

  bgEditorPreview.src = previewAfter.src;
  bgEditorPreview.classList.remove("is-loading");
  bgEditorLoading.hidden = true;
  bgEditorOverlay.hidden = false;

  const colors = await extractImageColors(previewAfter.src);
  if (colors.length > 0) {
    bgSwatchesImageGroup.hidden = false;
    buildSwatchRow(bgSwatchesImage, colors);
  } else {
    bgSwatchesImageGroup.hidden = true;
  }
});

bgEditorDoneBtn.addEventListener("click", () => {
  bgEditorOverlay.hidden = true;
});

bgEditorCopyBtn.addEventListener("click", () => copyToClipboard("copy_background_to_clipboard", currentBgEditArgs()));

bgShadowEnable.addEventListener("change", () => {
  bgShadowEnabled = bgShadowEnable.checked;
  bgShadowControls.hidden = !bgShadowEnabled;
  scheduleBgPreviewUpdate();
});

bgShadowPresetsEl.addEventListener("click", (event) => {
  const btn = event.target.closest(".bg-shadow-preset");
  if (!btn) return;
  bgShadowPreset = btn.dataset.preset;
  for (const el of bgShadowPresetsEl.querySelectorAll(".bg-shadow-preset")) {
    el.classList.toggle("active", el === btn);
  }
  bgShadowCustomControls.hidden = bgShadowPreset !== "custom";
  bgShadow3dControls.hidden = bgShadowPreset !== "floor3d";
  scheduleBgPreviewUpdate();
});

bgShadowAngleInput.addEventListener("input", () => {
  bgShadowAngle = Number(bgShadowAngleInput.value);
  scheduleBgPreviewUpdate();
});

bgShadowDistanceInput.addEventListener("input", () => {
  bgShadowDistance = Number(bgShadowDistanceInput.value);
  scheduleBgPreviewUpdate();
});

bgShadowOpacityInput.addEventListener("input", () => {
  bgShadowOpacity = Number(bgShadowOpacityInput.value);
  bgShadowOpacityLabel.textContent = `${bgShadowOpacity}%`;
  scheduleBgPreviewUpdate();
});

bgShadowOffsetXInput.addEventListener("input", () => {
  bgShadowOffsetX = Number(bgShadowOffsetXInput.value);
  bgShadowOffsetXLabel.textContent = `${bgShadowOffsetX}%`;
  scheduleBgPreviewUpdate();
});

bgShadowOffsetYInput.addEventListener("input", () => {
  bgShadowOffsetY = Number(bgShadowOffsetYInput.value);
  bgShadowOffsetYLabel.textContent = `${bgShadowOffsetY}%`;
  scheduleBgPreviewUpdate();
});

bgShadowBlurInput.addEventListener("input", () => {
  bgShadowBlur = Number(bgShadowBlurInput.value);
  bgShadowBlurLabel.textContent = `${bgShadowBlur}%`;
  scheduleBgPreviewUpdate();
});

bgShadowSkew3dInput.addEventListener("input", () => {
  bgShadowSkew3d = Number(bgShadowSkew3dInput.value);
  bgShadowSkew3dLabel.textContent = `${bgShadowSkew3d}%`;
  scheduleBgPreviewUpdate();
});

bgShadowPersp3dInput.addEventListener("input", () => {
  bgShadowPersp3d = Number(bgShadowPersp3dInput.value);
  bgShadowPersp3dLabel.textContent = `${bgShadowPersp3d}%`;
  scheduleBgPreviewUpdate();
});

bgShadowTilt3dInput.addEventListener("input", () => {
  bgShadowTilt3d = Number(bgShadowTilt3dInput.value);
  bgShadowTilt3dLabel.textContent = `${bgShadowTilt3d}%`;
  scheduleBgPreviewUpdate();
});

bgShadowContact3dInput.addEventListener("input", () => {
  bgShadowContact3d = Number(bgShadowContact3dInput.value);
  bgShadowContact3dLabel.textContent = `${bgShadowContact3d}%`;
  scheduleBgPreviewUpdate();
});

bgEditorDownloadBtn.addEventListener("click", async () => {
  if (busy) return;
  setBusy(true);
  try {
    setStatus("Saving…");
    const outputPath = await invoke("export_background", {
      outputDir,
      ...currentBgEditArgs(),
      exportFormat,
    });
    setStatus(`Saved to ${outputPath}`);
    toastSaved("Image saved", outputPath);
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    setBusy(false);
  }
});

// ---------------------------------------------------------------------
// Refine editor (single-image mode only)
// ---------------------------------------------------------------------

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function imageHasMeaningfulTransparency(img) {
  const probe = document.createElement("canvas");
  probe.width = 64;
  probe.height = 64;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, probe.width, probe.height);
  ctx.drawImage(img, 0, 0, probe.width, probe.height);
  const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 245) transparent++;
  }
  return transparent > probe.width * probe.height * 0.01;
}

function redrawRefineCanvasBase(img = refineBaseImg) {
  const ctx = refineCanvas.getContext("2d");
  ctx.clearRect(0, 0, refineCanvas.width, refineCanvas.height);
  const displayImg =
    refineTool === "retouch" && retouchPreviewShown && retouchPreviewImage
      ? retouchPreviewImage
      : img;
  if (displayImg) ctx.drawImage(displayImg, 0, 0, refineCanvas.width, refineCanvas.height);
  if (refineTool === "retouch" && !retouchPreviewShown) drawRetouchOverlay(ctx);
}

/**
 * Paints one brush dab directly onto the canvas for instant visual
 * feedback while dragging — erase clears pixels to transparent, restore
 * reveals the chosen source image. This is a rough local approximation
 * (hard-edged, no feathering); the debounced `preview_refine` round trip
 * started in `endRefineStroke` replaces it with the backend's accurate,
 * feathered result once it lands.
 */
function paintLocalDab(x, y, radiusPx) {
  const ctx = refineCanvas.getContext("2d");
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radiusPx, 0, Math.PI * 2);
  ctx.clip();
  if (refineMode === "restore" && refineSourceImg) {
    ctx.drawImage(refineSourceImg, 0, 0, refineCanvas.width, refineCanvas.height);
  } else {
    ctx.clearRect(x - radiusPx, y - radiusPx, radiusPx * 2, radiusPx * 2);
  }
  ctx.restore();
}

/** Paints dabs along a segment so a fast drag paints a continuous line instead of leaving gaps. */
function paintSegmentLocally(x0, y0, x1, y1, radiusPx) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const step = Math.max(radiusPx / 3, 1);
  const steps = Math.max(1, Math.ceil(dist / step));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    paintLocalDab(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radiusPx);
  }
}

function refineBrushRadiusPx() {
  return (refineBrushPercent / 100) * Math.max(refineCanvas.width, refineCanvas.height);
}

function canvasPointFromEvent(event) {
  const rect = refineCanvas.getBoundingClientRect();
  const scaleX = refineCanvas.width / rect.width;
  const scaleY = refineCanvas.height / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

const REFINE_ZOOM_MIN = 1;
const REFINE_ZOOM_MAX = 8;
const REFINE_ZOOM_STEP = 1.25;

function refineViewportCenterPoint() {
  const rect = refineCanvasWrap.getBoundingClientRect();
  return {
    x: rect.left + refineCanvasWrap.clientLeft + refineCanvasWrap.clientWidth / 2,
    y: rect.top + refineCanvasWrap.clientTop + refineCanvasWrap.clientHeight / 2,
  };
}

function updateRefineZoomControls() {
  const atFit = refineZoom <= REFINE_ZOOM_MIN + 0.001;
  refineZoomLevel.textContent = atFit ? t("Fit") : `${Math.round(refineZoom * 100)}%`;
  refineZoomOutBtn.disabled = atFit;
  refineZoomInBtn.disabled = refineZoom >= REFINE_ZOOM_MAX - 0.001;
  refinePanToggleBtn.setAttribute("aria-pressed", String(refinePanMode));
  refinePanToggleBtn.classList.toggle("active", refinePanMode);
  refineCanvasWrap.classList.toggle("is-pan-mode", refinePanMode);
}

function calculateRefineFitScale() {
  if (!refineCanvas.width || !refineCanvas.height) return 1;
  const styles = getComputedStyle(refineCanvasWrap);
  const horizontalPadding =
    (Number.parseFloat(styles.paddingLeft) || 0) + (Number.parseFloat(styles.paddingRight) || 0);
  const verticalPadding =
    (Number.parseFloat(styles.paddingTop) || 0) + (Number.parseFloat(styles.paddingBottom) || 0);
  const availableWidth = Math.max(1, refineCanvasWrap.clientWidth - horizontalPadding);
  const availableHeight = Math.max(1, refineCanvasWrap.clientHeight - verticalPadding);
  const mobileHeightLimit = window.innerHeight * 0.45 - 110;
  const imageHeightLimit = window.matchMedia("(max-width: 720px)").matches
    ? Math.max(1, mobileHeightLimit)
    : Math.max(1, window.innerHeight * 0.68);
  return Math.min(
    1,
    availableWidth / refineCanvas.width,
    availableHeight / refineCanvas.height,
    imageHeightLimit / refineCanvas.height,
  );
}

function applyRefineCanvasDisplaySize() {
  if (!refineCanvas.width || !refineCanvas.height) return;
  const scale = Math.max(0.001, refineFitScale * refineZoom);
  // CSS size alone changes the view. The canvas backing dimensions (and all
  // normalized brush/mask coordinates) remain at the source image resolution.
  refineCanvas.style.width = `${refineCanvas.width * scale}px`;
  refineCanvas.style.height = `${refineCanvas.height * scale}px`;
}

function keepRefineImagePointAt(anchor, normalizedPoint) {
  if (!anchor || !normalizedPoint) return;
  const rect = refineCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  refineCanvasWrap.scrollLeft += rect.left + normalizedPoint.x * rect.width - anchor.x;
  refineCanvasWrap.scrollTop += rect.top + normalizedPoint.y * rect.height - anchor.y;
}

function setRefineZoom(nextZoom, anchor = refineViewportCenterPoint()) {
  const clampedZoom = Math.min(REFINE_ZOOM_MAX, Math.max(REFINE_ZOOM_MIN, nextZoom));
  if (Math.abs(clampedZoom - refineZoom) < 0.001) return;

  const rect = refineCanvas.getBoundingClientRect();
  const normalizedPoint = rect.width && rect.height
    ? {
        x: Math.max(0, Math.min(1, (anchor.x - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (anchor.y - rect.top) / rect.height)),
      }
    : null;
  refineZoom = clampedZoom;
  applyRefineCanvasDisplaySize();
  keepRefineImagePointAt(anchor, normalizedPoint);
  updateRefineZoomControls();
}

function updateRefineViewport({ preserveCenter = true } = {}) {
  if (refineOverlay.hidden || !refineCanvas.width || !refineCanvas.height) return;
  const anchor = preserveCenter ? refineViewportCenterPoint() : null;
  const rect = refineCanvas.getBoundingClientRect();
  const normalizedPoint = anchor && rect.width && rect.height
    ? {
        x: Math.max(0, Math.min(1, (anchor.x - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (anchor.y - rect.top) / rect.height)),
      }
    : null;
  refineFitScale = calculateRefineFitScale();
  applyRefineCanvasDisplaySize();
  keepRefineImagePointAt(anchor, normalizedPoint);
  updateRefineZoomControls();
}

function fitRefineCanvas() {
  refineZoom = REFINE_ZOOM_MIN;
  refinePanMode = false;
  if (refineCanvas.width && refineCanvas.height) {
    refineFitScale = calculateRefineFitScale();
    applyRefineCanvasDisplaySize();
    refineCanvasWrap.scrollLeft = 0;
    refineCanvasWrap.scrollTop = 0;
  }
  updateRefineZoomControls();
}

refineZoomOutBtn.addEventListener("click", () => {
  setRefineZoom(refineZoom / REFINE_ZOOM_STEP);
});
refineZoomInBtn.addEventListener("click", () => {
  setRefineZoom(refineZoom * REFINE_ZOOM_STEP);
});
refineZoomFitBtn.addEventListener("click", fitRefineCanvas);
refinePanToggleBtn.addEventListener("click", () => {
  refinePanMode = !refinePanMode;
  updateRefineZoomControls();
});

refineCanvas.addEventListener("wheel", (event) => {
  if (refineOverlay.hidden || !refineCanvas.width) return;
  const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE
    ? 16
    : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
      ? refineCanvasWrap.clientHeight
      : 1;
  const delta = Math.max(-200, Math.min(200, event.deltaY * unit));
  setRefineZoom(refineZoom * Math.exp(-delta * 0.001), { x: event.clientX, y: event.clientY });
  event.preventDefault();
}, { passive: false });

function captureRefinePointer(event) {
  try {
    refineCanvas.setPointerCapture(event.pointerId);
  } catch {
    // A pointer can already have been released by the time a gesture is cancelled.
  }
}

function startRefinePan(event) {
  refinePanPointerId = event.pointerId;
  refinePanStart = {
    x: event.clientX,
    y: event.clientY,
    scrollLeft: refineCanvasWrap.scrollLeft,
    scrollTop: refineCanvasWrap.scrollTop,
  };
  refineCanvasWrap.classList.add("is-panning");
  captureRefinePointer(event);
}

function stopRefinePan() {
  refinePanPointerId = null;
  refinePanStart = null;
  refineCanvasWrap.classList.remove("is-panning");
}

function moveRefinePan(event) {
  if (refinePanPointerId !== event.pointerId || !refinePanStart) return;
  refineCanvasWrap.scrollLeft = refinePanStart.scrollLeft - (event.clientX - refinePanStart.x);
  refineCanvasWrap.scrollTop = refinePanStart.scrollTop - (event.clientY - refinePanStart.y);
  event.preventDefault();
  event.stopImmediatePropagation();
}

function cancelRefineStrokeForGesture() {
  let needsRedraw = false;
  if (retouchDrawing || retouchCurrentStroke) {
    retouchDrawing = false;
    retouchCurrentStroke = null;
    needsRedraw = true;
    updateRetouchControls();
  }
  if (refinePointerDown || refineCurrentStroke) {
    refinePointerDown = false;
    refineCurrentStroke = null;
    refineLastPoint = null;
    needsRedraw = true;
  }
  if (needsRedraw) redrawRefineCanvasBase();
}

function currentRefinePinch() {
  const points = [...refineTouchPointers.values()].slice(0, 2);
  if (points.length < 2) return null;
  const first = points[0];
  const second = points[1];
  return {
    distance: Math.hypot(second.x - first.x, second.y - first.y),
    center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
  };
}

function beginRefinePinch() {
  const pinch = currentRefinePinch();
  if (!pinch) return;
  refineTouchGestureConsumed = true;
  refinePinchStart = { distance: Math.max(1, pinch.distance), zoom: refineZoom };
  if (refinePanPointerId !== null) stopRefinePan();
  cancelRefineStrokeForGesture();
}

function handleRefineNavigationPointerDown(event) {
  if (event.pointerType === "touch") {
    refineTouchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    captureRefinePointer(event);
    if (refineTouchPointers.size >= 2) {
      if (!refinePinchStart) beginRefinePinch();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (refineTouchGestureConsumed) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
  }

  if (refinePanMode || (event.pointerType !== "touch" && (event.button === 1 || event.button === 2))) {
    startRefinePan(event);
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

function handleRefineNavigationPointerMove(event) {
  if (event.pointerType === "touch" && refineTouchPointers.has(event.pointerId)) {
    refineTouchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (refinePinchStart) {
      const pinch = currentRefinePinch();
      if (pinch) {
        setRefineZoom(
          refinePinchStart.zoom * (pinch.distance / refinePinchStart.distance),
          pinch.center,
        );
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (refineTouchGestureConsumed) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
  }
  moveRefinePan(event);
}

function handleRefineNavigationPointerEnd(event) {
  const wasTouch = event.pointerType === "touch" && refineTouchPointers.has(event.pointerId);
  const wasConsumed = refineTouchGestureConsumed;
  const wasPanning = refinePanPointerId === event.pointerId;

  if (wasTouch) {
    refineTouchPointers.delete(event.pointerId);
    if (refineTouchPointers.size >= 2) {
      beginRefinePinch();
    } else {
      refinePinchStart = null;
      if (refineTouchPointers.size === 0) refineTouchGestureConsumed = false;
      else if (wasConsumed) refineTouchGestureConsumed = true;
    }
  }
  if (wasPanning) stopRefinePan();

  if (wasConsumed || (wasTouch && refineTouchGestureConsumed) || wasPanning) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

refineCanvas.addEventListener("pointerdown", handleRefineNavigationPointerDown, true);
refineCanvas.addEventListener("pointermove", handleRefineNavigationPointerMove, true);
refineCanvas.addEventListener("pointerup", handleRefineNavigationPointerEnd, true);
refineCanvas.addEventListener("pointercancel", handleRefineNavigationPointerEnd, true);

window.addEventListener("resize", () => updateRefineViewport());

function updateRefineStrokeButtons() {
  const hasPending = refineStrokes.length > 0;
  refineApplyBtn.disabled = !hasPending;
  refineClearBtn.disabled = !hasPending;
  updateEdgeControls();
}

/** Re-derives every refine control's enabled state; call after `setBusy(false)`, which enables all buttons. */
function updateRefineControls() {
  updateRefineStrokeButtons();
  updateRefineUndoRedoButtons();
  updateRetouchControls();
}

function updateRefineUndoRedoButtons() {
  refineUndoBtn.disabled = refineUndoDepth <= 0;
  refineRedoBtn.disabled = refineRedoDepth <= 0;
}

/** Paints the reversible red manual mask above the image, then composites it. */
function drawRetouchOverlay(imageCtx) {
  const canvas = retouchOverlayCanvas;
  if (canvas.width !== refineCanvas.width || canvas.height !== refineCanvas.height) {
    canvas.width = refineCanvas.width;
    canvas.height = refineCanvas.height;
  }
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const all = retouchCurrentStroke ? [...retouchStrokes, retouchCurrentStroke] : retouchStrokes;
  const longSide = Math.max(canvas.width, canvas.height);

  for (const stroke of all) {
    if (!stroke.points.length) continue;
    ctx.save();
    ctx.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const radius = Math.max(1, stroke.radius * longSide);
    const feather = Math.max(1, Math.min(5, radius * 0.12));
    const first = stroke.points[0];
    const drawPass = (lineWidth, opacity) => {
      ctx.globalAlpha = opacity;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      if (stroke.points.length === 1) {
        ctx.arc(first.x * canvas.width, first.y * canvas.height, lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.moveTo(first.x * canvas.width, first.y * canvas.height);
        for (const point of stroke.points.slice(1)) {
          ctx.lineTo(point.x * canvas.width, point.y * canvas.height);
        }
        ctx.stroke();
      }
    };
    ctx.strokeStyle = stroke.erase ? "rgba(0,0,0,1)" : "#ff2d55";
    ctx.fillStyle = stroke.erase ? "rgba(0,0,0,1)" : "#ff2d55";
    // A light outer ring makes the backend's soft mask fringe visible; the
    // stronger inner pass shows the fully selected core.
    drawPass(2 * (radius + feather), stroke.erase ? 0.45 : 0.18);
    drawPass(2 * radius, stroke.erase ? 1 : 0.48);
    ctx.restore();
  }

  if (retouchSamplePoint && retouchFillMode === "clone") {
    const x = retouchSamplePoint.x * canvas.width;
    const y = retouchSamplePoint.y * canvas.height;
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#2ad4ff";
    ctx.fillStyle = "rgba(42,212,255,0.16)";
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 13, y);
    ctx.lineTo(x + 13, y);
    ctx.moveTo(x, y - 13);
    ctx.lineTo(x, y + 13);
    ctx.stroke();
    ctx.restore();
  }

  imageCtx.drawImage(canvas, 0, 0);
}

function retouchSpecFromSelection() {
  return {
    strokes: retouchStrokes.map((stroke) => ({
      points: stroke.points.map((point) => ({ x: point.x, y: point.y })),
      radius: stroke.radius,
      erase: stroke.erase,
    })),
    fillMode: retouchFillMode,
    samplePoint: retouchSamplePoint ? { ...retouchSamplePoint } : null,
  };
}

function retouchBrushRadiusFraction() {
  // Slider units are tenths of a percent of the image diameter; the backend
  // stores radius as a fraction of the image's longer side.
  return retouchBrushUnits / 2000;
}

function updateRetouchBrushLabel() {
  retouchBrushSizeLabel.textContent = `${(retouchBrushUnits / 10).toFixed(1)}%`;
}

function setRetouchStatus(text, isError = false) {
  retouchStatus.textContent = text;
  retouchStatus.style.color = isError ? "var(--danger, #d33)" : "";
}

function updateRetouchControls() {
  const hasMask = retouchStrokes.length > 0;
  const canPreview =
    hasMask &&
    !retouchDrawing &&
    !retouchCurrentStroke &&
    (retouchFillMode !== "clone" || Boolean(retouchSamplePoint)) &&
    !retouchPickingSource &&
    !retouchPreviewing &&
    !busy &&
    !refineLocked &&
    !edgePending();

  retouchUndoStrokeBtn.disabled = !hasMask || busy || refineLocked;
  retouchClearBtn.disabled = (!hasMask && !retouchSamplePoint && !retouchPickingSource) || busy || refineLocked;
  retouchPickSourceBtn.disabled = retouchFillMode !== "clone" || busy || refineLocked;
  retouchPickSourceBtn.textContent = retouchPickingSource ? "Cancel source" : "Pick clone source";
  retouchSourceLabel.textContent = retouchSamplePoint
    ? "Source selected · Alt-click to change"
    : "No source selected";
  retouchPreviewBtn.disabled = !canPreview;
  retouchPreviewBtn.textContent = retouchPreviewShown
    ? "Back to mask"
    : retouchPreviewReady
      ? "Show preview"
      : "Preview fill";
  retouchApplyBtn.disabled =
    !retouchPreviewReady || retouchDrawing || Boolean(retouchCurrentStroke) || retouchPreviewing || busy || refineLocked;
  retouchBrushSizeInput.disabled = busy || refineLocked;
  for (const el of retouchMaskModeRow.querySelectorAll(".bg-shadow-preset")) {
    el.disabled = busy || refineLocked;
    el.classList.toggle("active", el.dataset.maskMode === retouchMaskMode);
  }
  for (const el of retouchFillRow.querySelectorAll(".bg-shadow-preset")) {
    el.disabled = busy || refineLocked;
    el.classList.toggle("active", el.dataset.fill === retouchFillMode);
  }
  retouchFillHint.textContent = retouchFillMode === "transparent"
    ? "Transparent clears only the marked pixels; an overlap with clothing becomes a hole. Best for details against the transparent background."
    : "Alt-click a clean source. Its translated patch fills the mask; mismatched texture or light can show a seam, so inspect the preview. Work on one object at a time.";
  updateEdgeControls();
}

/** Drops a stale preview while keeping the current hand-painted mask. */
function invalidateRetouchPreview({ redraw = true } = {}) {
  retouchPreviewRequestId++;
  retouchPreviewing = false;
  retouchPreviewImage = null;
  retouchPreviewReady = false;
  retouchPreviewShown = false;
  refineLoading.hidden = true;
  if (redraw) redrawRefineCanvasBase();
  updateRetouchControls();
}

function clearRetouchSelection({ statusText = "Paint over the object; red shows the mask." } = {}) {
  retouchStrokes = [];
  retouchCurrentStroke = null;
  retouchSamplePoint = null;
  retouchPickingSource = false;
  invalidateRetouchPreview({ redraw: false });
  redrawRefineCanvasBase();
  setRetouchStatus(statusText);
  updateRetouchControls();
}

function showRetouchMask() {
  retouchPreviewShown = false;
  redrawRefineCanvasBase();
  setRetouchStatus(
    retouchPreviewReady
      ? "Mask shown. Adjust it if needed, then preview again before removing."
      : "Paint over the object; red shows the mask."
  );
  updateRetouchControls();
}

function scheduleRetouchPreview() {
  if (retouchStrokes.length === 0) return;
  if (retouchFillMode === "clone" && !retouchSamplePoint) {
    setRetouchStatus("Alt-click a clean source area, or use Pick clone source.", true);
    updateRetouchControls();
    return;
  }
  void runRetouchPreview();
}

async function runRetouchPreview() {
  if (retouchStrokes.length === 0 || busy || refineLocked || retouchPreviewing || edgePending()) return;
  if (retouchFillMode === "clone" && !retouchSamplePoint) {
    setRetouchStatus("Choose a clean clone source first.", true);
    updateRetouchControls();
    return;
  }
  const requestId = ++retouchPreviewRequestId;
  retouchPreviewing = true;
  refineLoading.hidden = false;
  updateRetouchControls();
  try {
    const dataUrl = await invoke("preview_retouch", { spec: retouchSpecFromSelection() });
    if (requestId !== retouchPreviewRequestId) return;
    const img = await loadImage(dataUrl);
    if (requestId !== retouchPreviewRequestId) return;
    retouchPreviewImage = img;
    retouchPreviewReady = true;
    retouchPreviewShown = true;
    redrawRefineCanvasBase();
    setRetouchStatus("Preview ready. Check the clothing edge and the fill before you remove it.");
  } catch (err) {
    if (requestId !== retouchPreviewRequestId) return;
    retouchPreviewImage = null;
    retouchPreviewReady = false;
    retouchPreviewShown = false;
    redrawRefineCanvasBase();
    setRetouchStatus(`Preview failed: ${err}`, true);
  } finally {
    if (requestId === retouchPreviewRequestId) {
      retouchPreviewing = false;
      refineLoading.hidden = true;
      updateRetouchControls();
    }
  }
}

function updateRefineToolButtons() {
  for (const button of refineToolRow.querySelectorAll("[data-tool]")) {
    const selected = button.dataset.tool === refineTool;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  }
}

function setRefineTool(tool) {
  if (refineLocked || (tool !== "brush" && tool !== "retouch")) return;
  refineTool = tool;
  updateRefineToolButtons();
  refineBrushPanel.hidden = tool !== "brush";
  refineRetouchPanel.hidden = tool !== "retouch";
  refineRetouchHint.hidden = tool !== "retouch";

  if (tool !== "brush" && refineStrokes.length > 0) {
    // Do not silently reinterpret pending brush strokes after a tool switch.
    void applyPendingStrokes();
  }
  if (tool === "retouch") {
    redrawRefineCanvasBase();
  } else {
    clearRetouchSelection({ statusText: "Manual mask cleared when switching tools." });
  }
  updateRetouchControls();
}

refineToolRow.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-tool]");
  if (!btn || btn.disabled) return;
  setRefineTool(btn.dataset.tool);
});


retouchBrushSizeInput.addEventListener("input", () => {
  retouchBrushUnits = Number(retouchBrushSizeInput.value);
  updateRetouchBrushLabel();
});

retouchMaskModeRow.addEventListener("click", (event) => {
  const btn = event.target.closest(".bg-shadow-preset");
  if (!btn || btn.disabled) return;
  retouchMaskMode = btn.dataset.maskMode;
  for (const el of retouchMaskModeRow.querySelectorAll(".bg-shadow-preset")) {
    el.classList.toggle("active", el === btn);
  }
  if (retouchPreviewShown) showRetouchMask();
  setRetouchStatus(
    retouchMaskMode === "paint"
      ? "Paint over the unwanted part; keep the red mask off the clothes."
      : "Erase the red mask where it overlaps clothing or another area to keep."
  );
});

retouchFillRow.addEventListener("click", (event) => {
  const btn = event.target.closest(".bg-shadow-preset");
  if (!btn || btn.disabled || btn.dataset.fill === retouchFillMode) return;
  retouchFillMode = btn.dataset.fill;
  retouchPickingSource = false;
  invalidateRetouchPreview();
  setRetouchStatus(
    retouchFillMode === "transparent"
      ? "The selected pixels will become transparent. Preview and inspect the red mask first."
      : retouchSamplePoint
        ? "Source selected. The sample maps to the center of this mask."
        : "Alt-click a clean source area, or use Pick clone source."
  );
});

retouchPickSourceBtn.addEventListener("click", () => {
  if (retouchFillMode !== "clone" || busy || refineLocked) return;
  retouchPickingSource = !retouchPickingSource;
  if (retouchPickingSource) {
    invalidateRetouchPreview();
    setRetouchStatus("Click a clean area of the image to sample. Alt-click also works.");
  } else {
    setRetouchStatus(retouchSamplePoint ? "Clone source kept." : "Source selection cancelled.");
  }
  updateRetouchControls();
});

retouchUndoStrokeBtn.addEventListener("click", () => {
  if (!retouchStrokes.length || busy || refineLocked) return;
  retouchStrokes.pop();
  invalidateRetouchPreview();
  setRetouchStatus(retouchStrokes.length ? "Last mask stroke undone." : "Mask is empty; paint the object again.");
});

retouchClearBtn.addEventListener("click", () => {
  if (busy || refineLocked) return;
  clearRetouchSelection({ statusText: "Mask cleared. Paint over the unwanted part." });
});

retouchPreviewBtn.addEventListener("click", () => {
  if (retouchPreviewShown && retouchPreviewReady) {
    showRetouchMask();
    return;
  }
  if (retouchPreviewReady && retouchPreviewImage) {
    retouchPreviewShown = true;
    redrawRefineCanvasBase();
    setRetouchStatus("Preview shown. Check the clothing edge and fill before removing it.");
    updateRetouchControls();
    return;
  }
  void runRetouchPreview();
});

retouchApplyBtn.addEventListener("click", async () => {
  if (!retouchPreviewReady || busy || refineLocked) return;
  const spec = retouchSpecFromSelection();
  retouchPreviewRequestId++;
  retouchPreviewing = false;
  setBusy(true);
  refineLocked = true;
  refineLoading.hidden = false;
  updateRetouchControls();
  try {
    const dataUrl = await invoke("apply_retouch", { spec });
    refineUndoDepth = Math.min(refineUndoDepth + 1, 15);
    refineRedoDepth = 0;
    refineBaseImg = await loadImage(dataUrl);
    if (typeof previewAfter !== "undefined" && previewAfter) previewAfter.src = dataUrl;
    clearRetouchSelection({ statusText: "Object removed. Undo is available if you want to compare." });
    redrawRefineCanvasBase();
    setStatus("Object removed.");
    showToast("Object removed", { duration: 2200 });
  } catch (err) {
    setStatus(`Failed: ${err}`);
    setRetouchStatus(`Could not remove: ${err}`, true);
  } finally {
    refineLoading.hidden = true;
    refineLocked = false;
    setBusy(false);
    updateRefineControls();
  }
});

function retouchPointFromEvent(event) {
  const p = canvasPointFromEvent(event);
  return {
    x: Math.max(0, Math.min(1, p.x / refineCanvas.width)),
    y: Math.max(0, Math.min(1, p.y / refineCanvas.height)),
  };
}

refineCanvas.addEventListener("pointerdown", (event) => {
  if (refineTool !== "retouch" || refineLocked || edgePending()) return;
  if (retouchFillMode === "clone" && (retouchPickingSource || event.altKey)) {
    retouchSamplePoint = retouchPointFromEvent(event);
    retouchPickingSource = false;
    invalidateRetouchPreview();
    setRetouchStatus("Source selected. It will map to the center of the painted mask.");
    event.preventDefault();
    return;
  }
  if (retouchPreviewShown) invalidateRetouchPreview();
  retouchDrawing = true;
  refineCanvas.setPointerCapture(event.pointerId);
  const p = retouchPointFromEvent(event);
  retouchCurrentStroke = {
    points: [p],
    radius: retouchBrushRadiusFraction(),
    erase: retouchMaskMode === "erase",
  };
  redrawRefineCanvasBase();
  updateRetouchControls();
  event.preventDefault();
});

refineCanvas.addEventListener("pointermove", (event) => {
  if (!retouchDrawing || !retouchCurrentStroke) return;
  const p = retouchPointFromEvent(event);
  const last = retouchCurrentStroke.points[retouchCurrentStroke.points.length - 1];
  if (Math.hypot(p.x - last.x, p.y - last.y) < 0.0015) return;
  retouchCurrentStroke.points.push(p);
  redrawRefineCanvasBase();
});

function endRetouchStroke() {
  if (!retouchDrawing) return;
  retouchDrawing = false;
  if (retouchCurrentStroke && retouchCurrentStroke.points.length > 0) {
    retouchStrokes.push(retouchCurrentStroke);
    retouchCurrentStroke = null;
    invalidateRetouchPreview();
    setRetouchStatus(
      retouchFillMode === "clone" && !retouchSamplePoint
        ? "Mask updated. Alt-click a clean source before previewing."
        : "Mask updated. Preview the fill and inspect the edges."
    );
  }
}

refineCanvas.addEventListener("pointerup", endRetouchStroke);
refineCanvas.addEventListener("pointercancel", endRetouchStroke);
document.addEventListener("pointerup", endRetouchStroke);
document.addEventListener("pointercancel", endRetouchStroke);

updateRetouchBrushLabel();

refineCanvas.addEventListener("pointerdown", (event) => {
  // An un-applied edge adjustment owns the canvas until it's applied or reset.
  if (refineLocked || edgePending() || refineTool !== "brush") return;
  refinePointerDown = true;
  refineCanvas.setPointerCapture(event.pointerId);
  const p = canvasPointFromEvent(event);
  refineCurrentStroke = {
    points: [{ x: p.x / refineCanvas.width, y: p.y / refineCanvas.height }],
    radius: refineBrushPercent / 100,
  };
  paintLocalDab(p.x, p.y, refineBrushRadiusPx());
  refineLastPoint = p;
});

refineCanvas.addEventListener("pointermove", (event) => {
  if (!refinePointerDown || !refineCurrentStroke) return;
  const p = canvasPointFromEvent(event);
  paintSegmentLocally(refineLastPoint.x, refineLastPoint.y, p.x, p.y, refineBrushRadiusPx());
  refineCurrentStroke.points.push({ x: p.x / refineCanvas.width, y: p.y / refineCanvas.height });
  refineLastPoint = p;
});

function endRefineStroke() {
  if (!refinePointerDown) return;
  refinePointerDown = false;
  if (refineCurrentStroke) {
    refineStrokes.push(refineCurrentStroke);
    refineCurrentStroke = null;
    updateRefineStrokeButtons();
    scheduleRefinePreviewUpdate();
  }
}

refineCanvas.addEventListener("pointerup", endRefineStroke);
refineCanvas.addEventListener("pointercancel", endRefineStroke);

function scheduleRefinePreviewUpdate() {
  refineLoading.hidden = false;
  clearTimeout(refinePreviewDebounceTimer);
  refinePreviewDebounceTimer = setTimeout(updateRefinePreview, 150);
}

async function updateRefinePreview() {
  const requestId = ++refinePreviewRequestId;
  try {
    const dataUrl = await invoke("preview_refine", {
      strokes: refineStrokes,
      mode: refineMode,
      restoreTo: refineRestoreTo,
    });
    if (requestId !== refinePreviewRequestId) return; // superseded by a newer request
    refineBaseImg = await loadImage(dataUrl);
    redrawRefineCanvasBase();
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    if (requestId === refinePreviewRequestId) refineLoading.hidden = true;
  }
}

refineModeRow.addEventListener("click", async (event) => {
  const btn = event.target.closest(".bg-shadow-preset");
  if (!btn || btn.disabled || btn.dataset.mode === refineMode) return;
  // Pending strokes were painted in the current mode and are applied with
  // it, so commit them before switching - otherwise they'd be re-interpreted
  // in the new mode.
  if (!(await applyPendingStrokes())) return;
  refineMode = btn.dataset.mode;
  for (const el of refineModeRow.querySelectorAll(".bg-shadow-preset")) {
    el.classList.toggle("active", el === btn);
  }
  refineModeHint.textContent =
    refineMode === "erase"
      ? "Paint over parts of the subject you want to remove."
      : "Paint over parts of the subject you want to bring back.";
  refineRestoreToGroup.hidden = refineMode !== "restore";
});

refineRestoreRow.addEventListener("click", async (event) => {
  const btn = event.target.closest(".refine-restore-btn");
  if (!btn || btn.disabled || btn.dataset.restoreTo === refineRestoreTo) return;
  if (!(await applyPendingStrokes())) return;
  refineRestoreTo = btn.dataset.restoreTo;
  for (const el of refineRestoreRow.querySelectorAll(".refine-restore-btn")) {
    el.classList.toggle("active", el === btn);
  }
  refineSourceImg = refineRestoreTo === "original" ? refineOriginalImg : refineStartImg;
});

refineBrushSizeInput.addEventListener("input", () => {
  refineBrushPercent = Number(refineBrushSizeInput.value);
  refineBrushSizeLabel.textContent = `${refineBrushPercent}%`;
});

// ---- Edge adjustments (shift / smooth / feather) ----

const EDGE_HINT_DEFAULT = edgeHint.textContent.replace(/\s+/g, " ").trim();

/** Slider units are 0.1% of the image's longer side; the backend takes percentages. */
function currentEdgeSpec() {
  return { shiftPct: edgeShift / 10, smoothPct: edgeSmooth / 10, featherPct: edgeFeather / 10 };
}

function edgePending() {
  return edgeShift !== 0 || edgeSmooth !== 0 || edgeFeather !== 0;
}

function formatEdgeAmount(units, signed) {
  const sign = signed && units > 0 ? "+" : "";
  return `${sign}${(units / 10).toFixed(1)}%`;
}

function renderEdgeLabels() {
  edgeShiftLabel.textContent = formatEdgeAmount(edgeShift, true);
  edgeSmoothLabel.textContent = formatEdgeAmount(edgeSmooth, false);
  edgeFeatherLabel.textContent = formatEdgeAmount(edgeFeather, false);
}

/**
 * Edge sliders are unavailable while brush strokes are pending (both would
 * be competing previews of the same canvas) or a request is in flight, and
 * painting is in turn blocked while an edge adjustment is pending.
 */
function updateEdgeControls() {
  const hasStrokes = refineStrokes.length > 0 || retouchStrokes.length > 0;
  const disabled = hasStrokes || refineLocked;
  for (const el of [edgeShiftInput, edgeSmoothInput, edgeFeatherInput]) el.disabled = disabled;
  const pending = edgePending();
  edgeApplyBtn.disabled = disabled || !pending;
  edgeResetBtn.disabled = disabled || !pending;
  if (hasStrokes) {
    edgeHint.textContent = "Finish or clear the current brush/mask edit before adjusting the edge.";
  } else if (pending) {
    edgeHint.textContent = "Apply or reset this adjustment before painting again.";
  } else {
    edgeHint.textContent = EDGE_HINT_DEFAULT;
  }
}

/** Zeroes the sliders and drops any in-flight preview, without touching the canvas. */
function resetEdgeValues() {
  clearTimeout(edgePreviewDebounceTimer);
  edgePreviewRequestId++; // invalidate any in-flight preview response
  edgeShift = 0;
  edgeSmooth = 0;
  edgeFeather = 0;
  edgeShiftInput.value = "0";
  edgeSmoothInput.value = "0";
  edgeFeatherInput.value = "0";
  renderEdgeLabels();
}

function scheduleEdgePreviewUpdate() {
  clearTimeout(edgePreviewDebounceTimer);
  if (!edgePending()) {
    edgePreviewRequestId++;
    refineLoading.hidden = true;
    redrawRefineCanvasBase();
    return;
  }
  refineLoading.hidden = false;
  edgePreviewDebounceTimer = setTimeout(updateEdgePreview, 120);
}

async function updateEdgePreview() {
  const requestId = ++edgePreviewRequestId;
  try {
    const dataUrl = await invoke("preview_edges", { edges: currentEdgeSpec() });
    if (requestId !== edgePreviewRequestId) return; // superseded by a newer request
    const img = await loadImage(dataUrl);
    if (requestId !== edgePreviewRequestId) return;
    redrawRefineCanvasBase(img);
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    if (requestId === edgePreviewRequestId) refineLoading.hidden = true;
  }
}

function onEdgeSliderInput() {
  edgeShift = Number(edgeShiftInput.value);
  edgeSmooth = Number(edgeSmoothInput.value);
  edgeFeather = Number(edgeFeatherInput.value);
  renderEdgeLabels();
  updateEdgeControls();
  scheduleEdgePreviewUpdate();
}

edgeShiftInput.addEventListener("input", onEdgeSliderInput);
edgeSmoothInput.addEventListener("input", onEdgeSliderInput);
edgeFeatherInput.addEventListener("input", onEdgeSliderInput);

edgeResetBtn.addEventListener("click", () => {
  resetEdgeValues();
  refineLoading.hidden = true;
  redrawRefineCanvasBase();
  updateEdgeControls();
});

edgeApplyBtn.addEventListener("click", async () => {
  if (!edgePending() || busy) return;
  clearTimeout(edgePreviewDebounceTimer);
  edgePreviewRequestId++; // invalidate any in-flight preview response
  setBusy(true);
  refineLocked = true;
  updateEdgeControls();
  refineLoading.hidden = false;
  try {
    const dataUrl = await invoke("apply_edges", { edges: currentEdgeSpec() });
    refineUndoDepth = Math.min(refineUndoDepth + 1, 15);
    refineRedoDepth = 0;
    refineBaseImg = await loadImage(dataUrl);
    resetEdgeValues();
    redrawRefineCanvasBase();
    previewAfter.src = dataUrl;
    setStatus("Applied edge adjustment.");
    showToast("Edge adjustment applied", { duration: 2200 });
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    refineLoading.hidden = true;
    refineLocked = false;
    setBusy(false);
    updateRefineControls();
  }
});

refineClearBtn.addEventListener("click", () => {
  clearTimeout(refinePreviewDebounceTimer);
  refinePreviewRequestId++; // invalidate any in-flight preview response
  // The invalidated request's `finally` only hides the spinner for the
  // *current* request id, and a Clear inside the debounce window never
  // starts one at all - so hide it here, or the overlay keeps covering the
  // canvas and the editor looks stuck.
  refineLoading.hidden = true;
  refineStrokes = [];
  refineCurrentStroke = null;
  updateRefineStrokeButtons();
  redrawRefineCanvasBase();
});

/**
 * Commits the pending brush strokes to the working image. Resolves `true`
 * when there was nothing to apply or the apply succeeded, `false` if it
 * failed or the app was busy - callers that need the strokes committed
 * before doing something else (switching mode) must check this.
 */
async function applyPendingStrokes() {
  if (refineStrokes.length === 0) return true;
  if (busy) return false;
  clearTimeout(refinePreviewDebounceTimer);
  refinePreviewRequestId++; // invalidate any in-flight preview response
  setBusy(true);
  refineLocked = true;
  refineLoading.hidden = false;
  let ok = false;
  try {
    const dataUrl = await invoke("apply_refine", {
      strokes: refineStrokes,
      mode: refineMode,
      restoreTo: refineRestoreTo,
    });
    refineStrokes = [];
    refineUndoDepth = Math.min(refineUndoDepth + 1, 15);
    refineRedoDepth = 0;
    refineBaseImg = await loadImage(dataUrl);
    redrawRefineCanvasBase();
    previewAfter.src = dataUrl;
    updateRefineStrokeButtons();
    updateRefineUndoRedoButtons();
    setStatus("Applied.");
    showToast("Brush edits applied", { duration: 2200 });
    ok = true;
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    refineLoading.hidden = true;
    refineLocked = false;
    setBusy(false);
    // `setBusy(false)` enables every button; put the refine panel's own
    // enabled/disabled state back.
    updateRefineControls();
  }
  return ok;
}

refineApplyBtn.addEventListener("click", () => {
  applyPendingStrokes();
});

refineUndoBtn.addEventListener("click", async () => {
  if (refineUndoDepth <= 0 || busy) return;
  setBusy(true);
  refineLocked = true;
  refineLoading.hidden = false;
  try {
    const dataUrl = await invoke("undo_refine");
    refineUndoDepth -= 1;
    refineRedoDepth = Math.min(refineRedoDepth + 1, 15);
    resetEdgeValues();
    refineBaseImg = await loadImage(dataUrl);
    redrawRefineCanvasBase();
    previewAfter.src = dataUrl;
    updateRefineUndoRedoButtons();
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    refineLoading.hidden = true;
    refineLocked = false;
    setBusy(false);
    // `setBusy(false)` enables every button; put the refine panel's own
    // enabled/disabled state back.
    updateRefineControls();
  }
});

refineRedoBtn.addEventListener("click", async () => {
  if (refineRedoDepth <= 0 || busy) return;
  setBusy(true);
  refineLocked = true;
  refineLoading.hidden = false;
  try {
    const dataUrl = await invoke("redo_refine");
    refineRedoDepth -= 1;
    refineUndoDepth = Math.min(refineUndoDepth + 1, 15);
    resetEdgeValues();
    refineBaseImg = await loadImage(dataUrl);
    redrawRefineCanvasBase();
    previewAfter.src = dataUrl;
    updateRefineUndoRedoButtons();
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    refineLoading.hidden = true;
    refineLocked = false;
    setBusy(false);
    // `setBusy(false)` enables every button; put the refine panel's own
    // enabled/disabled state back.
    updateRefineControls();
  }
});

refineDoneBtn.addEventListener("click", () => {
  refineOverlay.hidden = true;
});

refineDownloadBtn.addEventListener("click", async () => {
  if (busy) return;
  setBusy(true);
  try {
    setStatus("Saving…");
    const outputPath = await invoke("export_refine", { outputDir, exportFormat });
    setStatus(`Saved to ${outputPath}`);
    toastSaved("Cutout saved", outputPath);
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    setBusy(false);
    updateRefineControls();
  }
});

singleRefineBtn.addEventListener("click", async () => {
  refineMode = "erase";
  refineRestoreTo = "original";
  refineTool = "brush";
  refineZoom = REFINE_ZOOM_MIN;
  refinePanMode = false;
  refineTouchPointers.clear();
  refinePinchStart = null;
  refineTouchGestureConsumed = false;
  stopRefinePan();
  updateRefineZoomControls();
  refineBrushPercent = 10;
  refineStrokes = [];
  refineCurrentStroke = null;
  refineUndoDepth = 0;
  refineRedoDepth = 0;
  retouchStrokes = [];
  retouchCurrentStroke = null;
  retouchMaskMode = "paint";
  retouchBrushUnits = 10;
  retouchFillMode = "transparent";
  retouchSamplePoint = null;
  retouchPickingSource = false;
  retouchPreviewImage = null;
  retouchPreviewRequestId++;
  retouchPreviewReady = false;
  retouchPreviewShown = false;
  retouchPreviewing = false;
  retouchDrawing = false;
  resetEdgeValues();

  updateRefineToolButtons();
  refineBrushPanel.hidden = false;
  refineRetouchPanel.hidden = true;
  refineRetouchHint.hidden = true;
  refineBrushSizeInput.value = "10";
  refineBrushSizeLabel.textContent = "10%";
  retouchBrushSizeInput.value = "10";
  updateRetouchBrushLabel();
  for (const el of retouchMaskModeRow.querySelectorAll(".bg-shadow-preset")) {
    el.classList.toggle("active", el.dataset.maskMode === "paint");
  }
  for (const el of retouchFillRow.querySelectorAll(".bg-shadow-preset")) {
    el.classList.toggle("active", el.dataset.fill === "transparent");
  }
  setRetouchStatus("Paint over the object; red shows the mask.");
  refineModeHint.textContent = "Paint over parts of the subject you want to remove.";
  refineRestoreToGroup.hidden = true;
  for (const el of refineModeRow.querySelectorAll(".bg-shadow-preset")) {
    el.classList.toggle("active", el.dataset.mode === "erase");
    el.disabled = false;
  }
  for (const el of refineRestoreRow.querySelectorAll(".refine-restore-btn")) {
    el.classList.toggle("active", el.dataset.restoreTo === "original");
    el.disabled = false;
  }
  updateRefineStrokeButtons();
  updateRefineUndoRedoButtons();

  refineRestoreOriginalThumb.src = sessionOriginalDataUrl;
  refineRestoreStartThumb.src = sessionStartDataUrl;

  refineLoading.hidden = false;
  refineOverlay.hidden = false;
  try {
    const [baseImg, originalImg, startImg] = await Promise.all([
      loadImage(previewAfter.src),
      loadImage(sessionOriginalDataUrl),
      loadImage(sessionStartDataUrl),
    ]);
    refineBaseImg = baseImg;
    refineOriginalImg = originalImg;
    refineStartImg = startImg;
    refineSourceImg = refineOriginalImg;

    refineCanvas.width = baseImg.naturalWidth;
    refineCanvas.height = baseImg.naturalHeight;
    fitRefineCanvas();
    retouchFillMode = imageHasMeaningfulTransparency(baseImg) ? "transparent" : "clone";
    for (const el of retouchFillRow.querySelectorAll(".bg-shadow-preset")) {
      el.classList.toggle("active", el.dataset.fill === retouchFillMode);
    }
    redrawRefineCanvasBase();
    updateRetouchControls();
  } catch (err) {
    setStatus(`Failed: ${err}`);
    refineOverlay.hidden = true;
  } finally {
    refineLoading.hidden = true;
  }
});

// ---------------------------------------------------------------------
// Batch mode
// ---------------------------------------------------------------------

/**
 * Batch mode picks the photos first and runs them later: `Start batch` uses the
 * paths chosen here, so the settings on the right can be tweaked in between.
 */
let pendingBatchPaths = null;

function rememberBatchPaths(paths) {
  pendingBatchPaths = paths && paths.length > 0 ? paths : null;
  updateBatchStartState();
}

function updateBatchStartState() {
  if (!batchStartBtn) return;
  batchStartBtn.disabled = pendingBatchPaths === null || busy;
  const label = t("Start batch");
  batchStartBtn.textContent = pendingBatchPaths
    ? `${label} (${pendingBatchPaths.length})`
    : label;
}

batchPickFilesBtn.addEventListener("click", async () => {
  const picked = await open({ multiple: true, directory: false, filters: IMAGE_FILTERS });
  if (picked && picked.length > 0) {
    rememberBatchPaths(picked);
  }
});

batchPickFolderBtn.addEventListener("click", async () => {
  const picked = await open({ multiple: false, directory: true });
  if (picked) {
    rememberBatchPaths([picked]);
  }
});

batchStartBtn.addEventListener("click", async () => {
  if (!pendingBatchPaths || busy) return;
  const paths = pendingBatchPaths;
  pendingBatchPaths = null;
  updateBatchStartState();
  await processBatch(paths);
});

/** Returns to the "choose the batch" step while keeping the preview loaded. */
batchPreviewBackBtn.addEventListener("click", () => {
  setBatchPreviewVisible(false);
  if (batchDropzone.classList.contains("drag-over")) {
    batchDropzone.classList.remove("drag-over");
  }
});

batchResetBtn.addEventListener("click", () => {
  batch = null;
  pendingBatchPaths = null;
  updateBatchStartState();
  batchResult.hidden = true;
  setBatchSetupVisible(true);
  setBatchPreviewVisible(batchPreviewLoaded);
  batchFileList.innerHTML = "";
});

batchRevealBtn.addEventListener("click", () => {
  // On Android this falls back to opening the last exported photo in the
  // gallery app instead of its (inaccessible) folder.
  revealSavedFile(lastBatchOutputDir);
});

// ---- Batch options (background, shadow, file name) ----

/**
 * The drop zone (left) and the settings column (right) are shown together and
 * hidden once a run starts. The settings column stays usable on its own so the
 * sample photo can be inspected while the options are tweaked.
 */
function setBatchSetupVisible(visible) {
  batchSetupEl.hidden = !visible;
  batchOptionsEl.hidden = !visible;
}

/** Once a sample photo is picked, its preview replaces the drop zone. */
function setBatchPreviewVisible(visible) {
  batchPreviewStage.hidden = !visible;
  batchDropzone.hidden = visible;
}

/** The default file name changes from `-nobg` to `-bg` once a background or shadow is applied. */
function updateBatchNamePlaceholder() {
  const compositing =
    batchBackgroundHex !== null ||
    batchGradient !== null ||
    batchShadowEnable.checked ||
    batchFrameSpecOrNull() !== null ||
    Number(batchBrightnessInput.value) !== 0;
  batchNameTemplateInput.placeholder = compositing ? "{name}-bg" : "{name}-nobg";
}

function buildBatchSwatches() {
  batchSwatchesEl.innerHTML = "";
  const select = (hex, el, gradient = null) => {
    batchBackgroundHex = gradient ? null : hex;
    batchGradient = gradient ? { from: gradient.from, to: gradient.to, angleDeg: gradient.angleDeg } : null;
    for (const swatch of batchSwatchesEl.querySelectorAll(".swatch")) swatch.classList.remove("selected");
    el.classList.add("selected");
    updateBatchNamePlaceholder();
  };

  const transparentBtn = document.createElement("button");
  transparentBtn.type = "button";
  transparentBtn.className = "swatch transparent-swatch selected";
  transparentBtn.title = t("Transparent");
  transparentBtn.addEventListener("click", () => select(null, transparentBtn));
  batchSwatchesEl.appendChild(transparentBtn);

  for (const hex of [...BASIC_COLORS, ...PASTEL_COLORS]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.style.background = hex;
    btn.title = hex;
    btn.addEventListener("click", () => select(hex, btn));
    batchSwatchesEl.appendChild(btn);
  }

  const customInput = document.createElement("input");
  customInput.type = "color";
  customInput.className = "swatch custom-swatch";
  customInput.title = "Custom color";
  customInput.value = "#8855ee";
  customInput.addEventListener("input", () => select(customInput.value, customInput));
  batchSwatchesEl.appendChild(customInput);

  for (const { hex, title } of ID_PHOTO_COLORS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.style.background = hex;
    btn.title = t(title);
    btn.addEventListener("click", () => select(hex, btn));
    batchSwatchesEl.appendChild(btn);
  }

  for (const gradient of GRADIENT_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch gradient-swatch";
    btn.style.background = cssGradient(gradient);
    btn.title = t(gradient.title);
    btn.addEventListener("click", () => select(null, btn, gradient));
    batchSwatchesEl.appendChild(btn);
  }
}

function batchFrameSpecOrNull() {
  const preset = findSizePreset(batchSizeSelect.value);
  return frameSpecFor(
    preset,
    preset.crop,
    preset.key === "original" ? 0 : Number(batchPaddingInput.value),
    batchCustomWidthInput.value,
    batchCustomHeightInput.value,
    batchInsets,
  );
}

batchSizeSelect.addEventListener("change", () => {
  const preset = findSizePreset(batchSizeSelect.value);
  batchCustomSizeRow.hidden = !preset.custom;
  batchPaddingRow.hidden = preset.key === "original";
  batchPaddingInput.value = String(preset.padding);
  batchPaddingLabel.textContent = `${preset.padding}%`;
  updateBatchNamePlaceholder();
});

batchBrightnessInput.addEventListener("input", () => {
  const val = Number(batchBrightnessInput.value);
  batchBrightnessLabel.textContent = `${val > 0 ? "+" : ""}${val}%`;
  updateBatchNamePlaceholder();
});

batchPaddingInput.addEventListener("input", () => {
  batchPaddingLabel.textContent = `${batchPaddingInput.value}%`;
});

batchShadowEnable.addEventListener("change", () => {
  batchShadowControls.hidden = !batchShadowEnable.checked;
  updateBatchNamePlaceholder();
});

batchShadowPresetsEl.addEventListener("click", (event) => {
  const btn = event.target.closest(".bg-shadow-preset");
  if (!btn) return;
  batchShadowPreset = btn.dataset.preset;
  for (const el of batchShadowPresetsEl.querySelectorAll(".bg-shadow-preset")) {
    el.classList.toggle("active", el === btn);
  }
  batchShadow3dControls.hidden = batchShadowPreset !== "floor3d";
});

batchShadowOpacityInput.addEventListener("input", () => {
  batchShadowOpacityLabel.textContent = `${batchShadowOpacityInput.value}%`;
});

batchShadowOffsetXInput.addEventListener("input", () => {
  batchShadowOffsetXLabel.textContent = `${batchShadowOffsetXInput.value}%`;
});

batchShadowOffsetYInput.addEventListener("input", () => {
  batchShadowOffsetYLabel.textContent = `${batchShadowOffsetYInput.value}%`;
});

batchShadowBlurInput.addEventListener("input", () => {
  batchShadowBlurLabel.textContent = `${batchShadowBlurInput.value}%`;
});

batchShadowSkew3dInput.addEventListener("input", () => {
  batchShadowSkew3dLabel.textContent = `${batchShadowSkew3dInput.value}%`;
});

batchShadowPersp3dInput.addEventListener("input", () => {
  batchShadowPersp3dLabel.textContent = `${batchShadowPersp3dInput.value}%`;
});

batchShadowTilt3dInput.addEventListener("input", () => {
  batchShadowTilt3dLabel.textContent = `${batchShadowTilt3dInput.value}%`;
});

batchShadowContact3dInput.addEventListener("input", () => {
  batchShadowContact3dLabel.textContent = `${batchShadowContact3dInput.value}%`;
});

function readBatchOptions() {
  const is3d = batchShadowPreset === "floor3d";
  const brightness = Number(batchBrightnessInput.value);
  return {
    backgroundHex: batchBackgroundHex,
    gradient: batchGradient,
    frame: batchFrameSpecOrNull(),
    brightness: brightness !== 0 ? brightness : null,
    shadow: batchShadowEnable.checked
      ? {
          preset: batchShadowPreset,
          opacity: Number(batchShadowOpacityInput.value),
          angleDeg: null,
          distancePct: null,
          offsetXPct: Number(batchShadowOffsetXInput.value),
          offsetYPct: Number(batchShadowOffsetYInput.value),
          blurPct: Number(batchShadowBlurInput.value),
          skew3d: is3d ? Number(batchShadowSkew3dInput.value) : null,
          perspective3d: is3d ? Number(batchShadowPersp3dInput.value) : null,
          tilt3d: is3d ? Number(batchShadowTilt3dInput.value) : null,
          contact3d: is3d ? Number(batchShadowContact3dInput.value) : null,
        }
      : null,
    overlays: batchOverlays.length > 0
      ? batchOverlays.map((ov) => ({
          dataUrl: ov.dataUrl,
          xPct: ov.xPct,
          yPct: ov.yPct,
          scalePct: ov.scalePct,
        }))
      : null,
    watermark: watermarkSpecOrNull(batchWatermark),
    nameTemplate: batchNameTemplateInput.value.trim() || null,
  };
}

// ---- Batch run ----

function renderBatchRow(fileName) {
  const li = document.createElement("li");
  li.className = "file-card";
  li.dataset.file = fileName;
  li.title = fileName;
  const thumbEl = document.createElement("div");
  thumbEl.className = "file-thumb";
  thumbEl.innerHTML = '<span class="file-thumb-spinner"></span>';
  const nameEl = document.createElement("span");
  nameEl.className = "file-name";
  nameEl.textContent = fileName;
  const statusEl = document.createElement("span");
  statusEl.className = "file-status pending";
  statusEl.textContent = "Waiting…";
  li.append(thumbEl, nameEl, statusEl);
  batchFileList.appendChild(li);
  return { thumbEl, statusEl };
}

/**
 * Shows the original image in `thumbEl` right away (with a spinner overlaid
 * on top, since it's still just the "before" picture), so the row isn't
 * blank while the real background-removal pass — which is much slower — is
 * still running. Swapped out for the real result once that pass finishes.
 */
async function showBeforeThumb(thumbEl, path) {
  try {
    const dataUrl = await invoke("preview_image", { path });
    if (thumbEl.dataset.settled) return; // already got the real result while this was loading
    thumbEl.innerHTML = '<div class="file-thumb-overlay"><span class="file-thumb-spinner"></span></div>';
    const img = document.createElement("img");
    img.src = dataUrl;
    img.alt = "";
    thumbEl.prepend(img);
  } catch {
    // Non-critical: the row just keeps showing a spinner until the real result arrives.
  }
}

/** Entry states: "pending" (waiting/running), "done", "error", "cancelled" (never ran). */
function batchCounts() {
  const counts = { pending: 0, done: 0, error: 0, cancelled: 0, total: 0 };
  for (const entry of batch?.entries ?? []) {
    counts[entry.status] += 1;
    counts.total += 1;
  }
  return counts;
}

function refreshBatchProgress() {
  const { done, error, total } = batchCounts();
  const finished = done + error;
  batchProgressFill.style.width = `${total > 0 ? (finished / total) * 100 : 0}%`;
  batchProgressLabel.textContent = `${finished} / ${total}`;
}

/** Updates the summary line and the Retry / ZIP buttons from the entries' states. */
function updateBatchButtons() {
  const counts = batchCounts();
  const retryable = counts.error + counts.cancelled;

  const parts = [];
  if (counts.done > 0) parts.push(`${counts.done} done`);
  if (counts.error > 0) parts.push(`${counts.error} failed`);
  if (counts.cancelled > 0) parts.push(`${counts.cancelled} not processed`);
  batchSummaryEl.textContent = parts.join(" · ");

  batchRetryBtn.hidden = busy || retryable === 0;
  batchRetryBtn.textContent =
    counts.cancelled === 0 ? `Retry failed (${retryable})` : `Process remaining (${retryable})`;
  // Android has no save-file dialog (see IS_ANDROID); outputs are already
  // published to the Gallery there.
  batchZipBtn.hidden = IS_ANDROID || busy || counts.done === 0;
}

function showEntryDone(entry, outputPath, afterDataUrl) {
  const { thumbEl, statusEl } = entry.row;
  entry.status = "done";
  entry.outputPath = outputPath;
  entry.message = null;
  lastBatchOutputDir = parentDir(outputPath);
  thumbEl.dataset.settled = "1";
  statusEl.textContent = "Done";
  statusEl.className = "file-status done";
  statusEl.title = "";
  thumbEl.innerHTML = "";
  thumbEl.classList.add("checkerboard");
  const img = document.createElement("img");
  img.src = afterDataUrl;
  img.alt = "";
  thumbEl.appendChild(img);
}

function showEntryError(entry, message) {
  const { thumbEl, statusEl } = entry.row;
  entry.status = "error";
  entry.outputPath = null;
  entry.message = message ?? "Failed";
  thumbEl.dataset.settled = "1";
  thumbEl.classList.remove("checkerboard");
  statusEl.textContent = entry.message;
  statusEl.className = "file-status error";
  statusEl.title = entry.message;
  thumbEl.innerHTML = '<span class="file-thumb-error">!</span>';
}

function showEntryCancelled(entry, text) {
  const { thumbEl, statusEl } = entry.row;
  entry.status = "cancelled";
  thumbEl.dataset.settled = "1";
  statusEl.textContent = text;
  statusEl.className = "file-status pending";
  // Keep the "before" picture, but stop implying it's still being worked on.
  for (const el of thumbEl.querySelectorAll(".file-thumb-overlay, .file-thumb-spinner")) el.remove();
}

/** Puts a row back to "Waiting…" with its original image, ready to be re-run. */
function resetEntryForRetry(entry) {
  const { thumbEl, statusEl } = entry.row;
  entry.status = "pending";
  entry.message = null;
  delete thumbEl.dataset.settled;
  thumbEl.classList.remove("checkerboard");
  thumbEl.innerHTML = '<span class="file-thumb-spinner"></span>';
  statusEl.textContent = "Waiting…";
  statusEl.className = "file-status pending";
  statusEl.title = "";
  showBeforeThumb(thumbEl, entry.path);
}

/**
 * Runs the backend batch for the entries at `indices` (positions in
 * `batch.entries`), updating rows as `batch-progress` events arrive.
 * Entries that never got a result - the user cancelled, or the run failed
 * outright - end up "cancelled" so they can be retried.
 */
async function runBatch(indices) {
  const { entries, options, outputDir: runOutputDir } = batch;

  const unlisten = await listen("batch-progress", (event) => {
    const { index, status, outputPath, afterDataUrl, message } = event.payload;
    const entry = entries[index];
    if (!entry) return;
    if (status === "done") {
      showEntryDone(entry, outputPath, afterDataUrl);
    } else {
      showEntryError(entry, message);
    }
    refreshBatchProgress();
  });

  let notRunText = "Not processed";
  batchCancelBtn.disabled = false;
  batchCancelBtn.hidden = false;
  try {
    setStatus("Removing backgrounds…");
    const summary = await invoke("remove_background_batch", {
      inputPaths: indices.map((i) => entries[i].path),
      positions: indices,
      total: entries.length,
      reservedOutputs: entries.filter((e) => e.status === "done").map((e) => e.outputPath),
      outputDir: runOutputDir,
      modelKey: selectedModelKey,
      exportFormat,
      options,
    });
    if (summary.cancelled) notRunText = "Cancelled";
    setStatus(summary.cancelled ? "Batch cancelled." : "Batch complete.");
  } finally {
    unlisten();
    batchCancelBtn.hidden = true;
    for (const i of indices) {
      if (entries[i].status === "pending") showEntryCancelled(entries[i], notRunText);
    }
  }
}

async function processBatch(paths) {
  if (busy) return;
  setBusy(true);
  let completed = false;
  batch = null;
  batchFileList.innerHTML = "";
  batchProgressFill.style.width = "0%";
  batchProgressLabel.textContent = "";
  batchSummaryEl.textContent = "";
  batchRetryBtn.hidden = true;
  batchZipBtn.hidden = true;

  setBatchSetupVisible(false);
  batchResult.hidden = false;

  try {
    setStatus("Preparing…");
    const expandedPaths = await invoke("expand_batch_paths", { paths });
    const entries = expandedPaths.map((path) => {
      const name = path.split(/[/\\]/).pop() ?? path;
      const row = renderBatchRow(name);
      showBeforeThumb(row.thumbEl, path);
      return { path, name, row, status: "pending", outputPath: null, message: null };
    });
    batch = { entries, options: readBatchOptions(), outputDir };
    batchProgressLabel.textContent = `0 / ${entries.length}`;

    await ensureModelReady(selectedModelKey);
    await runBatch(entries.map((_, i) => i));
    completed = true;
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    setBusy(false);
    updateBatchButtons();
    if (completed) toastBatchOutcome();
  }
}

/** One summary toast once a batch run (or a retry) has settled. */
function toastBatchOutcome() {
  const { done, error, cancelled } = batchCounts();
  const parts = [];
  if (done > 0) parts.push(`${done} done`);
  if (error > 0) parts.push(`${error} failed`);
  if (cancelled > 0) parts.push(`${cancelled} not processed`);
  if (parts.length === 0) return;

  const clean = error === 0 && cancelled === 0;
  const title = clean ? "Batch complete" : cancelled > 0 ? "Batch stopped" : "Batch finished with errors";
  showToast(`${title} - ${parts.join(", ")}`, {
    kind: clean ? "success" : "warning",
    actionLabel: done > 0 && lastBatchOutputDir ? "Show" : null,
    onAction: () => revealSavedFile(lastBatchOutputDir),
  });
}

batchCancelBtn.addEventListener("click", async () => {
  batchCancelBtn.disabled = true;
  setStatus("Cancelling after the current image…");
  try {
    await invoke("cancel_batch");
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
});

batchRetryBtn.addEventListener("click", async () => {
  if (busy || !batch) return;
  const indices = batch.entries
    .map((entry, i) => (entry.status === "error" || entry.status === "cancelled" ? i : -1))
    .filter((i) => i >= 0);
  if (indices.length === 0) return;

  setBusy(true);
  batchRetryBtn.hidden = true;
  batchZipBtn.hidden = true;
  for (const i of indices) resetEntryForRetry(batch.entries[i]);
  refreshBatchProgress();
  let completed = false;
  try {
    await ensureModelReady(selectedModelKey);
    await runBatch(indices);
    completed = true;
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    setBusy(false);
    updateBatchButtons();
    if (completed) toastBatchOutcome();
  }
});

batchZipBtn.addEventListener("click", async () => {
  if (busy || !batch) return;
  const files = batch.entries.filter((e) => e.status === "done").map((e) => e.outputPath);
  if (files.length === 0) return;

  try {
    const dir = lastBatchOutputDir ?? batch.outputDir;
    const sep = dir && dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
    const picked = await save({
      defaultPath: dir ? `${dir}${sep}unbagrnd-batch.zip` : "unbagrnd-batch.zip",
      filters: [{ name: "ZIP archive", extensions: ["zip"] }],
    });
    if (!picked) return;

    setBusy(true);
    setStatus("Creating ZIP…");
    const zipPath = await invoke("export_batch_zip", { files, zipPath: picked });
    setStatus(`Saved ZIP to ${zipPath}`);
    toastSaved("ZIP saved", zipPath);
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    setBusy(false);
    updateBatchButtons();
  }
});

function parentDir(path) {
  if (!path) return null;
  const sep = path.lastIndexOf("/") >= 0 ? "/" : "\\";
  const idx = path.lastIndexOf(sep);
  return idx >= 0 ? path.slice(0, idx) : path;
}

// A batch that has ended (finished or cancelled) can be re-run with the same
// photos: the button brings the setup back with those paths still staged.
batchRetryBtn.addEventListener("click", () => {
  if (busy || !batch) return;
  const paths = batch.entries.map((entry) => entry.path);
  if (paths.length === 0) return;
  batchResult.hidden = true;
  setBatchSetupVisible(true);
  setBatchPreviewVisible(batchPreviewLoaded);
  rememberBatchPaths(paths);
  setStatus(`${paths.length} photo(s) ready - press "Start batch".`);
});

// ---------------------------------------------------------------------
// Drag & drop (real filesystem paths, via the Tauri webview)
// ---------------------------------------------------------------------

function setupDropzone(el, onPaths) {
  const highlight = (on) => el.classList.toggle("drag-over", on);
  return { el, onPaths, highlight };
}

const dropzones = [
  setupDropzone(singleDropzone, async (paths) => {
    if (paths.length > 0) await processSingle(paths[0]);
  }),
  setupDropzone(batchDropzone, async (paths) => {
    // Staged, not started: the batch runs from `Start batch` so the settings
    // on the right can be adjusted first.
    if (paths.length > 0) rememberBatchPaths(paths);
  }),
];

function activeDropzone() {
  // Only one mode is visible at a time, so route the native file drop to that
  // mode directly. Native backends do not report positions in consistent
  // coordinate units (notably Cocoa points on macOS), making hit-testing here
  // unreliable on Retina displays.
  // Modes are switched by hiding the whole tab panel, not the dropzone itself,
  // so both the zone and its panel have to be visible.
  return (
    dropzones.find(
      (zone) =>
        (!zone.el.hidden || (zone.el === batchDropzone && !batchPreviewStage.hidden)) &&
        !zone.el.closest('[role="tabpanel"]').hidden,
    ) ?? null
  );
}

async function setupDragAndDrop() {
  const webview = getCurrentWebview();
  await webview.onDragDropEvent((event) => {
    const payload = event.payload;
    if (payload.type === "enter" || payload.type === "over") {
      const zone = activeDropzone();
      for (const z of dropzones) z.highlight(z === zone && !z.el.hidden);
      batchPreviewStage.classList.toggle(
        "drag-over",
        zone?.el === batchDropzone && !batchPreviewStage.hidden,
      );
    } else if (payload.type === "drop") {
      for (const z of dropzones) z.highlight(false);
      batchPreviewStage.classList.remove("drag-over");
      const zone = activeDropzone();
      if (zone && !busy) {
        zone.onPaths(payload.paths);
      }
    } else {
      for (const z of dropzones) z.highlight(false);
      batchPreviewStage.classList.remove("drag-over");
    }
  });
}

// ---------------------------------------------------------------------
// Resource usage (footer)
// ---------------------------------------------------------------------

async function pollResourceUsage() {
  try {
    const { cpuPercent, ramPercent } = await invoke("get_system_usage");
    const pad = "    ";
    resourceUsageEl.textContent = currentLang === "ru"
      ? `Процессор: ${Math.round(cpuPercent)}%${pad}|${pad}Память: ${Math.round(ramPercent)}%`
      : `CPU: ${Math.round(cpuPercent)}%${pad}|${pad}RAM: ${Math.round(ramPercent)}%`;
  } catch {
    // Non-critical; leave the last known reading in place.
  }
}

// ---------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------

async function init() {
  // Read straight from the running build (tauri.conf.json's `version` at
  // build time) rather than a hardcoded string in index.html, which was
  // left stale through several releases before this.
  getVersion()
    .then((version) => {
      $("app-version").textContent = version;
    })
    .catch(() => {});

  activateTab("single");
  buildBatchSwatches();
  populateSizeSelect(bgSizeSelect);
  populateSizeSelect(batchSizeSelect);
  refreshOutputDirDisplay();
  await setupDragAndDrop();
  // Saved presets: load the list, and bring the last used look back so the
  // app reopens exactly as it was left.
  await refreshPresets(true);

  pollResourceUsage();
  setInterval(pollResourceUsage, 2000);

  await listen("model-download-progress", (event) => {
    const { key, downloadedBytes, totalBytes } = event.payload;
    activeProgress[key] = { downloaded: downloadedBytes, total: totalBytes };
    renderModelBar();
    if (!settingsOverlay.hidden) renderSettingsModelList();
  });

  try {
    const [modelList, settings] = await Promise.all([invoke("list_models"), invoke("get_settings")]);
    models = modelList;
    selectedModelKey = settings.selectedModel;
    applyTheme(settings.theme);
    themeSelect.value = settings.theme;
    exportFormat = settings.exportFormat;
    exportFormatSelect.value = settings.exportFormat;
    updateWebpQualityUI(settings.webpQuality ?? 88);
    populateModelSelect();
    renderModelBar();
    initLanguage();
    setStatus(currentLang === "ru" ? "Готово." : "Ready.");
  } catch (err) {
    setStatus(`Could not load models: ${err}`);
  }
}

// ---------------------------------------------------------------------
// Language switcher (English / Русский)
// ---------------------------------------------------------------------
const I18N_RU = {
  "Tool": "Инструмент",
  "Choose an editing tool": "Выберите инструмент",
  "Two tools for different tasks.": "Два инструмента для разных задач.",
  "Editing tools": "Инструменты редактирования",
  "Adjust or restore the cutout": "Подправить или восстановить вырезку",
  "Mark an unwanted area and remove it": "Отметить лишнюю область и удалить",
  "Brush": "Кисть",
  "Mask & remove": "Маска и удаление",
  "Zoom": "Масштаб",
  "Fit": "Вписать",
  "Move image": "Перемещать фото",
  "Image zoom and navigation": "Масштаб и перемещение изображения",
  "Zoom out": "Уменьшить масштаб",
  "Zoom in": "Увеличить масштаб",
  "Fit image to view": "Вписать фото в область просмотра",
  "Scroll/pinch to zoom · Click the hand and drag to pan": "Колесо/жест — масштаб · Нажмите ✋ и перетаскивайте",
  "Click the hand, then drag the image to move it": "Нажмите на руку и перетаскивайте фото",
  "Remove": "Убрать",
  "Transparent": "Прозрачность",
  "Object removed.": "Деталь убрана.",
  "Object removed": "Деталь убрана",
  "Settings": "Настройки",
  "Appearance": "Внешний вид",
  "Theme": "Тема",
  "System": "Системная",
  "Light": "Светлая",
  "Dark": "Тёмная",
  "Language": "Язык",
  "Export": "Экспорт",
  "Save output as": "Сохранять как",
  "WebP quality": "Качество WebP",
  "Single image": "Одно фото",
  "Batch": "Пакет",
  "Choose image": "Выбрать фото",
  "Paste image": "Вставить из буфера",
  "Choose files": "Выбрать файлы",
  "Choose folder": "Выбрать папку",
  "Side by side": "Рядом",
  "Compare": "Сравнение",
  "Original": "Оригинал",
  "Result": "Результат",
  "Edit background": "Фон и размер",
  "Refine": "Подправить",
  "Export mask": "Экспорт маски",
  "Copy": "Копировать",
  "Download": "Сохранить",
  "Show in folder": "Показать в папке",
  "New image": "Новое фото",
  "Done": "Готово",
  "Cancel": "Отмена",
  "Background": "Фон",
  "Size & crop": "Размер и обрезка",
  "Output size": "Размер на выходе",
  "Size": "Размер",
  "Crop to subject": "Обрезать по объекту",
  "Padding": "Отступ",
  "Brightness": "Яркость",
  "Lighten": "Осветление",
  "Picture-in-Picture (Layers)": "Картинка в картинке (слои)",
  "Combine multiple transparent PNG photos on the same background.": "Совместите несколько прозрачных PNG-фото на одном общем фоне.",
  "+ Add transparent photo": "+ Добавить прозрачное фото",
  "Shadow": "Тень",
  "Enable drop shadow": "Включить тень",
  "Add a drop shadow": "Добавить тень",
  "Model 3D": "Модель 3D",
  "Natural": "Обычная",
  "Overhead": "Сверху",
  "Left": "Слева",
  "Right": "Справа",
  "Custom": "Своя",
  "Intensity": "Интенсивность",
  "2D adjustment": "2D-настройка",
  "Offset X": "Сдвиг X",
  "Offset Y": "Сдвиг Y",
  "Softness": "Мягкость",
  "3D floor adjustment": "3D-настройка на полу",
  "Direction": "Направление",
  "Length": "Длина",
  "Tilt": "Наклон",
  "Contact": "Контактная",
  "Angle": "Угол",
  "Distance": "Дистанция",
  "Scale": "Масштаб",
  "Original size": "Исходный размер",
  "Custom size...": "Свой размер...",
  "Portrait 3:4 — 1500×2000": "Портрет 3:4 — 1500×2000",
  "Landscape 4:3 — 2000×1500": "Альбом 4:3 — 2000×1500",
  "Square 1:1 — 1000×1000": "Квадрат 1:1 — 1000×1000",
  "Square 1:1 HD — 2000×2000": "Квадрат 1:1 HD — 2000×2000",
  "Erase": "Стереть",
  "Restore": "Восстановить",
  "Brush size": "Размер кисти",
  "Undo": "Отменить",
  "Redo": "Повторить",
  "Apply": "Применить",
  "Export ZIP": "Скачать ZIP",
  "Retry failed": "Повторить ошибки",
  "Clear": "Очистить",
  "Output folder": "Папка сохранения",
  "File name": "Имя файла",
  "AI models": "AI-модели",
  "Batch options": "Настройки пакета",
  "Background for every image": "Фон для всех фото",
  "Batch settings": "Настройки пакета",
  "Choose sample photo": "Выбрать фото для пробы",
  "Live preview": "Живой предпросмотр",
  "Updating...": "Обновление...",
  "Start batch": "Начать пакетную обработку",
  "Start batch (": "Начать пакетную обработку (",
  "Choose batch": "Выбрать пакет",
  "Presets": "Шаблоны",
  "Save as…": "Сохранить как…",
  "Save as": "Сохранить как",
  "Delete": "Удалить",
  "Save preset": "Сохранить шаблон",
  "Preset": "Шаблон",
  "Name": "Название",
  "Position on the canvas": "Расположение на холсте",
  "From top": "Сверху",
  "From bottom": "Снизу",
  "From left": "Слева",
  "From right": "Справа",
  "Centre": "По центру",
  "Center": "По центру",
  "Top": "Сверху",
  "Bottom": "Снизу",
  "Watermark": "Водяной знак",
  "Add a watermark": "Добавить водяной знак",
  "Text": "Текст",
  "Logo": "Логотип",
  "Opacity": "Прозрачность",
  "Margin": "Отступ",
  "Position": "Положение",
  "Colour": "Цвет",
  "Color": "Цвет",
  "Auto (white)": "Авто (белый)",
  "Tile across the whole photo": "Размножить по всему фото",
  "Tile angle": "Угол плитки",
  "+ Logo (PNG)": "+ Логотип (PNG)",
  "Remove logo": "Удалить логотип",
  "Settings on the right apply to every photo in the batch.": "Настройки справа применятся ко всем фото пакета.",
  "Ready.": "Готово.",
  "AI-powered background removal — 100% on your device.": "Удаление фона на устройстве — 100% без интернета.",
  "— none —": "— нет —",
  "Model": "Модель",
  "Single": "Одно фото",
  "Drag & drop an image here": "Перетащите фото сюда",
  "or": "или",
  "Choose an image…": "Выбрать фото…",
  "or press": "или нажмите",
  "anywhere": "в любом месте окна",
  "Preparing…": "Подготовка…",
  "Before": "До",
  "After": "После",
  "Reveal in folder": "Показать в папке",
  "Process another": "Обработать ещё",
  "Drag & drop images or a folder here": "Перетащите фото или папку сюда",
  "Choose images…": "Выбрать файлы…",
  "Choose a folder…": "Выбрать папку…",
  "← Choose batch": "← Выбрать пакет",
  "Transparent PNGs composited on top of every photo in the batch, at the same relative position and size.": "Прозрачные PNG накладываются поверх каждого фото пакета в одном положении и размере.",
  "is the original file name and": "— исходное имя файла, а",
  "its position in the batch. Leave empty for the default.": "— порядковый номер в пакете. Оставьте пустым для значения по умолчанию.",
  "Export ZIP…": "Сохранить ZIP…",
  "Reveal output folder": "Открыть папку результатов",
  "Process another batch": "Обработать другой пакет",
  "Save to": "Сохранять в",
  "Same folder as the original image": "Та же папка, что у исходного фото",
  "Change…": "Изменить…",
  "Reset to default": "Сбросить",
  "Download mask": "Сохранить маску",
  "Mask": "Маска",
  "Mode": "Режим",
  "Paint over parts of the subject you want to remove.": "Зарисуйте части объекта, которые нужно убрать.",
  "Restore to": "Восстановить из",
  "Start": "Начало",
  "Edge": "Край",
  "Clean up the outline — handy for hair and fur. Shift shrinks (−) or grows (+) the subject.": "Доводка контура — полезна для волос и меха. «Сдвиг» уменьшает (−) или увеличивает (+) объект.",
  "Shift": "Сдвиг",
  "Smooth": "Гладкость",
  "Feather": "Мягкость",
  "Reset": "Сбросить",
  "Apply edge": "Применить край",
  "Basic colors": "Основные цвета",
  "Pastels": "Пастель",
  "Neutrals": "Нейтральные",
  "From your image": "Из вашего фото",
  "ID photo": "Фото на документы",
  "Gradients": "Градиенты",
  "From": "От",
  "To": "До",
  "Margins from each edge, as a percentage of the output size. Raise one side and the subject shifts towards the opposite edge — the preview above updates live.": "Отступы от каждого края в процентах от размера картинки. Увеличьте сторону — объект сдвинется к противоположному краю. Предпросмотр обновляется сразу.",
  "Protects your photos with a text stamp or your own logo. Applied last, on top of everything else.": "Защищает фото текстовой печатью или вашим логотипом. Накладывается последним, поверх всего остального.",
  "Adds a soft drop shadow beneath your subject, computed on-device from its outline — no AI, no network.": "Добавляет мягкую тень под объектом, рассчитанную по его контуру прямо на устройстве — без ИИ и интернета.",
  "Every setting from the background editor and the batch panel is stored: background, shadow, size, margins, brightness, picture-in-picture layers and the watermark.": "Сохраняются все настройки из редактора фона и панели пакета: фон, тень, размер, отступы, яркость, слои «картинка в картинке» и водяной знак.",
  "Overwrite a preset with the same name": "Заменить шаблон с таким же названием",
  "English": "Английский",
  "WebP is a smaller lossless file with the same transparency as PNG. SVG wraps the result as a scalable, vector-embedded image.": "WebP — файл меньше и без потерь, прозрачность как у PNG. SVG сохраняет результат как масштабируемое изображение с векторной обёрткой.",
  "Models": "Модели",
  "Clear all cached models": "Удалить все модели с диска",
  "Ready": "Готово",
  "Done.": "Готово.",
  "Applied.": "Применено.",
  "Applied edge adjustment.": "Настройка края применена.",
  "Edge adjustment applied": "Настройка края применена",
  "Brush edits applied": "Правки кистью применены",
  "Apply or clear your brush strokes first to adjust the edge.": "Сначала примените или сотрите мазки кистью, потом настраивайте край.",
  "Apply or reset this adjustment before painting again.": "Сначала примените или сбросьте эту настройку, потом снова рисуйте.",
  "Paint over parts of the subject you want to bring back.": "Зарисуйте части объекта, которые нужно вернуть.",
  "Failed": "Ошибка",
  "Failed:": "Ошибка:",
  "Failed: ${err}": "Ошибка: ${err}",
  "Copy failed: ${err}": "Не удалось скопировать: ${err}",
  "Paste failed: ${err}": "Не удалось вставить: ${err}",
  "Nothing to paste: ${err}": "Нечего вставлять: ${err}",
  "could not read the pasted file": "не удалось прочитать вставленный файл",
  "Could not load models: ${err}": "Не удалось загрузить модели: ${err}",
  "Download cancelled.": "Загрузка отменена.",
  "Download model": "Загрузить модель",
  "Downloading…": "Загрузка…",
  "${info.displayName} downloaded": "Модель «${info.displayName}» загружена",
  "Removing background…": "Удаление фона…",
  "Removing backgrounds…": "Удаление фона…",
  "Copying…": "Копирование…",
  "Copied to the clipboard": "Скопировано в буфер обмена",
  "Copied to the clipboard.": "Скопировано в буфер обмена.",
  "Saving…": "Сохранение…",
  "Saving mask…": "Сохранение маски…",
  "Creating ZIP…": "Создание ZIP…",
  "Waiting…": "Ожидание…",
  "Cancelled": "Отменено",
  "Cancelling after the current image…": "Остановка после текущего фото…",
  "Batch cancelled.": "Пакет отменён.",
  "Batch complete": "Пакет готов",
  "Batch complete.": "Пакет готов.",
  "Batch finished with errors": "Пакет завершён с ошибками",
  "Batch stopped": "Пакет остановлен",
  "Dismiss": "Закрыть",
  "Show": "Показать",
  "Use": "Использовать",
  "Current": "Текущий",
  "Custom color": "Свой цвет",
  "Images": "Фото",
  "Image saved": "Фото сохранено",
  "Cutout saved": "Вырезка сохранена",
  "Mask saved": "Маска сохранена",
  "ZIP saved": "ZIP сохранён",
  "Not processed": "Не обработано",
  "Remove layer": "Удалить слой",
  "Lossless": "Без потерь",
  "ZIP archive": "ZIP-архив",
  "Save your look once, then bring it back with one click.": "Сохраните оформление один раз — и возвращайте его одним нажатием.",
  "Tip: choose WebP in Settings, and keep the background transparent, for a WhatsApp sticker.": "Совет: выберите WebP в настройках и оставьте фон прозрачным — получится стикер для WhatsApp.",
  "This happens once — it's cached on your device afterward.": "Это произойдёт один раз — потом модель хранится на устройстве.",
  "Pick a red or blue ID photo background above. Printed at 300 dpi.": "Выберите выше красный или синий фон для фото на документы. Печать в 300 dpi.",
  "Remove all downloaded models from disk? You'll need to re-download them next time you use them.": "Удалить все загруженные модели с диска? В следующий раз их придётся скачать заново.",
  "Clear all models": "Удалить все модели",
  "Cleared all cached models.": "Все модели удалены с диска.",
  "Can't clear the model currently in use": "Нельзя удалить модель, которая сейчас используется",
  "Saved to ${outputPath}": "Сохранено в ${outputPath}",
  "Saved mask to ${outputPath}": "Маска сохранена в ${outputPath}",
  "Saved ZIP to ${zipPath}": "ZIP сохранён в ${zipPath}",
  "${label} - ${baseName(path)}": "${label} — ${baseName(path)}",
  "${paths.length} photo(s) ready - press \"Start batch\".": "Фото готовы: ${paths.length} — нажмите «Начать пакетную обработку».",
  "Studio light": "Студия светлая",
  "Studio dark": "Студия тёмная",
  "Sky": "Небо",
  "Peach": "Персиковый",
  "Mint": "Мятный",
  "Candy": "Карамельный",
  "Marketplace": "Маркетплейс",
  "Social": "Соцсети",
  "ID photo (pas foto)": "Фото на документы",
  "ID photo red": "Фото на документы: красный",
  "ID photo red (merah)": "Фото на документы: красный",
  "ID photo blue (biru)": "Фото на документы: синий",
  "Instagram portrait 4:5 — 1080×1350": "Instagram портрет 4:5 — 1080×1350",
  "Instagram post 1:1 — 1080×1080": "Instagram пост 1:1 — 1080×1080",
  "Story 9:16 — 1080×1920": "История 9:16 — 1080×1920",
  "WhatsApp sticker — 512×512": "Стикер WhatsApp — 512×512",
  "Saved presets": "Сохранённые шаблоны",
  "Save the current look as a preset": "Сохранить текущее оформление как шаблон",
  "Preview layout": "Показать макет",
  "Before/after divider position": "Положение границы «до/после»",
  "Copy the cutout to the clipboard": "Скопировать вырезку в буфер обмена",
  "Save the cutout's transparency as a black-and-white mask": "Сохранить прозрачность вырезки как чёрно-белую маску",
  "Back to choosing the batch": "Вернуться к выбору пакета",
  "© My shop": "© Мой магазин",
  "Copy the result to the clipboard": "Скопировать результат в буфер обмена",
  "Close": "Закрыть",
  "For example: Marketplace 3:4": "Например: Маркетплейс 3:4",
  "Close settings": "Закрыть настройки",
  "Add transparent photo": "Добавить прозрачное фото",
  "Pick a background color": "Выберите цвет фона",
  "#ffffff": "Белый",
  "#000000": "Чёрный",
  "#dbeafe": "Светло-голубой",
  "#fbe4ea": "Светло-розовый",
  "#fbe8d3": "Светло-персиковый",
  "#fdf6e3": "Сливочный",
  "#f3f4f6": "Светло-серый",
  "#e5e7eb": "Серый",
  "Background preview": "Предпросмотр фона",
  "Preview": "Предпросмотр",
  "Result preview": "Предпросмотр результата",
  "Image preview": "Предпросмотр фото",
  "Watermark preview": "Предпросмотр водяного знака",
  "Background removed": "Фон удалён",
  "Batch live preview": "Живой предпросмотр пакета",
  "Original image": "Исходное фото",
};

let currentLang = "en";
const i18nOriginalText = new WeakMap();

/**
 * Translates a runtime string (status line, toast, dialog) to the current
 * language. Unlike `applyLanguage`, which walks the DOM once, these strings
 * are produced later by actions, so they're looked up on every call.
 */
function t(text) {
  if (typeof text !== "string") return text;
  if (currentLang !== "ru") return text;
  const key = text.trim();
  const hit = I18N_RU[key] || I18N_RU[key.replace(/\s+/g, " ")];
  if (!hit) return text;
  // Keep the whitespace around the original so inline layout is preserved.
  return text.replace(key, hit);
}

function applyLanguage(lang) {
  currentLang = lang === "ru" ? "ru" : "en";
  localStorage.setItem("unbagrnd-lang", currentLang);
  document.documentElement.lang = currentLang;

  // Tooltips, placeholders and screen-reader labels are attributes, not text
  // nodes, so the walker below never sees them.
  const ATTRS = ["title", "placeholder", "aria-label", "alt"];
  const attrKey = (el, name) => `${name}`;
  if (!window.__i18nAttrOriginals) window.__i18nAttrOriginals = new WeakMap();
  for (const el of document.querySelectorAll("[title], [placeholder], [aria-label], [alt]")) {
    let store = window.__i18nAttrOriginals.get(el);
    if (!store) {
      store = {};
      window.__i18nAttrOriginals.set(el, store);
    }
    for (const name of ATTRS) {
      if (!el.hasAttribute(name)) continue;
      if (store[attrKey(el, name)] === undefined) store[attrKey(el, name)] = el.getAttribute(name);
      const orig = store[attrKey(el, name)];
      const key = String(orig).trim();
      const ru = I18N_RU[key] || I18N_RU[key.replace(/\s+/g, " ")];
      if (currentLang === "ru" && ru) {
        el.setAttribute(name, String(orig).replace(key, ru));
      } else if (currentLang === "en") {
        el.setAttribute(name, orig);
      }
    }
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const raw = node.nodeValue;
    if (!raw || !raw.trim()) continue;
    if (!i18nOriginalText.has(node)) {
      i18nOriginalText.set(node, raw);
    }
    const orig = i18nOriginalText.get(node);
    const trimmed = orig.trim();
    // Labels written across several source lines carry newlines and
    // indentation; match them by their collapsed text so layout whitespace
    // never decides whether a translation is applied.
    const collapsed = trimmed.replace(/\s+/g, " ");
    const ru = I18N_RU[trimmed] || I18N_RU[collapsed];
    if (currentLang === "ru" && ru) {
      node.nodeValue = orig.replace(trimmed, ru);
    } else if (currentLang === "en") {
      node.nodeValue = orig;
    }
  }

  // <option> labels: the walker does reach them, but their text is often set
  // later by JS, so re-apply on every language switch.
  for (const opt of document.querySelectorAll("option")) {
    const orig = opt.dataset.i18nOrig ?? opt.textContent;
    opt.dataset.i18nOrig = orig;
    const key = orig.trim();
    const ru = I18N_RU[key] || I18N_RU[key.replace(/\s+/g, " ")];
    if (currentLang === "ru" && ru) opt.textContent = orig.replace(key, ru);
    else if (currentLang === "en") opt.textContent = orig;
  }
}

function initLanguage() {
  const select = $("language-select");
  if (!select) return;
  const saved = localStorage.getItem("unbagrnd-lang");
  const initial = saved || (navigator.language && navigator.language.toLowerCase().startsWith("ru") ? "ru" : "en");
  select.value = initial;
  applyLanguage(initial);
  select.addEventListener("change", () => {
    applyLanguage(select.value);
  });
}

function scheduleBatchPreviewUpdate() {
  if (!batchPreviewLoaded) return;
  batchPreviewLoading.hidden = false;
  batchPreviewImg.classList.add("is-loading");
  clearTimeout(batchPreviewDebounceTimer);
  batchPreviewDebounceTimer = setTimeout(updateBatchPreview, 90);
}

async function updateBatchPreview() {
  if (!batchPreviewLoaded) return;
  const requestId = ++batchPreviewRequestId;
  const opts = readBatchOptions();
  try {
    const dataUrl = await invoke("render_batch_preview", {
      backgroundHex: opts.backgroundHex,
      gradient: opts.gradient,
      shadow: opts.shadow,
      frame: opts.frame,
      brightness: opts.brightness,
      overlays: opts.overlays,
      watermark: opts.watermark,
    });
    if (requestId !== batchPreviewRequestId) return;
    batchPreviewImg.src = dataUrl;
  } catch (err) {
    setStatus(`Failed: ${err}`);
  } finally {
    if (requestId === batchPreviewRequestId) {
      batchPreviewLoading.hidden = true;
      batchPreviewImg.classList.remove("is-loading");
    }
  }
}

batchPreviewPickBtn.addEventListener("click", async () => {
  if (busy) return;
  const selected = await open({
    multiple: false,
    filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "bmp", "tiff", "gif"] }],
  });
  if (!selected || typeof selected !== "string") return;
  setBatchPreviewVisible(true);
  batchPreviewLoading.hidden = false;
  batchPreviewImg.classList.add("is-loading");
  try {
    const cutoutUrl = await invoke("prepare_batch_preview", {
      inputPath: selected,
      modelKey: selectedModelKey,
    });
    batchPreviewLoaded = true;
    batchPreviewImg.src = cutoutUrl;
    await updateBatchPreview();
  } catch (err) {
    batchPreviewLoading.hidden = true;
    batchPreviewImg.classList.remove("is-loading");
    setStatus(`Failed: ${err}`);
  }
});

updateBatchStartState();

batchOptionsEl.addEventListener("input", () => scheduleBatchPreviewUpdate());
batchOptionsEl.addEventListener("change", () => scheduleBatchPreviewUpdate());
batchOptionsEl.addEventListener("click", (e) => {
  if (e.target.closest(".swatch") || e.target.closest(".bg-shadow-preset")) {
    scheduleBatchPreviewUpdate();
  }
});

// ---------------------------------------------------------------------
// Position on the canvas (per-edge margins)
// ---------------------------------------------------------------------

const INSET_PRESETS = {
  center: { top: 0, bottom: 0, left: 0, right: 0 },
  top: { top: 0, bottom: 25, left: 0, right: 0 },
  bottom: { top: 25, bottom: 0, left: 0, right: 0 },
  left: { top: 0, bottom: 0, left: 0, right: 25 },
  right: { top: 0, bottom: 0, left: 25, right: 0 },
};

/** Mirrors an insets state into the single-mode sliders. */
function renderBgInsetControls() {
  bgInsetTopInput.value = String(bgInsets.top);
  bgInsetBottomInput.value = String(bgInsets.bottom);
  bgInsetLeftInput.value = String(bgInsets.left);
  bgInsetRightInput.value = String(bgInsets.right);
  for (const side of ["top", "bottom", "left", "right"]) {
    bgInsetLabels[side].textContent = `${bgInsets[side]}%`;
  }
  markInsetPreset(bgInsetPresets, bgInsets);
}

/** Mirrors an insets state into the batch sliders. */
function renderBatchInsetControls() {
  batchInsetTopInput.value = String(batchInsets.top);
  batchInsetBottomInput.value = String(batchInsets.bottom);
  batchInsetLeftInput.value = String(batchInsets.left);
  batchInsetRightInput.value = String(batchInsets.right);
  for (const side of ["top", "bottom", "left", "right"]) {
    batchInsetLabels[side].textContent = `${batchInsets[side]}%`;
  }
  markInsetPreset(batchInsetPresets, batchInsets);
}

/** Lights up the preset button whose values the sliders currently match. */
function markInsetPreset(container, insets) {
  if (!container) return;
  for (const btn of container.querySelectorAll(".bg-shadow-preset")) {
    const preset = INSET_PRESETS[btn.dataset.inset];
    const match =
      preset &&
      preset.top === insets.top &&
      preset.bottom === insets.bottom &&
      preset.left === insets.left &&
      preset.right === insets.right;
    btn.classList.toggle("active", Boolean(match));
  }
}

function wireInsets({ inputs, labels, presets, onChange }) {
  for (const side of ["top", "bottom", "left", "right"]) {
    inputs[side].addEventListener("input", () => {
      const value = clampPct(inputs[side].value);
      labels[side].textContent = `${value}%`;
      onChange(side, value);
    });
  }
  presets?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-inset]");
    if (!btn) return;
    const preset = INSET_PRESETS[btn.dataset.inset];
    if (!preset) return;
    onChange(null, null, preset);
  });
}

wireInsets({
  inputs: {
    top: bgInsetTopInput,
    bottom: bgInsetBottomInput,
    left: bgInsetLeftInput,
    right: bgInsetRightInput,
  },
  labels: bgInsetLabels,
  presets: bgInsetPresets,
  onChange: (side, value, preset) => {
    bgInsets = preset ? { ...preset } : { ...bgInsets, [side]: value };
    renderBgInsetControls();
    scheduleBgPreviewUpdate();
  },
});

wireInsets({
  inputs: {
    top: batchInsetTopInput,
    bottom: batchInsetBottomInput,
    left: batchInsetLeftInput,
    right: batchInsetRightInput,
  },
  labels: batchInsetLabels,
  presets: batchInsetPresets,
  onChange: (side, value, preset) => {
    batchInsets = preset ? { ...preset } : { ...batchInsets, [side]: value };
    renderBatchInsetControls();
    updateBatchNamePlaceholder();
    scheduleBatchPreviewUpdate();
  },
});

// ---------------------------------------------------------------------
// Watermarks
// ---------------------------------------------------------------------

const WATERMARK_POSITIONS = ["top-left", "top-right", "center", "bottom-left", "bottom-right"];

/** Element bundle + state accessors for one watermark panel. */
function watermarkControls(prefix) {
  const q = (name) => $(`${prefix}-${name}`);
  return {
    enable: q("watermark-enable"),
    controls: q("watermark-controls"),
    text: q("watermark-text"),
    fileInput: q("watermark-file-input"),
    logoBtn: q("watermark-logo-btn"),
    logoClear: q("watermark-logo-clear"),
    logoPreview: q("watermark-logo-preview"),
    logoImg: q("watermark-logo-img"),
    opacity: q("watermark-opacity"),
    opacityLabel: q("watermark-opacity-label"),
    size: q("watermark-size"),
    sizeLabel: q("watermark-size-label"),
    margin: q("watermark-margin"),
    marginLabel: q("watermark-margin-label"),
    positions: q("watermark-positions"),
    color: q("watermark-color"),
    colorAuto: q("watermark-color-auto"),
    tile: q("watermark-tile"),
    angleRow: q("watermark-angle-row"),
    angle: q("watermark-angle"),
    angleLabel: q("watermark-angle-label"),
  };
}

/** Pushes a watermark state into its panel's controls. */
function renderWatermark(ui, wm) {
  ui.enable.checked = wm.enabled;
  ui.controls.hidden = !wm.enabled;
  ui.text.value = wm.text || "";
  ui.opacity.value = String(wm.opacity);
  ui.opacityLabel.textContent = `${wm.opacity}%`;
  ui.size.value = String(wm.sizePct);
  ui.sizeLabel.textContent = `${wm.sizePct}%`;
  ui.margin.value = String(wm.marginPct);
  ui.marginLabel.textContent = `${wm.marginPct}%`;
  ui.color.value = wm.colorHex || "#ffffff";
  ui.tile.checked = Boolean(wm.tile);
  ui.angleRow.hidden = !wm.tile;
  ui.angle.value = String(wm.tileAngleDeg);
  ui.angleLabel.textContent = `${wm.tileAngleDeg}°`;
  for (const btn of ui.positions.querySelectorAll(".bg-shadow-preset")) {
    btn.classList.toggle("active", btn.dataset.position === wm.position);
  }
  if (wm.dataUrl) {
    ui.logoImg.src = wm.dataUrl;
    ui.logoPreview.hidden = false;
    ui.logoClear.hidden = false;
  } else {
    ui.logoImg.removeAttribute("src");
    ui.logoPreview.hidden = true;
    ui.logoClear.hidden = true;
  }
}

/** Wires one watermark panel to `get()`/`set()` state accessors. */
function wireWatermark(ui, get, set, onChange) {
  const commit = () => {
    renderWatermark(ui, get());
    onChange();
  };
  ui.enable.addEventListener("change", () => {
    set({ ...get(), enabled: ui.enable.checked });
    commit();
  });
  ui.text.addEventListener("input", () => {
    set({ ...get(), text: ui.text.value });
    onChange();
  });
  ui.opacity.addEventListener("input", () => {
    set({ ...get(), opacity: Number(ui.opacity.value) });
    renderWatermark(ui, get());
    onChange();
  });
  ui.size.addEventListener("input", () => {
    set({ ...get(), sizePct: Number(ui.size.value) });
    renderWatermark(ui, get());
    onChange();
  });
  ui.margin.addEventListener("input", () => {
    set({ ...get(), marginPct: Number(ui.margin.value) });
    renderWatermark(ui, get());
    onChange();
  });
  ui.positions.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-position]");
    if (!btn || !WATERMARK_POSITIONS.includes(btn.dataset.position)) return;
    set({ ...get(), position: btn.dataset.position });
    renderWatermark(ui, get());
    onChange();
  });
  ui.color.addEventListener("input", () => {
    set({ ...get(), colorHex: ui.color.value });
    onChange();
  });
  ui.colorAuto.addEventListener("click", () => {
    set({ ...get(), colorHex: null });
    renderWatermark(ui, get());
    onChange();
  });
  ui.tile.addEventListener("change", () => {
    set({ ...get(), tile: ui.tile.checked });
    renderWatermark(ui, get());
    onChange();
  });
  ui.angle.addEventListener("input", () => {
    set({ ...get(), tileAngleDeg: Number(ui.angle.value) });
    renderWatermark(ui, get());
    onChange();
  });
  ui.logoBtn.addEventListener("click", () => {
    ui.fileInput.value = "";
    ui.fileInput.click();
  });
  ui.fileInput.addEventListener("change", async () => {
    const file = (ui.fileInput.files || [])[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      set({ ...get(), dataUrl });
      renderWatermark(ui, get());
      onChange();
    } catch (err) {
      setStatus(`Failed: ${err}`);
    }
  });
  ui.logoClear.addEventListener("click", () => {
    set({ ...get(), dataUrl: null });
    renderWatermark(ui, get());
    onChange();
  });
}

const bgWatermarkUI = watermarkControls("bg");
wireWatermark(
  bgWatermarkUI,
  () => bgWatermark,
  (next) => {
    bgWatermark = next;
  },
  () => {
    scheduleBgPreviewUpdate();
  },
);

const batchWatermarkUI = watermarkControls("batch");
wireWatermark(
  batchWatermarkUI,
  () => batchWatermark,
  (next) => {
    batchWatermark = next;
  },
  () => {
    updateBatchNamePlaceholder();
    scheduleBatchPreviewUpdate();
  },
);

renderWatermark(bgWatermarkUI, bgWatermark);
renderWatermark(batchWatermarkUI, batchWatermark);
renderBgInsetControls();
renderBatchInsetControls();

// ---------------------------------------------------------------------
// Picture-in-picture layers in batch mode
// ---------------------------------------------------------------------

function renderBatchOverlayList() {
  batchOverlayList.innerHTML = "";
  for (const ov of batchOverlays) {
    const card = document.createElement("div");
    card.className = "bg-overlay-item";
    card.innerHTML = `
      <div class="bg-overlay-header">
        <span class="bg-overlay-name"></span>
        <button type="button" class="bg-overlay-remove" aria-label="Remove layer">×</button>
      </div>
      <label class="bg-shadow-opacity">
        X
        <input type="range" class="ov-x" min="0" max="100" value="${ov.xPct}" />
        <span class="ov-x-val">${ov.xPct}%</span>
      </label>
      <label class="bg-shadow-opacity">
        Y
        <input type="range" class="ov-y" min="0" max="100" value="${ov.yPct}" />
        <span class="ov-y-val">${ov.yPct}%</span>
      </label>
      <label class="bg-shadow-opacity">
        Scale
        <input type="range" class="ov-scale" min="10" max="120" value="${ov.scalePct}" />
        <span class="ov-scale-val">${ov.scalePct}%</span>
      </label>
    `;
    // textContent, not innerHTML: a file name is user input.
    const nameEl = card.querySelector(".bg-overlay-name");
    nameEl.textContent = ov.name;
    nameEl.title = ov.name;
    card.querySelector(".bg-overlay-remove").addEventListener("click", () => {
      batchOverlays = batchOverlays.filter((item) => item.id !== ov.id);
      renderBatchOverlayList();
      updateBatchNamePlaceholder();
      scheduleBatchPreviewUpdate();
    });
    const bind = (selector, valueSelector, key) => {
      const input = card.querySelector(selector);
      const label = card.querySelector(valueSelector);
      input.addEventListener("input", () => {
        ov[key] = Number(input.value);
        label.textContent = `${ov[key]}%`;
        scheduleBatchPreviewUpdate();
      });
    };
    bind(".ov-x", ".ov-x-val", "xPct");
    bind(".ov-y", ".ov-y-val", "yPct");
    bind(".ov-scale", ".ov-scale-val", "scalePct");
    batchOverlayList.appendChild(card);
  }
}

batchOverlayAddBtn.addEventListener("click", () => {
  batchOverlayFileInput.value = "";
  batchOverlayFileInput.click();
});

batchOverlayFileInput.addEventListener("change", async () => {
  const files = Array.from(batchOverlayFileInput.files || []);
  if (files.length === 0) return;
  for (const file of files) {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      batchOverlays.push({
        id: batchNextOverlayId++,
        name: file.name,
        dataUrl,
        xPct: 50,
        yPct: 50,
        scalePct: 50,
      });
    } catch (err) {
      setStatus(`Failed: ${err}`);
    }
  }
  renderBatchOverlayList();
  updateBatchNamePlaceholder();
  scheduleBatchPreviewUpdate();
});

// ---------------------------------------------------------------------
// Presets ("templates"): save the current look, restore it in one click
// ---------------------------------------------------------------------

const presetSelect = $("preset-select");
const presetApplyBtn = $("preset-apply-btn");
const presetSaveBtn = $("preset-save-btn");
const presetDeleteBtn = $("preset-delete-btn");
const presetHint = $("preset-hint");
const presetDialogOverlay = $("preset-dialog-overlay");
const presetDialogClose = $("preset-dialog-close");
const presetDialogCancel = $("preset-dialog-cancel");
const presetDialogSave = $("preset-dialog-save");
const presetNameInput = $("preset-name-input");
const presetOverwrite = $("preset-overwrite");

let presets = [];
let lastAppliedPresetId = null;

/**
 * Everything a preset stores. Kept as one flat object so the Rust side can
 * persist it verbatim without knowing any of these fields.
 */
function currentLook() {
  return {
    version: 1,
    mode: document.getElementById("panel-batch").hidden ? "single" : "batch",
    single: {
      backgroundHex: bgBackgroundHex,
      gradient: bgGradient,
      sizeKey: bgSizeKey,
      customWidth: bgCustomWidth,
      customHeight: bgCustomHeight,
      crop: bgCropToSubject,
      paddingPct: bgPaddingPct,
      insets: { ...bgInsets },
      brightness: bgBrightness,
      shadowEnabled: bgShadowEnabled,
      shadowPreset: bgShadowPreset,
      shadowOpacity: bgShadowOpacity,
      shadowAngle: bgShadowAngle,
      shadowDistance: bgShadowDistance,
      watermark: { ...bgWatermark },
      overlays: bgOverlays.map((ov) => ({
        name: ov.name,
        dataUrl: ov.dataUrl,
        xPct: ov.xPct,
        yPct: ov.yPct,
        scalePct: ov.scalePct,
      })),
    },
    batch: {
      backgroundHex: batchBackgroundHex,
      gradient: batchGradient,
      sizeKey: batchSizeSelect.value,
      customWidth: batchCustomWidthInput.value,
      customHeight: batchCustomHeightInput.value,
      paddingPct: Number(batchPaddingInput.value),
      insets: { ...batchInsets },
      brightness: Number(batchBrightnessInput.value),
      shadowEnabled: batchShadowEnable.checked,
      shadowPreset: batchShadowPreset,
      shadowOpacity: Number(batchShadowOpacityInput.value),
      shadowOffsetX: Number(batchShadowOffsetXInput.value),
      shadowOffsetY: Number(batchShadowOffsetYInput.value),
      shadowBlur: Number(batchShadowBlurInput.value),
      shadowSkew3d: Number(batchShadowSkew3dInput.value),
      shadowPersp3d: Number(batchShadowPersp3dInput.value),
      shadowTilt3d: Number(batchShadowTilt3dInput.value),
      shadowContact3d: Number(batchShadowContact3dInput.value),
      watermark: { ...batchWatermark },
      overlays: batchOverlays.map((ov) => ({
        name: ov.name,
        dataUrl: ov.dataUrl,
        xPct: ov.xPct,
        yPct: ov.yPct,
        scalePct: ov.scalePct,
      })),
    },
  };
}

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Restores a saved look into both panels (and the visible preview). */
function applyLook(look) {
  if (!look || typeof look !== "object") return;
  const single = look.single || {};
  const batchLook = look.batch || {};

  // --- single-image background editor ---
  bgBackgroundHex = single.backgroundHex ?? null;
  bgGradient = single.gradient ?? null;
  if (single.sizeKey) bgSizeKey = single.sizeKey;
  if (single.customWidth) bgCustomWidth = num(single.customWidth, bgCustomWidth);
  if (single.customHeight) bgCustomHeight = num(single.customHeight, bgCustomHeight);
  bgCropToSubject = Boolean(single.crop);
  bgPaddingPct = num(single.paddingPct, 0);
  bgInsets = {
    top: clampPct(single.insets?.top ?? 0),
    bottom: clampPct(single.insets?.bottom ?? 0),
    left: clampPct(single.insets?.left ?? 0),
    right: clampPct(single.insets?.right ?? 0),
  };
  bgBrightness = num(single.brightness, 0);
  bgShadowEnabled = Boolean(single.shadowEnabled);
  if (single.shadowPreset) bgShadowPreset = single.shadowPreset;
  bgShadowOpacity = num(single.shadowOpacity, 45);
  bgShadowAngle = num(single.shadowAngle, 0);
  bgShadowDistance = num(single.shadowDistance, 8);
  bgWatermark = { ...emptyWatermark(), ...(single.watermark || {}) };
  bgOverlays = (single.overlays || []).map((ov, i) => ({
    id: bgNextOverlayId++ + i,
    name: ov.name || `layer-${i + 1}.png`,
    dataUrl: ov.dataUrl,
    xPct: num(ov.xPct, 50),
    yPct: num(ov.yPct, 50),
    scalePct: num(ov.scalePct, 50),
  }));

  renderBgSizeControls();
  bgBrightnessInput.value = String(bgBrightness);
  bgBrightnessLabel.textContent = `${bgBrightness > 0 ? "+" : ""}${bgBrightness}%`;
  bgShadowEnable.checked = bgShadowEnabled;
  bgShadowControls.hidden = !bgShadowEnabled;
  for (const btn of bgShadowPresetsEl.querySelectorAll(".bg-shadow-preset")) {
    btn.classList.toggle("active", btn.dataset.preset === bgShadowPreset);
  }
  bgShadowOpacityInput.value = String(bgShadowOpacity);
  bgShadowOpacityLabel.textContent = `${bgShadowOpacity}%`;
  renderBgOverlayList();
  renderWatermark(bgWatermarkUI, bgWatermark);
  renderBgInsetControls();

  // --- batch panel ---
  batchBackgroundHex = batchLook.backgroundHex ?? null;
  batchGradient = batchLook.gradient ?? null;
  if (batchLook.sizeKey) batchSizeSelect.value = batchLook.sizeKey;
  if (batchLook.customWidth) batchCustomWidthInput.value = String(batchLook.customWidth);
  if (batchLook.customHeight) batchCustomHeightInput.value = String(batchLook.customHeight);
  batchPaddingInput.value = String(num(batchLook.paddingPct, 0));
  batchPaddingLabel.textContent = `${batchPaddingInput.value}%`;
  batchInsets = {
    top: clampPct(batchLook.insets?.top ?? 0),
    bottom: clampPct(batchLook.insets?.bottom ?? 0),
    left: clampPct(batchLook.insets?.left ?? 0),
    right: clampPct(batchLook.insets?.right ?? 0),
  };
  batchBrightnessInput.value = String(num(batchLook.brightness, 0));
  batchBrightnessLabel.textContent = `${batchBrightnessInput.value}%`;
  batchShadowEnable.checked = Boolean(batchLook.shadowEnabled);
  batchShadowControls.hidden = !batchShadowEnable.checked;
  if (batchLook.shadowPreset) batchShadowPreset = batchLook.shadowPreset;
  batchShadowOpacityInput.value = String(num(batchLook.shadowOpacity, 45));
  batchShadowOpacityLabel.textContent = `${batchShadowOpacityInput.value}%`;
  batchShadowOffsetXInput.value = String(num(batchLook.shadowOffsetX, 0));
  batchShadowOffsetXLabel.textContent = `${batchShadowOffsetXInput.value}%`;
  batchShadowOffsetYInput.value = String(num(batchLook.shadowOffsetY, 0));
  batchShadowOffsetYLabel.textContent = `${batchShadowOffsetYInput.value}%`;
  batchShadowBlurInput.value = String(num(batchLook.shadowBlur, 45));
  batchShadowBlurLabel.textContent = `${batchShadowBlurInput.value}%`;
  batchShadowSkew3dInput.value = String(num(batchLook.shadowSkew3d, -45));
  batchShadowSkew3dLabel.textContent = `${batchShadowSkew3dInput.value}%`;
  batchShadowPersp3dInput.value = String(num(batchLook.shadowPersp3d, 22));
  batchShadowPersp3dLabel.textContent = `${batchShadowPersp3dInput.value}%`;
  batchShadowTilt3dInput.value = String(num(batchLook.shadowTilt3d, 30));
  batchShadowTilt3dLabel.textContent = `${batchShadowTilt3dInput.value}%`;
  batchShadowContact3dInput.value = String(num(batchLook.shadowContact3d, 60));
  batchShadowContact3dLabel.textContent = `${batchShadowContact3dInput.value}%`;
  batchWatermark = { ...emptyWatermark(), ...(batchLook.watermark || {}) };
  batchOverlays = (batchLook.overlays || []).map((ov, i) => ({
    id: batchNextOverlayId++ + i,
    name: ov.name || `layer-${i + 1}.png`,
    dataUrl: ov.dataUrl,
    xPct: num(ov.xPct, 50),
    yPct: num(ov.yPct, 50),
    scalePct: num(ov.scalePct, 50),
  }));

  renderBatchSwatchSelection(batchBackgroundHex, batchGradient);
  renderBatchShadowPresetSelection(batchShadowPreset);
  batchShadow3dControls.hidden = batchShadowPreset !== "floor3d";
  batchShadowOpacityLabel.textContent = `${batchShadowOpacityInput.value}%`;
  batchShadowOffsetXLabel.textContent = `${batchShadowOffsetXInput.value}%`;
  batchShadowOffsetYLabel.textContent = `${batchShadowOffsetYInput.value}%`;
  batchShadowBlurLabel.textContent = `${batchShadowBlurInput.value}%`;
  batchShadowSkew3dLabel.textContent = `${batchShadowSkew3dInput.value}%`;
  batchShadowPersp3dLabel.textContent = `${batchShadowPersp3dInput.value}%`;
  batchShadowTilt3dLabel.textContent = `${batchShadowTilt3dInput.value}%`;
  batchShadowContact3dLabel.textContent = `${batchShadowContact3dInput.value}%`;
  renderBatchInsetControls();
  renderBatchOverlayList();
  renderWatermark(batchWatermarkUI, batchWatermark);
  batchCustomSizeRow.hidden = findSizePreset(batchSizeSelect.value).custom !== true;
  batchPaddingRow.hidden = findSizePreset(batchSizeSelect.value).key === "original";
  updateBatchNamePlaceholder();

  // Refresh whichever preview is on screen.
  if (!bgEditorOverlay.hidden) scheduleBgPreviewUpdate();
  if (batchPreviewLoaded) scheduleBatchPreviewUpdate();
}

/** Re-marks the batch swatch row for a restored background. */
function renderBatchSwatchSelection(hex, gradient) {
  const buttons = Array.from(batchSwatchesEl.querySelectorAll(".swatch"));
  for (const btn of buttons) btn.classList.remove("selected");
  if (!hex && !gradient) {
    buttons.find((b) => b.classList.contains("transparent-swatch"))?.classList.add("selected");
    return;
  }
  // Swatches are recreated without data attributes, so match on the visual
  // colour (or the first gradient swatch) instead.
  const target = gradient
    ? buttons.find((b) => b.classList.contains("gradient-swatch"))
    : buttons.find((b) => {
        const style = (b.style.background || "").toLowerCase();
        const rgb = hexToRgb(hex);
        return rgb ? style.includes(rgb) : false;
      });
  target?.classList.add("selected");
}

/** `#rrggbb` -> the `rgb(r, g, b)` form browsers report in inline styles. */
function hexToRgb(hex) {
  if (!hex) return null;
  const clean = String(hex).trim().replace("#", "");
  if (clean.length !== 6) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return null;
  return `rgb(${r}, ${g}, ${b})`;
}

function renderBatchShadowPresetSelection(preset) {
  for (const btn of batchShadowPresetsEl.querySelectorAll(".bg-shadow-preset")) {
    btn.classList.toggle("active", btn.dataset.preset === preset);
  }
}

function renderPresetSelect() {
  presetSelect.innerHTML = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = presets.length === 0 ? "— нет пресетов —" : "— none —";
  presetSelect.appendChild(none);
  for (const preset of presets) {
    const option = document.createElement("option");
    option.value = preset.id;
    option.textContent = preset.name;
    presetSelect.appendChild(option);
  }
  if (lastAppliedPresetId && presets.some((p) => p.id === lastAppliedPresetId)) {
    presetSelect.value = lastAppliedPresetId;
  }
  updatePresetButtons();
}

function updatePresetButtons() {
  const has = Boolean(presetSelect.value);
  presetApplyBtn.disabled = !has;
  presetDeleteBtn.disabled = !has;
  const current = presets.find((p) => p.id === presetSelect.value);
  presetHint.textContent = current
    ? `Applied: ${current.name}`
    : presets.length === 0
      ? "Save your look once, then bring it back with one click."
      : "";
}

async function refreshPresets(applyLast = false) {
  try {
    const payload = await invoke("list_presets");
    presets = payload.presets || [];
    lastAppliedPresetId = payload.lastApplied || null;
    renderPresetSelect();
    if (applyLast && lastAppliedPresetId) {
      const preset = presets.find((p) => p.id === lastAppliedPresetId);
      if (preset) applyLook(preset.data);
    }
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
}

presetSelect.addEventListener("change", updatePresetButtons);

presetApplyBtn.addEventListener("click", async () => {
  const preset = presets.find((p) => p.id === presetSelect.value);
  if (!preset) return;
  applyLook(preset.data);
  lastAppliedPresetId = preset.id;
  updatePresetButtons();
  showToast(`Preset "${preset.name}" applied`, { kind: "success" });
  try {
    await invoke("set_last_applied_preset", { id: preset.id });
  } catch {
    // Remembering the last preset is a nicety, not worth an error toast.
  }
});

presetDeleteBtn.addEventListener("click", async () => {
  const id = presetSelect.value;
  if (!id) return;
  const preset = presets.find((p) => p.id === id);
  if (!preset) return;
  if (!window.confirm(`Delete the preset "${preset.name}"?`)) return;
  try {
    const payload = await invoke("delete_preset", { id });
    presets = payload.presets || [];
    if (lastAppliedPresetId === id) lastAppliedPresetId = payload.lastApplied || null;
    renderPresetSelect();
    showToast(`Preset "${preset.name}" deleted`, { kind: "info" });
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
});

function openPresetDialog() {
  presetNameInput.value = presetSelect.value
    ? presets.find((p) => p.id === presetSelect.value)?.name || ""
    : "";
  presetDialogOverlay.hidden = false;
  presetNameInput.focus();
}

function closePresetDialog() {
  presetDialogOverlay.hidden = true;
}

presetSaveBtn.addEventListener("click", openPresetDialog);
presetDialogClose.addEventListener("click", closePresetDialog);
presetDialogCancel.addEventListener("click", closePresetDialog);
presetDialogOverlay.addEventListener("click", (e) => {
  if (e.target === presetDialogOverlay) closePresetDialog();
});

presetDialogSave.addEventListener("click", async () => {
  const name = presetNameInput.value.trim();
  if (!name) {
    presetNameInput.focus();
    return;
  }
  const existing = presets.find(
    (p) => p.name.toLowerCase() === name.toLowerCase() && presetOverwrite.checked,
  );
  try {
    const payload = await invoke("save_preset", {
      id: existing ? existing.id : null,
      name,
      data: currentLook(),
    });
    presets = payload.presets || [];
    lastAppliedPresetId = payload.lastApplied || null;
    closePresetDialog();
    renderPresetSelect();
    const saved = presets.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (saved) {
      presetSelect.value = saved.id;
      lastAppliedPresetId = saved.id;
      updatePresetButtons();
      await invoke("set_last_applied_preset", { id: saved.id }).catch(() => {});
    }
    showToast(`Preset "${name}" saved`, { kind: "success" });
  } catch (err) {
    setStatus(`Failed: ${err}`);
  }
});

// Everything is wired up: start the app.
init();

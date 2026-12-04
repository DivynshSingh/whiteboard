import React, { useRef, useEffect, useState } from 'react';
import {
  Camera,
  Point,
  ToolType,
  WhiteboardElement,
  StrokeElement,
  TextElement,
  User,
  RemoteStreamStroke,
  LaserTrail,
  ResizeHandle
} from '../types';
import {
  screenToCanvas,
  canvasToScreen,
  isPointInElement,
  getElementBounds,
  getSelectionBounds,
  getHandleAtPoint,
  getExpandedViewportBounds,
  translateElement,
  resizeShapeElement
} from '../utils/geometry';
import {
  renderGrid,
  renderElementsBatched,
  drawElement,
  drawSelectionBox,
  drawMarquee,
  drawRemoteStreamStrokes,
  drawRemoteCursors,
  drawLaserTrails
} from '../utils/renderer';
import { socketService } from '../services/socket';
import { generateId } from '../utils/id';

interface WhiteboardCanvasProps {
  roomId: string;
  currentUser: User;
  users: User[];
  currentTool: ToolType;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  fontSize: number;
  isBold: boolean;
  isItalic: boolean;
  camera: Camera;
  onCameraChange: (camera: Camera) => void;
  elements: WhiteboardElement[];
  selectedIds: Set<string>;
  onSelectElements: (ids: Set<string>) => void;
  onAddElement: (element: WhiteboardElement) => void;
  onUpdateElements: (elements: WhiteboardElement[], commit?: boolean) => void;
  onCommitHistory: () => void;
  onDeleteElements: (ids: string[]) => void;
  remoteStreams: Map<string, RemoteStreamStroke>;
  laserTrails: Map<string, LaserTrail[]>;
  onAddLaserPoint: (trailId: string, point: Point) => void;
}

interface OffscreenCache {
  canvas: HTMLCanvasElement;
  camera: Camera;
  viewportW: number;
  viewportH: number;
  dpr: number;
  elementsRef: WhiteboardElement[];
  hiddenKey: string;
  drawnCount: number;
}

function getCanvasCursor(
  isPanning: boolean,
  isSpacePressed: boolean,
  isPointerDown: boolean,
  currentTool: ToolType,
  activeHandle: ResizeHandle | null
): string {
  if (isPanning || isSpacePressed || currentTool === 'pan') {
    return isPointerDown || isPanning ? 'cursor-grabbing-custom' : 'cursor-grab-custom';
  }

  if (currentTool === 'select') {
    return activeHandle ? 'cursor-nwse-resize' : 'cursor-default';
  }

  if (currentTool === 'text') return 'cursor-text';
  if (currentTool === 'eraser') return 'cursor-pointer';

  return 'cursor-crosshair-custom';
}

function syncCanvasResolution(canvas: HTMLCanvasElement, w: number, h: number, dpr: number) {
  const targetW = Math.max(1, Math.round(w * dpr));
  const targetH = Math.max(1, Math.round(h * dpr));

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
}

function blitResampledCache(
  ctx: CanvasRenderingContext2D,
  cacheCanvas: HTMLCanvasElement,
  srcXCss: number,
  srcYCss: number,
  srcWCss: number,
  srcHCss: number,
  cacheW: number,
  cacheH: number,
  cacheDpr: number,
  viewW: number,
  viewH: number,
  dpr: number,
  smooth: boolean
) {
  const clampLeft = Math.max(0, srcXCss);
  const clampTop = Math.max(0, srcYCss);
  const clampRight = Math.min(cacheW, srcXCss + srcWCss);
  const clampBottom = Math.min(cacheH, srcYCss + srcHCss);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = smooth;
  ctx.imageSmoothingQuality = 'high';

  if (clampLeft > srcXCss || clampTop > srcYCss || clampRight < srcXCss + srcWCss || clampBottom < srcYCss + srcHCss) {
    ctx.fillStyle = '#F4F1EA';
    ctx.fillRect(0, 0, viewW, viewH);
  }

  if (clampRight > clampLeft && clampBottom > clampTop) {
    const dstX = ((clampLeft - srcXCss) / srcWCss) * viewW;
    const dstY = ((clampTop - srcYCss) / srcHCss) * viewH;
    const dstW = ((clampRight - clampLeft) / srcWCss) * viewW;
    const dstH = ((clampBottom - clampTop) / srcHCss) * viewH;

    ctx.drawImage(
      cacheCanvas,
      clampLeft * cacheDpr,
      clampTop * cacheDpr,
      (clampRight - clampLeft) * cacheDpr,
      (clampBottom - clampTop) * cacheDpr,
      dstX,
      dstY,
      dstW,
      dstH
    );
  }

  ctx.restore();
}

export const WhiteboardCanvas: React.FC<WhiteboardCanvasProps> = ({
  roomId,
  currentUser,
  users,
  currentTool,
  strokeColor,
  fillColor,
  strokeWidth,
  strokeStyle,
  fontSize,
  isBold,
  isItalic,
  camera,
  onCameraChange,
  elements,
  selectedIds,
  onSelectElements,
  onAddElement,
  onUpdateElements,
  onCommitHistory,
  onDeleteElements,
  remoteStreams,
  laserTrails,
  onAddLaserPoint
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenCacheRef = useRef<OffscreenCache | null>(null);

  const cameraRef = useRef(camera);
  const animCameraRef = useRef<Camera>(camera);
  const zoomAnchorRef = useRef<{ sx: number; sy: number; direct: boolean; ts: number } | null>(null);
  const panModeRef = useRef<{ direct: boolean; ease: number; ts: number } | null>(null);
  const lastStaticDrawRef = useRef<{
    camera: Camera;
    elements: WhiteboardElement[];
    hiddenKey: string;
    w: number;
    h: number;
  } | null>(null);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  // Pointer, pinch, laser & drag snapshots
  const activePointersRef = useRef<Map<number, Point>>(new Map());
  const pinchRef = useRef<{ dist: number; mid: Point } | null>(null);
  const activeLaserIdRef = useRef<string | null>(null);
  const dragOriginRef = useRef<Map<string, WhiteboardElement>>(new Map());
  const didTransformRef = useRef(false);

  const [viewportTick, setViewportTick] = useState(0);
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [isTransforming, setIsTransforming] = useState(false);
  const [startPoint, setStartPoint] = useState<Point | null>(null);
  const [currentPoint, setCurrentPoint] = useState<Point | null>(null);
  const [activeHandle, setActiveHandle] = useState<ResizeHandle | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState<Point | null>(null);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [currentDrawing, setCurrentDrawing] = useState<WhiteboardElement | null>(null);
  const [editingText, setEditingText] = useState<{
    id?: string;
    x: number;
    y: number;
    text: string;
    color: string;
    fontSize: number;
  } | null>(null);

  // Trigger redraw when container size changes
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => {
      setViewportTick((t) => t + 1);
    });
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  // Spacebar pan & Delete shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        setIsSpacePressed(true);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size > 0) {
        e.preventDefault();
        onDeleteElements(Array.from(selectedIds));
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePressed(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [selectedIds, onDeleteElements]);

  // Non-passive wheel listener: blocks browser horizontal swipe-back & page pinch-zoom
  useEffect(() => {
    const canvas = staticCanvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();

      const cam = cameraRef.current;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (e.ctrlKey || e.metaKey) {
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        const factor = Math.exp(-dy * 0.0028);
        const newZoom = Math.max(0.1, Math.min(5, cam.zoom * factor));

        zoomAnchorRef.current = {
          sx,
          sy,
          direct: Math.abs(dy) < 20,
          ts: performance.now()
        };

        onCameraChange({
          x: sx - (sx - cam.x) * (newZoom / cam.zoom),
          y: sy - (sy - cam.y) * (newZoom / cam.zoom),
          zoom: newZoom
        });
      } else {
        const dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        const isFineTrackpad = Math.abs(dx) < 12 && Math.abs(dy) < 12;

        panModeRef.current = {
          direct: false,
          ease: isFineTrackpad ? 0.55 : 0.34,
          ts: performance.now()
        };

        onCameraChange({
          ...cam,
          x: cam.x - dx,
          y: cam.y - dy
        });
      }
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [onCameraChange]);

  // Coordinated dirty rendering + tiered zoom caching (<=50% interval, >50% high-quality GPU resampling)
  useEffect(() => {
    let animId: number | null = null;
    let zoomSettleTimer: ReturnType<typeof setTimeout> | null = null;

    const hiddenIds = new Set<string>();
    if (editingText?.id) hiddenIds.add(editingText.id);
    if (isTransforming) {
      selectedIds.forEach((id) => hiddenIds.add(id));
    }

    const hiddenKey = `${editingText?.id || ''}|${
      isTransforming ? Array.from(selectedIds).join(',') : ''
    }`;

    const drawStaticFrame = (renderCam: Camera, forceCrispRebuild: boolean) => {
      const canvas = staticCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) return;

      // Dirty check: skip static layer work if camera, elements, hidden items, and size are unchanged
      const lastDrawn = lastStaticDrawRef.current;
      if (
        !forceCrispRebuild &&
        lastDrawn &&
        lastDrawn.elements === elements &&
        lastDrawn.hiddenKey === hiddenKey &&
        lastDrawn.w === w &&
        lastDrawn.h === h &&
        lastDrawn.camera.x === renderCam.x &&
        lastDrawn.camera.y === renderCam.y &&
        lastDrawn.camera.zoom === renderCam.zoom
      ) {
        return;
      }

      syncCanvasResolution(canvas, w, h, dpr);

      const cache = offscreenCacheRef.current;
      const sameScene =
        cache !== null &&
        cache.elementsRef === elements &&
        cache.hiddenKey === hiddenKey &&
        cache.viewportW === w &&
        cache.viewportH === h;

      // 1. Pan cache hit inside the 150% overscan margin -> 1 single GPU blit (with sub-pixel resampling during motion)
      if (
        !forceCrispRebuild &&
        sameScene &&
        cache.camera.zoom === renderCam.zoom &&
        Math.abs(renderCam.x - cache.camera.x) <= w * 0.25 &&
        Math.abs(renderCam.y - cache.camera.y) <= h * 0.25
      ) {
        const srcX = (0.25 * w + (cache.camera.x - renderCam.x)) * cache.dpr;
        const srcY = (0.25 * h + (cache.camera.y - renderCam.y)) * cache.dpr;
        const hasFractionalShift =
          Math.abs(srcX - Math.round(srcX)) > 0.02 ||
          Math.abs(srcY - Math.round(srcY)) > 0.02;

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.imageSmoothingEnabled = hasFractionalShift;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(cache.canvas, srcX, srcY, w * cache.dpr, h * cache.dpr, 0, 0, w, h);
        ctx.restore();

        lastStaticDrawRef.current = {
          camera: { ...renderCam },
          elements,
          hiddenKey,
          w,
          h
        };
        return;
      }

      // 2. Active zoom resampling / interval strategy
      if (!forceCrispRebuild && sameScene && cache.camera.zoom !== renderCam.zoom) {
        const scaleRatio = cache.camera.zoom / renderCam.zoom;
        const offCamX = cache.camera.x + w * 0.25;
        const offCamY = cache.camera.y + h * 0.25;

        const srcXCss = (-renderCam.x / renderCam.zoom) * cache.camera.zoom + offCamX;
        const srcYCss = (-renderCam.y / renderCam.zoom) * cache.camera.zoom + offCamY;
        const srcWCss = w * scaleRatio;
        const srcHCss = h * scaleRatio;

        const fitsInsideCache =
          srcXCss >= 0 &&
          srcYCss >= 0 &&
          srcXCss + srcWCss <= w * 1.5 &&
          srcYCss + srcHCss <= h * 1.5;

        const isLowZoomTier = renderCam.zoom <= 0.5;
        const intervalZoom = Math.max(0.1, Math.round(renderCam.zoom * 20) / 20);

        // > 50%: pure high-quality GPU resampling (refresh only if out of bounds or >2.2x magnified)
        // 10% - 50%: interval rendering at 5% zoom steps (with resampling between intervals)
        const canResampleFromCache = isLowZoomTier
          ? fitsInsideCache && cache.camera.zoom === intervalZoom
          : fitsInsideCache && renderCam.zoom / cache.camera.zoom <= 2.2;

        if (canResampleFromCache) {
          blitResampledCache(
            ctx,
            cache.canvas,
            srcXCss,
            srcYCss,
            srcWCss,
            srcHCss,
            w * 1.5,
            h * 1.5,
            cache.dpr,
            w,
            h,
            dpr,
            true
          );

          lastStaticDrawRef.current = {
            camera: { ...renderCam },
            elements,
            hiddenKey,
            w,
            h
          };

          if (zoomSettleTimer) clearTimeout(zoomSettleTimer);
          zoomSettleTimer = setTimeout(() => {
            drawStaticFrame(animCameraRef.current, true);
          }, 110);
          return;
        }
      }

      if (zoomSettleTimer) {
        clearTimeout(zoomSettleTimer);
        zoomSettleTimer = null;
      }

      // 3. Rebuild offscreen cache:
      // For <= 50% active zoom, quantize cache rasterization to 5% intervals; otherwise exact zoom
      const isQuantizedInterval = !forceCrispRebuild && renderCam.zoom <= 0.5 && sameScene && cache.camera.zoom !== renderCam.zoom;
      const cacheZoom = isQuantizedInterval
        ? Math.max(0.1, Math.round(renderCam.zoom * 20) / 20)
        : renderCam.zoom;

      const anchor =
        zoomAnchorRef.current && performance.now() - zoomAnchorRef.current.ts < 120
          ? zoomAnchorRef.current
          : { sx: w / 2, sy: h / 2 };

      const cacheCam: Camera =
        cacheZoom === renderCam.zoom
          ? { ...renderCam }
          : {
              x: anchor.sx - ((anchor.sx - renderCam.x) / renderCam.zoom) * cacheZoom,
              y: anchor.sy - ((anchor.sy - renderCam.y) / renderCam.zoom) * cacheZoom,
              zoom: cacheZoom
            };

      const offW = w * 1.5;
      const offH = h * 1.5;
      const maxDim = 4096;
      const effDpr = Math.min(dpr, maxDim / Math.max(offW, offH));

      const offCanvas = cache?.canvas || document.createElement('canvas');
      syncCanvasResolution(offCanvas, offW, offH, effDpr);

      const offCtx = offCanvas.getContext('2d');
      if (!offCtx) return;

      const offCamera: Camera = {
        x: cacheCam.x + w * 0.25,
        y: cacheCam.y + h * 0.25,
        zoom: cacheCam.zoom
      };

      const cullBounds = getExpandedViewportBounds(w, h, cacheCam, 1.5);

      offCtx.save();
      offCtx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
      renderGrid(offCtx, offW, offH, offCamera);

      offCtx.save();
      offCtx.translate(offCamera.x, offCamera.y);
      offCtx.scale(offCamera.zoom, offCamera.zoom);

      const drawnCount = renderElementsBatched(
        offCtx,
        elements,
        cacheCam.zoom,
        cullBounds,
        hiddenIds
      );

      offCtx.restore();
      offCtx.restore();

      offscreenCacheRef.current = {
        canvas: offCanvas,
        camera: cacheCam,
        viewportW: w,
        viewportH: h,
        dpr: effDpr,
        elementsRef: elements,
        hiddenKey,
        drawnCount
      };

      // Blit from newly built offscreen cache (resampling if quantized to 5% interval)
      const scaleRatio = cacheCam.zoom / renderCam.zoom;
      const srcXCss = (-renderCam.x / renderCam.zoom) * cacheCam.zoom + cacheCam.x + w * 0.25;
      const srcYCss = (-renderCam.y / renderCam.zoom) * cacheCam.zoom + cacheCam.y + h * 0.25;

      blitResampledCache(
        ctx,
        offCanvas,
        srcXCss,
        srcYCss,
        w * scaleRatio,
        h * scaleRatio,
        offW,
        offH,
        effDpr,
        w,
        h,
        dpr,
        scaleRatio !== 1
      );

      lastStaticDrawRef.current = {
        camera: { ...renderCam },
        elements,
        hiddenKey,
        w,
        h
      };

      if (isQuantizedInterval || (!forceCrispRebuild && renderCam.zoom !== cacheCam.zoom)) {
        zoomSettleTimer = setTimeout(() => {
          drawStaticFrame(animCameraRef.current, true);
        }, 110);
      }
    };

    const drawOverlayFrame = (renderCam: Camera) => {
      const canvas = overlayCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) return;

      syncCanvasResolution(canvas, w, h, dpr);

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      ctx.translate(renderCam.x, renderCam.y);
      ctx.scale(renderCam.zoom, renderCam.zoom);

      if (isTransforming && selectedIds.size > 0) {
        const cullBounds = getExpandedViewportBounds(w, h, renderCam, 1.5);
        const activeSelected = elements.filter(
          (el) => selectedIds.has(el.id) && el.id !== editingText?.id
        );
        renderElementsBatched(ctx, activeSelected, renderCam.zoom, cullBounds);
      }

      if (currentDrawing) {
        drawElement(ctx, currentDrawing, renderCam.zoom);
      }

      drawRemoteStreamStrokes(ctx, remoteStreams, renderCam.zoom);

      if (selectedIds.size > 0) {
        const selected = elements.filter((el) => selectedIds.has(el.id));
        drawSelectionBox(ctx, selected, renderCam);
      }

      const isMarqueeSelecting =
        currentTool === 'select' &&
        isPointerDown &&
        !activeHandle &&
        dragOriginRef.current.size === 0 &&
        startPoint &&
        currentPoint;

      if (isMarqueeSelecting) {
        drawMarquee(ctx, startPoint, currentPoint, renderCam);
      }

      drawLaserTrails(ctx, laserTrails, Date.now());
      drawRemoteCursors(ctx, users, currentUser.id, renderCam);

      ctx.restore();
    };

    const stepFrame = () => {
      const now = performance.now();
      const currentAnim = animCameraRef.current;

      const freshZoomAnchor =
        zoomAnchorRef.current && now - zoomAnchorRef.current.ts < 120
          ? zoomAnchorRef.current
          : null;
      const freshPanMode =
        panModeRef.current && now - panModeRef.current.ts < 120
          ? panModeRef.current
          : null;

      const isZoomDifferent = Math.abs(currentAnim.zoom - camera.zoom) > 0.0008;
      const isPanDifferent =
        Math.abs(currentAnim.x - camera.x) > 0.35 ||
        Math.abs(currentAnim.y - camera.y) > 0.35;

      const isDirect = Boolean(freshZoomAnchor?.direct || freshPanMode?.direct);

      if (!isDirect && (isZoomDifferent || isPanDifferent)) {
        const canvas = staticCanvasRef.current;
        const w = canvas?.clientWidth || window.innerWidth;
        const h = canvas?.clientHeight || window.innerHeight;

        if (isZoomDifferent && freshZoomAnchor) {
          // Cursor-anchored zoom interpolation
          const { sx, sy } = freshZoomAnchor;
          const wx = (sx - camera.x) / camera.zoom;
          const wy = (sy - camera.y) / camera.zoom;
          const diff = camera.zoom - currentAnim.zoom;
          const nextZoom = Math.abs(diff) < 0.0015 ? camera.zoom : currentAnim.zoom + diff * 0.38;

          animCameraRef.current = {
            x: sx - wx * nextZoom,
            y: sy - wy * nextZoom,
            zoom: nextZoom
          };
        } else if (isZoomDifferent) {
          // Unanchored zoom + pan (e.g., Reset View or Navbar +/-): interpolate world center + zoom
          const ease = 0.34;
          const curWorldCX = (w / 2 - currentAnim.x) / currentAnim.zoom;
          const curWorldCY = (h / 2 - currentAnim.y) / currentAnim.zoom;
          const dstWorldCX = (w / 2 - camera.x) / camera.zoom;
          const dstWorldCY = (h / 2 - camera.y) / camera.zoom;

          const zoomDiff = camera.zoom - currentAnim.zoom;
          const nextZoom = Math.abs(zoomDiff) < 0.0015 ? camera.zoom : currentAnim.zoom + zoomDiff * ease;
          const nextWCX = curWorldCX + (dstWorldCX - curWorldCX) * ease;
          const nextWCY = curWorldCY + (dstWorldCY - curWorldCY) * ease;

          animCameraRef.current = {
            x: nextZoom === camera.zoom && Math.abs(dstWorldCX - curWorldCX) < 1 ? camera.x : w / 2 - nextWCX * nextZoom,
            y: nextZoom === camera.zoom && Math.abs(dstWorldCY - curWorldCY) < 1 ? camera.y : h / 2 - nextWCY * nextZoom,
            zoom: nextZoom
          };
        } else {
          // Translation-only interpolation (wheel pan, Reposition F, etc.)
          const ease = freshPanMode?.ease ?? 0.3;
          const dx = camera.x - currentAnim.x;
          const dy = camera.y - currentAnim.y;

          animCameraRef.current = {
            x: Math.abs(dx) < 0.5 ? camera.x : currentAnim.x + dx * ease,
            y: Math.abs(dy) < 0.5 ? camera.y : currentAnim.y + dy * ease,
            zoom: camera.zoom
          };
        }
      } else {
        animCameraRef.current = { ...camera };
      }

      drawStaticFrame(animCameraRef.current, false);
      drawOverlayFrame(animCameraRef.current);

      const stillAnimatingCamera =
        !isDirect &&
        (Math.abs(animCameraRef.current.zoom - camera.zoom) > 0.0008 ||
          Math.abs(animCameraRef.current.x - camera.x) > 0.35 ||
          Math.abs(animCameraRef.current.y - camera.y) > 0.35);

      if (stillAnimatingCamera || laserTrails.size > 0) {
        animId = requestAnimationFrame(stepFrame);
      }
    };

    stepFrame();

    return () => {
      if (animId !== null) cancelAnimationFrame(animId);
      if (zoomSettleTimer) clearTimeout(zoomSettleTimer);
    };
  }, [
    camera,
    elements,
    isTransforming,
    currentDrawing,
    remoteStreams,
    selectedIds,
    currentTool,
    isPointerDown,
    activeHandle,
    startPoint,
    currentPoint,
    laserTrails,
    users,
    currentUser.id,
    editingText?.id,
    viewportTick
  ]);

  const commitEditingText = () => {
    if (!editingText) return;

    const trimmed = editingText.text.trim();

    if (editingText.id) {
      if (!trimmed) {
        onDeleteElements([editingText.id]);
      } else {
        const updated = elements.map((el) =>
          el.id === editingText.id && el.type === 'text'
            ? { ...el, text: editingText.text, updatedAt: Date.now() }
            : el
        );
        onUpdateElements(updated, true);
      }
    } else if (trimmed) {
      const newEl: TextElement = {
        id: generateId(),
        creatorId: currentUser.id,
        type: 'text',
        x: editingText.x,
        y: editingText.y,
        text: editingText.text,
        fontSize: editingText.fontSize,
        fontFamily: '"Space Grotesk", sans-serif',
        color: editingText.color,
        bold: isBold,
        italic: isItalic,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      onAddElement(newEl);
      socketService.emitDrawElement(roomId, newEl);
    }

    setEditingText(null);
  };

  const getPinchState = () => {
    const pts = Array.from(activePointersRef.current.values());
    if (pts.length < 2) return null;

    const [a, b] = pts;

    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (editingText) {
      commitEditingText();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    activePointersRef.current.set(e.pointerId, { x: sx, y: sy });

    if (activePointersRef.current.size === 2) {
      pinchRef.current = getPinchState();
      setIsPointerDown(false);
      setIsTransforming(false);
      setCurrentDrawing(null);
      setIsPanning(false);
      activeLaserIdRef.current = null;
      return;
    }

    const canvasPt = screenToCanvas(sx, sy, camera);

    if (isSpacePressed || e.button === 1 || currentTool === 'pan') {
      setIsPanning(true);
      setPanStart({ x: sx - camera.x, y: sy - camera.y });
      return;
    }

    if (e.button !== 0) return;

    setIsPointerDown(true);
    setStartPoint(canvasPt);
    setCurrentPoint(canvasPt);
    socketService.emitCursor(roomId, canvasPt);

    if (currentTool === 'laser') {
      const trailId = generateId();
      activeLaserIdRef.current = trailId;
      onAddLaserPoint(trailId, canvasPt);
      socketService.emitLaser(roomId, trailId, canvasPt);
      return;
    }

    if (currentTool === 'eraser') {
      const hit = [...elements].reverse().find((el) => isPointInElement(canvasPt, el));
      if (hit) onDeleteElements([hit.id]);
      return;
    }

    if (currentTool === 'text') {
      setEditingText({
        x: canvasPt.x,
        y: canvasPt.y,
        text: '',
        color: strokeColor,
        fontSize
      });
      return;
    }

    if (currentTool === 'select') {
      const selectedEls = elements.filter((el) => selectedIds.has(el.id));
      const bbox = getSelectionBounds(selectedEls);
      const handle = bbox ? getHandleAtPoint(canvasPt, bbox, camera.zoom) : null;

      if (handle) {
        setActiveHandle(handle);
        dragOriginRef.current = new Map(selectedEls.map((el) => [el.id, el]));
        didTransformRef.current = false;
        return;
      }

      const hit = [...elements].reverse().find((el) => isPointInElement(canvasPt, el));

      if (hit) {
        const nextIds = new Set(e.shiftKey ? selectedIds : selectedIds.has(hit.id) ? selectedIds : [hit.id]);

        if (e.shiftKey) {
          if (nextIds.has(hit.id)) nextIds.delete(hit.id);
          else nextIds.add(hit.id);
        }

        onSelectElements(nextIds);
        dragOriginRef.current = new Map(
          elements.filter((el) => nextIds.has(el.id)).map((el) => [el.id, el])
        );
        didTransformRef.current = false;
      } else {
        if (!e.shiftKey) onSelectElements(new Set());
        dragOriginRef.current = new Map();
      }

      return;
    }

    if (currentTool === 'pen' || currentTool === 'highlighter') {
      const strokeId = generateId();
      const isHighlighter = currentTool === 'highlighter';
      const width = isHighlighter ? strokeWidth * 3 : strokeWidth;

      const stroke: StrokeElement = {
        id: strokeId,
        creatorId: currentUser.id,
        type: 'stroke',
        points: [canvasPt],
        color: strokeColor,
        width,
        opacity: isHighlighter ? 0.4 : 1,
        isHighlighter,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      setCurrentDrawing(stroke);
      socketService.emitDrawStream(roomId, strokeId, canvasPt, strokeColor, width, isHighlighter);
      return;
    }

    if (currentTool === 'rectangle' || currentTool === 'ellipse') {
      setCurrentDrawing({
        id: generateId(),
        creatorId: currentUser.id,
        type: currentTool,
        x: canvasPt.x,
        y: canvasPt.y,
        width: 0,
        height: 0,
        color: strokeColor,
        fill: fillColor,
        strokeWidth,
        strokeStyle,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
      return;
    }

    if (currentTool === 'line' || currentTool === 'arrow') {
      setCurrentDrawing({
        id: generateId(),
        creatorId: currentUser.id,
        type: currentTool,
        x1: canvasPt.x,
        y1: canvasPt.y,
        x2: canvasPt.x,
        y2: canvasPt.y,
        color: strokeColor,
        strokeWidth,
        strokeStyle,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: sx, y: sy });
    }

    if (activePointersRef.current.size === 2 && pinchRef.current) {
      const next = getPinchState();

      if (next && pinchRef.current.dist > 0) {
        const cam = cameraRef.current;
        const scale = next.dist / pinchRef.current.dist;
        const newZoom = Math.max(0.1, Math.min(5, cam.zoom * scale));
        const dxMid = next.mid.x - pinchRef.current.mid.x;
        const dyMid = next.mid.y - pinchRef.current.mid.y;

        onCameraChange({
          x: next.mid.x - (pinchRef.current.mid.x - cam.x) * (newZoom / cam.zoom) + dxMid,
          y: next.mid.y - (pinchRef.current.mid.y - cam.y) * (newZoom / cam.zoom) + dyMid,
          zoom: newZoom
        });

        zoomAnchorRef.current = {
          sx: next.mid.x,
          sy: next.mid.y,
          direct: true,
          ts: performance.now()
        };

        panModeRef.current = {
          direct: true,
          ease: 1,
          ts: performance.now()
        };

        pinchRef.current = next;
      }

      return;
    }

    const canvasPt = screenToCanvas(sx, sy, camera);

    if (isPanning && panStart) {
      panModeRef.current = {
        direct: true,
        ease: 1,
        ts: performance.now()
      };
      onCameraChange({ ...camera, x: sx - panStart.x, y: sy - panStart.y });
      return;
    }

    socketService.emitCursor(roomId, canvasPt);

    if (currentTool === 'laser' && isPointerDown && activeLaserIdRef.current) {
      onAddLaserPoint(activeLaserIdRef.current, canvasPt);
      socketService.emitLaser(roomId, activeLaserIdRef.current, canvasPt);
      return;
    }

    if (currentTool === 'eraser' && isPointerDown) {
      const hit = [...elements].reverse().find((el) => isPointInElement(canvasPt, el));
      if (hit) onDeleteElements([hit.id]);
      return;
    }

    if (!isPointerDown || !startPoint) return;

    setCurrentPoint(canvasPt);
    const dx = canvasPt.x - startPoint.x;
    const dy = canvasPt.y - startPoint.y;

    // Move selected elements cleanly while isolating them onto overlayCanvas
    if (currentTool === 'select' && dragOriginRef.current.size > 0 && !activeHandle) {
      if (!didTransformRef.current) {
        didTransformRef.current = true;
        setIsTransforming(true);
      }

      const updated = elements.map((el) => {
        const orig = dragOriginRef.current.get(el.id);
        return orig ? translateElement(orig, dx, dy) : el;
      });

      onUpdateElements(updated);
      return;
    }

    // Resize selected shapes while isolating them onto overlayCanvas
    if (currentTool === 'select' && activeHandle && dragOriginRef.current.size > 0) {
      if (!didTransformRef.current) {
        didTransformRef.current = true;
        setIsTransforming(true);
      }

      const updated = elements.map((el) => {
        const orig = dragOriginRef.current.get(el.id);
        if (!orig || (orig.type !== 'rectangle' && orig.type !== 'ellipse')) {
          return el;
        }
        return resizeShapeElement(orig, activeHandle, canvasPt);
      });

      onUpdateElements(updated);
      return;
    }

    if (currentDrawing?.type === 'stroke') {
      const updated = {
        ...currentDrawing,
        points: [...currentDrawing.points, canvasPt],
        updatedAt: Date.now()
      };

      setCurrentDrawing(updated);
      socketService.emitDrawStream(
        roomId,
        updated.id,
        canvasPt,
        updated.color,
        updated.width,
        updated.isHighlighter
      );
    } else if (currentDrawing && (currentDrawing.type === 'rectangle' || currentDrawing.type === 'ellipse')) {
      setCurrentDrawing({
        ...currentDrawing,
        width: canvasPt.x - currentDrawing.x,
        height: canvasPt.y - currentDrawing.y,
        updatedAt: Date.now()
      });
    } else if (currentDrawing && (currentDrawing.type === 'line' || currentDrawing.type === 'arrow')) {
      setCurrentDrawing({
        ...currentDrawing,
        x2: canvasPt.x,
        y2: canvasPt.y,
        updatedAt: Date.now()
      });
    }
  };

  const commitDrawing = (drawing: WhiteboardElement) => {
    let finalEl = drawing;

    if (finalEl.type === 'rectangle' || finalEl.type === 'ellipse') {
      const x = finalEl.width < 0 ? finalEl.x + finalEl.width : finalEl.x;
      const y = finalEl.height < 0 ? finalEl.y + finalEl.height : finalEl.y;
      const width = Math.abs(finalEl.width);
      const height = Math.abs(finalEl.height);

      if (width < 3 && height < 3) {
        return;
      }

      finalEl = { ...finalEl, x, y, width, height };
    }

    if (finalEl.type === 'stroke') {
      socketService.emitDrawStreamEnd(roomId, finalEl);
    } else {
      socketService.emitDrawElement(roomId, finalEl);
    }

    onAddElement(finalEl);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);

    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    if (activeLaserIdRef.current) {
      socketService.emitLaser(roomId, activeLaserIdRef.current, null);
      activeLaserIdRef.current = null;
    }

    if (isPanning) {
      setIsPanning(false);
      setPanStart(null);
      return;
    }

    if (!isPointerDown) return;

    setIsPointerDown(false);
    setActiveHandle(null);

    if (didTransformRef.current) {
      didTransformRef.current = false;
      setIsTransforming(false);
      onCommitHistory();
    }

    dragOriginRef.current = new Map();

    if (currentTool === 'select' && startPoint && currentPoint && !activeHandle) {
      const minX = Math.min(startPoint.x, currentPoint.x);
      const maxX = Math.max(startPoint.x, currentPoint.x);
      const minY = Math.min(startPoint.y, currentPoint.y);
      const maxY = Math.max(startPoint.y, currentPoint.y);

      if (Math.abs(maxX - minX) > 5 || Math.abs(maxY - minY) > 5) {
        const enclosed = new Set<string>();

        for (const el of elements) {
          const b = getElementBounds(el);
          if (b.x >= minX && b.x + b.width <= maxX && b.y >= minY && b.y + b.height <= maxY) {
            enclosed.add(el.id);
          }
        }

        onSelectElements(enclosed);
      }
    }

    if (currentDrawing) {
      commitDrawing(currentDrawing);
      setCurrentDrawing(null);
    }

    setStartPoint(null);
    setCurrentPoint(null);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const canvasPt = screenToCanvas(e.clientX - rect.left, e.clientY - rect.top, camera);
    const hit = [...elements].reverse().find((el) => el.type === 'text' && isPointInElement(canvasPt, el));

    if (hit && hit.type === 'text') {
      setEditingText({
        id: hit.id,
        x: hit.x,
        y: hit.y,
        text: hit.text,
        color: hit.color,
        fontSize: hit.fontSize
      });
    }
  };

  const cursorClass = getCanvasCursor(
    isPanning,
    isSpacePressed,
    isPointerDown,
    currentTool,
    activeHandle
  );

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none touch-none"
      style={{ touchAction: 'none' }}
    >
      {/* Static Scene Layer (150% offscreen cached background + grid + static elements) */}
      <canvas
        ref={staticCanvasRef}
        className={`w-full h-full block ${cursorClass}`}
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      />

      {/* Dynamic Overlay Layer (active strokes, dragged items, cursors, laser trails) */}
      <canvas
        ref={overlayCanvasRef}
        className="absolute inset-0 w-full h-full block pointer-events-none"
      />

      {editingText && (
        <div
          className="absolute z-30 bg-white border-2 border-[#181816] riso-shadow-sm p-1.5 min-w-[9rem]"
          style={{
            left: `${canvasToScreen(editingText.x, editingText.y, camera).x}px`,
            top: `${canvasToScreen(editingText.x, editingText.y, camera).y}px`
          }}
        >
          <textarea
            autoFocus
            value={editingText.text}
            onChange={(e) => setEditingText({ ...editingText, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) commitEditingText();
              if (e.key === 'Escape') setEditingText(null);
            }}
            className="w-full bg-transparent resize-none border-none outline-none text-[#181816]"
            style={{
              fontSize: `${editingText.fontSize * camera.zoom}px`,
              color: editingText.color,
              fontWeight: isBold ? 'bold' : 'normal',
              fontStyle: isItalic ? 'italic' : 'normal'
            }}
            rows={Math.max(editingText.text.split('\n').length, 1)}
            placeholder="Type text..."
          />

          <div className="flex justify-end items-center gap-2 mt-1 font-mono-riso text-[0.65rem]">
            <span className="text-[#6B675E]">CTRL+ENTER</span>
            <button
              onClick={commitEditingText}
              className="px-2 py-0.5 bg-[#E33E2B] text-white border border-[#181816] font-bold"
            >
              DONE
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

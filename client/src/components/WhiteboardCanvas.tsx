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
  translateElement,
  resizeShapeElement
} from '../utils/geometry';
import {
  renderGrid,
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef(camera);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  // Pointer, pinch, laser & drag snapshots
  const activePointersRef = useRef<Map<number, Point>>(new Map());
  const pinchRef = useRef<{ dist: number; mid: Point } | null>(null);
  const activeLaserIdRef = useRef<string | null>(null);
  const dragOriginRef = useRef<Map<string, WhiteboardElement>>(new Map());
  const didTransformRef = useRef(false);

  const [isPointerDown, setIsPointerDown] = useState(false);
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

  // Spacebar temporary pan & Delete key for removing selected elements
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
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();

      const cam = cameraRef.current;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (e.ctrlKey || e.metaKey) {
        const factor = e.deltaY < 0 ? 1.06 : 0.94;
        const newZoom = Math.max(0.1, Math.min(5, cam.zoom * factor));

        onCameraChange({
          x: sx - (sx - cam.x) * (newZoom / cam.zoom),
          y: sy - (sy - cam.y) * (newZoom / cam.zoom),
          zoom: newZoom
        });
      } else {
        onCameraChange({
          ...cam,
          x: cam.x - e.deltaX,
          y: cam.y - e.deltaY
        });
      }
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [onCameraChange]);

  // 60fps Canvas Render Loop
  useEffect(() => {
    let animId: number;

    const render = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;

      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      renderGrid(ctx, w, h, camera);

      ctx.save();
      ctx.translate(camera.x, camera.y);
      ctx.scale(camera.zoom, camera.zoom);

      for (const el of elements) {
        if (editingText?.id === el.id) continue;
        drawElement(ctx, el);
      }

      if (currentDrawing) {
        drawElement(ctx, currentDrawing);
      }

      drawRemoteStreamStrokes(ctx, remoteStreams);

      if (selectedIds.size > 0) {
        const selected = elements.filter((el) => selectedIds.has(el.id));
        drawSelectionBox(ctx, selected, camera);
      }

      const isMarqueeSelecting =
        currentTool === 'select' &&
        isPointerDown &&
        !activeHandle &&
        dragOriginRef.current.size === 0 &&
        startPoint &&
        currentPoint;

      if (isMarqueeSelecting) {
        drawMarquee(ctx, startPoint, currentPoint, camera);
      }

      drawLaserTrails(ctx, laserTrails, Date.now());
      drawRemoteCursors(ctx, users, currentUser.id, camera);

      ctx.restore();
      ctx.restore();

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [
    camera,
    elements,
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
    editingText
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

    // Switch into two-finger touch pinch mode when a second finger lands
    if (activePointersRef.current.size === 2) {
      pinchRef.current = getPinchState();
      setIsPointerDown(false);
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

    // Two-finger touch pinch zooms & pans ONLY the canvas camera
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

        pinchRef.current = next;
      }

      return;
    }

    const canvasPt = screenToCanvas(sx, sy, camera);

    if (isPanning && panStart) {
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

    // Move selected elements from their original drag snapshot
    if (currentTool === 'select' && dragOriginRef.current.size > 0 && !activeHandle) {
      didTransformRef.current = true;
      const updated = elements.map((el) => {
        const orig = dragOriginRef.current.get(el.id);
        return orig ? translateElement(orig, dx, dy) : el;
      });

      onUpdateElements(updated);
      return;
    }

    // Resize selected shapes via handle
    if (currentTool === 'select' && activeHandle && dragOriginRef.current.size > 0) {
      didTransformRef.current = true;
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
      onCommitHistory();
    }

    dragOriginRef.current = new Map();

    // Finalize marquee selection box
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
      className="relative w-full h-full overflow-hidden select-none touch-none"
      style={{ touchAction: 'none' }}
    >
      <canvas
        ref={canvasRef}
        className={`w-full h-full block ${cursorClass}`}
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      />

      {editingText && (
        <div
          className="absolute z-30 bg-white border-2 border-[#181816] riso-shadow-sm p-1.5 min-w-[140px]"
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

          <div className="flex justify-end items-center gap-2 mt-1 font-mono-riso text-[10px]">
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

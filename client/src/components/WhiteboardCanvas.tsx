import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  Camera,
  Point,
  ToolType,
  WhiteboardElement,
  StrokeElement,
  ShapeElement,
  LineElement,
  TextElement,
  StickyElement,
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
  getHandleAtPoint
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
  stickyColor: string;
  fontSize: number;
  isBold: boolean;
  isItalic: boolean;
  camera: Camera;
  onCameraChange: (camera: Camera) => void;
  elements: WhiteboardElement[];
  selectedIds: Set<string>;
  onSelectElements: (ids: Set<string>) => void;
  onAddElement: (element: WhiteboardElement) => void;
  onUpdateElements: (elements: WhiteboardElement[]) => void;
  onDeleteElements: (ids: string[]) => void;
  remoteStreams: Map<string, RemoteStreamStroke>;
  laserTrails: LaserTrail[];
  onAddLaserPoint: (point: Point) => void;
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
  stickyColor,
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
  onDeleteElements,
  remoteStreams,
  laserTrails,
  onAddLaserPoint
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Interaction State
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [startPoint, setStartPoint] = useState<Point | null>(null);
  const [currentPoint, setCurrentPoint] = useState<Point | null>(null);
  const [activeHandle, setActiveHandle] = useState<ResizeHandle | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number } | null>(null);
  const [isSpacePressed, setIsSpacePressed] = useState(false);

  // In-progress drawing element (preview)
  const [currentDrawing, setCurrentDrawing] = useState<WhiteboardElement | null>(null);

  // In-line Text & Sticky Editing State
  const [editingTextElement, setEditingTextElement] = useState<{
    id?: string;
    type: 'text' | 'sticky';
    canvasX: number;
    canvasY: number;
    text: string;
    width?: number;
    height?: number;
    color?: string;
    fontSize?: number;
  } | null>(null);

  // Dragging selection
  const [initialDragPositions, setInitialDragPositions] = useState<Map<string, { x: number; y: number }>>(new Map());

  // Handle keyboard shortcuts (Space for temporary pan, Delete for remove, etc.)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in text input/area
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        setIsSpacePressed(true);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.size > 0) {
          e.preventDefault();
          onDeleteElements(Array.from(selectedIds));
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePressed(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [selectedIds, onDeleteElements]);

  // Main Render Loop (using requestAnimationFrame for super smooth 60fps)
  useEffect(() => {
    let animId: number;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Draw Grid
      renderGrid(ctx, width, height, camera);

      // 2. Apply Camera Matrix for Canvas Objects
      ctx.save();
      ctx.translate(camera.x, camera.y);
      ctx.scale(camera.zoom, camera.zoom);

      // 3. Render Committed Elements
      for (const el of elements) {
        // Skip rendering if currently being edited in textarea overlay
        if (editingTextElement && editingTextElement.id === el.id) continue;
        drawElement(ctx, el);
      }

      // 4. Render Active In-Progress Drawing
      if (currentDrawing) {
        drawElement(ctx, currentDrawing);
      }

      // 5. Render Remote In-Progress Streams
      drawRemoteStreamStrokes(ctx, remoteStreams);

      // 6. Render Selection Box & Transform Handles
      if (selectedIds.size > 0) {
        const selectedEls = elements.filter(el => selectedIds.has(el.id));
        drawSelectionBox(ctx, selectedEls, camera);
      }

      // 7. Render Selection Marquee Box
      if (currentTool === 'select' && isPointerDown && !activeHandle && initialDragPositions.size === 0 && startPoint && currentPoint) {
        drawMarquee(ctx, startPoint, currentPoint, camera);
      }

      // 8. Render Laser Trails
      drawLaserTrails(ctx, laserTrails, Date.now());

      // 9. Render Remote Cursors
      drawRemoteCursors(ctx, users, currentUser.id, camera);

      ctx.restore(); // Undo camera matrix
      ctx.restore(); // Undo dpr scale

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
    initialDragPositions,
    startPoint,
    currentPoint,
    laserTrails,
    users,
    currentUser,
    editingTextElement
  ]);

  // Pointer Down Handler
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // If text editor is active, commit it first
    if (editingTextElement) {
      commitEditingText();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    const canvasPt = screenToCanvas(screenX, screenY, camera);

    // Pan with spacebar or middle mouse button
    if (isSpacePressed || e.button === 1 || currentTool === 'pan') {
      setIsPanning(true);
      setPanStart({ x: screenX - camera.x, y: screenY - camera.y });
      return;
    }

    // Left click only for drawing/selecting
    if (e.button !== 0) return;

    setIsPointerDown(true);
    setStartPoint(canvasPt);
    setCurrentPoint(canvasPt);

    // Broadcast cursor position
    socketService.emitCursor(roomId, canvasPt);

    // Tool: Laser Pointer
    if (currentTool === 'laser') {
      onAddLaserPoint(canvasPt);
      socketService.emitLaser(roomId, canvasPt);
      return;
    }

    // Tool: Eraser
    if (currentTool === 'eraser') {
      // Find element under cursor
      const hit = elements.slice().reverse().find(el => isPointInElement(canvasPt, el));
      if (hit) {
        onDeleteElements([hit.id]);
      }
      return;
    }

    // Tool: Sticky Note
    if (currentTool === 'sticky') {
      const id = generateId();
      setEditingTextElement({
        type: 'sticky',
        canvasX: canvasPt.x - 80,
        canvasY: canvasPt.y - 80,
        text: '',
        width: 160,
        height: 160,
        color: stickyColor,
        fontSize: 16
      });
      return;
    }

    // Tool: Text
    if (currentTool === 'text') {
      setEditingTextElement({
        type: 'text',
        canvasX: canvasPt.x,
        canvasY: canvasPt.y,
        text: '',
        color: strokeColor,
        fontSize: fontSize
      });
      return;
    }

    // Tool: Select / Move / Resize
    if (currentTool === 'select') {
      // 1. Check if clicking on a resize handle of existing selection
      const selectedEls = elements.filter(el => selectedIds.has(el.id));
      const selectionBbox = getSelectionBounds(selectedEls);
      if (selectionBbox) {
        const handle = getHandleAtPoint(canvasPt, selectionBbox, camera.zoom);
        if (handle) {
          setActiveHandle(handle);
          return;
        }
      }

      // 2. Check if clicking an element
      const hitElement = elements.slice().reverse().find(el => isPointInElement(canvasPt, el));

      if (hitElement) {
        let newSelectedIds: Set<string>;
        if (e.shiftKey) {
          newSelectedIds = new Set(selectedIds);
          if (newSelectedIds.has(hitElement.id)) {
            newSelectedIds.delete(hitElement.id);
          } else {
            newSelectedIds.add(hitElement.id);
          }
        } else {
          if (!selectedIds.has(hitElement.id)) {
            newSelectedIds = new Set([hitElement.id]);
          } else {
            newSelectedIds = new Set(selectedIds);
          }
        }

        onSelectElements(newSelectedIds);

        // Record initial drag positions for moving
        const posMap = new Map<string, { x: number; y: number }>();
        for (const el of elements) {
          if (newSelectedIds.has(el.id)) {
            if ('x' in el && 'y' in el) {
              posMap.set(el.id, { x: el.x, y: el.y });
            } else if (el.type === 'stroke') {
              posMap.set(el.id, { x: el.points[0]?.x || 0, y: el.points[0]?.y || 0 });
            } else if (el.type === 'line' || el.type === 'arrow') {
              posMap.set(el.id, { x: el.x1, y: el.y1 });
            }
          }
        }
        setInitialDragPositions(posMap);
      } else {
        // Clicked empty canvas: clear selection if not shift-clicking
        if (!e.shiftKey) {
          onSelectElements(new Set());
        }
        setInitialDragPositions(new Map());
      }
      return;
    }

    // Tool: Pen or Highlighter
    if (currentTool === 'pen' || currentTool === 'highlighter') {
      const strokeId = generateId();
      const isHighlighter = currentTool === 'highlighter';
      const width = isHighlighter ? strokeWidth * 3 : strokeWidth;
      const newStroke: StrokeElement = {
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
      setCurrentDrawing(newStroke);
      socketService.emitDrawStream(roomId, strokeId, canvasPt, strokeColor, width, isHighlighter);
      return;
    }

    // Tool: Shapes (Rectangle, Ellipse, Line, Arrow)
    if (['rectangle', 'ellipse'].includes(currentTool)) {
      const shape: ShapeElement = {
        id: generateId(),
        creatorId: currentUser.id,
        type: currentTool as 'rectangle' | 'ellipse',
        x: canvasPt.x,
        y: canvasPt.y,
        width: 0,
        height: 0,
        color: strokeColor,
        fill: fillColor,
        strokeWidth,
        strokeStyle,
        borderRadius: 8,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      setCurrentDrawing(shape);
      return;
    }

    if (['line', 'arrow'].includes(currentTool)) {
      const line: LineElement = {
        id: generateId(),
        creatorId: currentUser.id,
        type: currentTool as 'line' | 'arrow',
        x1: canvasPt.x,
        y1: canvasPt.y,
        x2: canvasPt.x,
        y2: canvasPt.y,
        color: strokeColor,
        strokeWidth,
        strokeStyle,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      setCurrentDrawing(line);
      return;
    }
  };

  // Pointer Move Handler
  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    const canvasPt = screenToCanvas(screenX, screenY, camera);

    // Pan move
    if (isPanning && panStart) {
      onCameraChange({
        ...camera,
        x: screenX - panStart.x,
        y: screenY - panStart.y
      });
      return;
    }

    // Always broadcast cursor position
    socketService.emitCursor(roomId, canvasPt);

    // Tool: Laser Pointer
    if (currentTool === 'laser' && isPointerDown) {
      onAddLaserPoint(canvasPt);
      socketService.emitLaser(roomId, canvasPt);
      return;
    }

    // Tool: Eraser while dragging
    if (currentTool === 'eraser' && isPointerDown) {
      const hit = elements.slice().reverse().find(el => isPointInElement(canvasPt, el));
      if (hit) {
        onDeleteElements([hit.id]);
      }
      return;
    }

    if (!isPointerDown || !startPoint) return;
    setCurrentPoint(canvasPt);

    const dx = canvasPt.x - startPoint.x;
    const dy = canvasPt.y - startPoint.y;

    // Moving selected elements
    if (currentTool === 'select' && initialDragPositions.size > 0 && !activeHandle) {
      const updatedElements = elements.map(el => {
        if (!selectedIds.has(el.id)) return el;
        const initial = initialDragPositions.get(el.id);
        if (!initial) return el;

        if (el.type === 'rectangle' || el.type === 'ellipse' || el.type === 'sticky' || el.type === 'text') {
          return { ...el, x: initial.x + dx, y: initial.y + dy, updatedAt: Date.now() };
        } else if (el.type === 'line' || el.type === 'arrow') {
          const w = el.x2 - el.x1;
          const h = el.y2 - el.y1;
          return {
            ...el,
            x1: initial.x + dx,
            y1: initial.y + dy,
            x2: initial.x + dx + w,
            y2: initial.y + dy + h,
            updatedAt: Date.now()
          };
        } else if (el.type === 'stroke') {
          const shiftX = dx;
          const shiftY = dy;
          // Store original points in initialDragPositions if needed
          return {
            ...el,
            points: el.points.map(p => ({ x: p.x + (canvasPt.x - (currentPoint?.x || canvasPt.x)), y: p.y + (canvasPt.y - (currentPoint?.y || canvasPt.y)) })),
            updatedAt: Date.now()
          };
        }
        return el;
      });

      onUpdateElements(updatedElements);
      return;
    }

    // Resizing selected elements via handle
    if (currentTool === 'select' && activeHandle && selectedIds.size > 0) {
      const updated = elements.map(el => {
        if (!selectedIds.has(el.id)) return el;
        if (el.type === 'rectangle' || el.type === 'ellipse' || el.type === 'sticky') {
          let { x, y, width, height } = el;
          if (activeHandle === 'br') {
            width = Math.max(10, canvasPt.x - x);
            height = Math.max(10, canvasPt.y - y);
          } else if (activeHandle === 'bl') {
            const right = x + width;
            x = Math.min(canvasPt.x, right - 10);
            width = right - x;
            height = Math.max(10, canvasPt.y - y);
          } else if (activeHandle === 'tr') {
            const bottom = y + height;
            y = Math.min(canvasPt.y, bottom - 10);
            width = Math.max(10, canvasPt.x - x);
            height = bottom - y;
          } else if (activeHandle === 'tl') {
            const right = x + width;
            const bottom = y + height;
            x = Math.min(canvasPt.x, right - 10);
            y = Math.min(canvasPt.y, bottom - 10);
            width = right - x;
            height = bottom - y;
          }
          return { ...el, x, y, width, height, updatedAt: Date.now() };
        }
        return el;
      });
      onUpdateElements(updated);
      return;
    }

    // Pen or Highlighter drawing
    if (currentDrawing && currentDrawing.type === 'stroke') {
      const updatedStroke: StrokeElement = {
        ...currentDrawing,
        points: [...currentDrawing.points, canvasPt],
        updatedAt: Date.now()
      };
      setCurrentDrawing(updatedStroke);
      socketService.emitDrawStream(
        roomId,
        updatedStroke.id,
        canvasPt,
        updatedStroke.color,
        updatedStroke.width,
        updatedStroke.isHighlighter
      );
      return;
    }

    // Shape drawing
    if (currentDrawing && (currentDrawing.type === 'rectangle' || currentDrawing.type === 'ellipse')) {
      setCurrentDrawing({
        ...currentDrawing,
        width: canvasPt.x - currentDrawing.x,
        height: canvasPt.y - currentDrawing.y,
        updatedAt: Date.now()
      });
      return;
    }

    // Line or Arrow drawing
    if (currentDrawing && (currentDrawing.type === 'line' || currentDrawing.type === 'arrow')) {
      setCurrentDrawing({
        ...currentDrawing,
        x2: canvasPt.x,
        y2: canvasPt.y,
        updatedAt: Date.now()
      });
      return;
    }
  };

  // Pointer Up Handler
  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanning) {
      setIsPanning(false);
      setPanStart(null);
      return;
    }

    if (!isPointerDown) return;
    setIsPointerDown(false);
    setActiveHandle(null);
    setInitialDragPositions(new Map());

    // Marquee Selection finalization
    if (currentTool === 'select' && startPoint && currentPoint && initialDragPositions.size === 0) {
      const minX = Math.min(startPoint.x, currentPoint.x);
      const maxX = Math.max(startPoint.x, currentPoint.x);
      const minY = Math.min(startPoint.y, currentPoint.y);
      const maxY = Math.max(startPoint.y, currentPoint.y);

      // Only treat as marquee if dragged more than 5px
      if (Math.abs(maxX - minX) > 5 || Math.abs(maxY - minY) > 5) {
        const enclosedIds = new Set<string>();
        for (const el of elements) {
          const b = getElementBounds(el);
          if (b.x >= minX && b.x + b.width <= maxX && b.y >= minY && b.y + b.height <= maxY) {
            enclosedIds.add(el.id);
          }
        }
        onSelectElements(enclosedIds);
      }
    }

    // Finalize Drawing Element
    if (currentDrawing) {
      let finalElement = currentDrawing;

      // Normalize shapes with negative width/height
      if (finalElement.type === 'rectangle' || finalElement.type === 'ellipse') {
        const x = finalElement.width < 0 ? finalElement.x + finalElement.width : finalElement.x;
        const y = finalElement.height < 0 ? finalElement.y + finalElement.height : finalElement.y;
        const width = Math.abs(finalElement.width);
        const height = Math.abs(finalElement.height);

        // Ignore accidental tiny clicks (< 3px)
        if (width < 3 && height < 3) {
          setCurrentDrawing(null);
          return;
        }

        finalElement = { ...finalElement, x, y, width, height };
      }

      if (finalElement.type === 'stroke') {
        socketService.emitDrawStreamEnd(roomId, finalElement);
      } else {
        socketService.emitDrawElement(roomId, finalElement);
      }

      onAddElement(finalElement);
      setCurrentDrawing(null);
    }

    setStartPoint(null);
    setCurrentPoint(null);
  };

  // Zoom centered on mouse pointer (wheel)
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;

    // Trackpad pinch or Ctrl + Wheel zooms
    if (e.ctrlKey || e.metaKey) {
      const zoomFactor = e.deltaY < 0 ? 1.05 : 0.95;
      const newZoom = Math.max(0.1, Math.min(5, camera.zoom * zoomFactor));

      const newCameraX = screenX - (screenX - camera.x) * (newZoom / camera.zoom);
      const newCameraY = screenY - (screenY - camera.y) * (newZoom / camera.zoom);

      onCameraChange({ x: newCameraX, y: newCameraY, zoom: newZoom });
    } else {
      // Normal two-finger scroll or mouse wheel pans
      onCameraChange({
        ...camera,
        x: camera.x - e.deltaX,
        y: camera.y - e.deltaY
      });
    }
  };

  // Double click to edit sticky note or text
  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const canvasPt = screenToCanvas(e.clientX - rect.left, e.clientY - rect.top, camera);
    const hit = elements.slice().reverse().find(el => isPointInElement(canvasPt, el));

    if (hit && (hit.type === 'text' || hit.type === 'sticky')) {
      if (hit.type === 'text') {
        setEditingTextElement({
          id: hit.id,
          type: 'text',
          canvasX: hit.x,
          canvasY: hit.y,
          text: hit.text,
          color: hit.color,
          fontSize: hit.fontSize
        });
      } else if (hit.type === 'sticky') {
        setEditingTextElement({
          id: hit.id,
          type: 'sticky',
          canvasX: hit.x,
          canvasY: hit.y,
          text: hit.text,
          width: hit.width,
          height: hit.height,
          color: hit.color,
          fontSize: hit.fontSize
        });
      }
    }
  };

  // Commit text editing overlay
  const commitEditingText = () => {
    if (!editingTextElement) return;

    const trimmed = editingTextElement.text.trim();

    if (editingTextElement.id) {
      // Updating existing element
      if (!trimmed) {
        onDeleteElements([editingTextElement.id]);
      } else {
        const updated = elements.map(el => {
          if (el.id !== editingTextElement.id) return el;
          if (el.type === 'text') {
            return { ...el, text: editingTextElement.text, updatedAt: Date.now() };
          } else if (el.type === 'sticky') {
            return { ...el, text: editingTextElement.text, updatedAt: Date.now() };
          }
          return el;
        });
        onUpdateElements(updated);
        socketService.emitUpdateElements(roomId, updated.filter(el => el.id === editingTextElement.id));
      }
    } else {
      // Creating new element
      if (trimmed) {
        if (editingTextElement.type === 'text') {
          const newEl: TextElement = {
            id: generateId(),
            creatorId: currentUser.id,
            type: 'text',
            x: editingTextElement.canvasX,
            y: editingTextElement.canvasY,
            text: editingTextElement.text,
            fontSize: editingTextElement.fontSize || fontSize,
            fontFamily: 'sans-serif',
            color: editingTextElement.color || strokeColor,
            bold: isBold,
            italic: isItalic,
            createdAt: Date.now(),
            updatedAt: Date.now()
          };
          onAddElement(newEl);
          socketService.emitDrawElement(roomId, newEl);
        } else if (editingTextElement.type === 'sticky') {
          const newEl: StickyElement = {
            id: generateId(),
            creatorId: currentUser.id,
            type: 'sticky',
            x: editingTextElement.canvasX,
            y: editingTextElement.canvasY,
            width: editingTextElement.width || 160,
            height: editingTextElement.height || 160,
            text: editingTextElement.text,
            color: editingTextElement.color || stickyColor,
            textColor: '#1f2937',
            fontSize: 16,
            createdAt: Date.now(),
            updatedAt: Date.now()
          };
          onAddElement(newEl);
          socketService.emitDrawElement(roomId, newEl);
        }
      }
    }

    setEditingTextElement(null);
  };

  // Cursor style based on current tool & hover
  const getCursorClass = () => {
    if (isPanning || isSpacePressed) return isPointerDown ? 'cursor-grabbing-custom' : 'cursor-grab-custom';
    if (currentTool === 'pan') return isPointerDown ? 'cursor-grabbing-custom' : 'cursor-grab-custom';
    if (currentTool === 'select') return activeHandle ? 'cursor-nwse-resize' : 'cursor-default';
    if (currentTool === 'text') return 'cursor-text';
    if (currentTool === 'laser') return 'cursor-crosshair';
    if (currentTool === 'eraser') return 'cursor-pointer';
    return 'cursor-crosshair-custom';
  };

  return (
    <div className="relative w-full h-full overflow-hidden select-none touch-none" style={{ touchAction: 'none' }}>
      <canvas
        ref={canvasRef}
        className={`w-full h-full block ${getCursorClass()}`}
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
      />

      {/* Floating In-Line Text/Sticky Editor Overlay */}
      {editingTextElement && (
        <div
          className="absolute z-30"
          style={{
            left: `${canvasToScreen(editingTextElement.canvasX, editingTextElement.canvasY, camera).x}px`,
            top: `${canvasToScreen(editingTextElement.canvasX, editingTextElement.canvasY, camera).y}px`,
            transformOrigin: 'top left'
          }}
        >
          {editingTextElement.type === 'sticky' ? (
            <div
              className="p-3 rounded-xl shadow-xl flex flex-col border border-black/10"
              style={{
                backgroundColor: editingTextElement.color || '#fef08a',
                width: `${(editingTextElement.width || 160) * camera.zoom}px`,
                height: `${(editingTextElement.height || 160) * camera.zoom}px`
              }}
            >
              <textarea
                autoFocus
                value={editingTextElement.text}
                onChange={(e) => setEditingTextElement({ ...editingTextElement, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') commitEditingText();
                }}
                className="w-full h-full bg-transparent resize-none border-none outline-none text-slate-800 font-sans"
                style={{ fontSize: `${(editingTextElement.fontSize || 16) * camera.zoom}px`, lineHeight: 1.35 }}
                placeholder="Type a sticky note..."
              />
              <button
                onClick={commitEditingText}
                className="self-end px-2 py-0.5 mt-1 bg-black/10 hover:bg-black/20 text-slate-800 rounded text-[10px] font-semibold transition-colors"
              >
                Done
              </button>
            </div>
          ) : (
            <div className="bg-white/95 shadow-md border border-blue-400 rounded-md p-1 min-w-[120px]">
              <textarea
                autoFocus
                value={editingTextElement.text}
                onChange={(e) => setEditingTextElement({ ...editingTextElement, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) commitEditingText();
                  if (e.key === 'Escape') commitEditingText();
                }}
                className="w-full bg-transparent resize-none border-none outline-none text-slate-900 font-sans"
                style={{
                  fontSize: `${(editingTextElement.fontSize || fontSize) * camera.zoom}px`,
                  color: editingTextElement.color || strokeColor,
                  fontWeight: isBold ? 'bold' : 'normal',
                  fontStyle: isItalic ? 'italic' : 'normal'
                }}
                rows={Math.max(editingTextElement.text.split('\n').length, 1)}
                placeholder="Type text..."
              />
              <div className="flex justify-end gap-1 mt-1 text-[10px] text-slate-500">
                <span>Ctrl+Enter to finish</span>
                <button
                  onClick={commitEditingText}
                  className="px-2 py-0.5 bg-blue-600 text-white rounded font-medium hover:bg-blue-700"
                >
                  Save
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

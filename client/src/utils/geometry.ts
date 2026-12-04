import {
  Point,
  Camera,
  WhiteboardElement,
  ShapeElement,
  BoundingBox,
  ResizeHandle
} from '../types';
import { getCachedGeometry } from './cache';

export function screenToCanvas(screenX: number, screenY: number, camera: Camera): Point {
  return {
    x: (screenX - camera.x) / camera.zoom,
    y: (screenY - camera.y) / camera.zoom
  };
}

export function canvasToScreen(canvasX: number, canvasY: number, camera: Camera): Point {
  return {
    x: canvasX * camera.zoom + camera.x,
    y: canvasY * camera.zoom + camera.y
  };
}

export function distance(p1: Point, p2: Point): number {
  return Math.hypot(p1.x - p2.x, p1.y - p2.y);
}

export function pointToLineDistance(p: Point, l1: Point, l2: Point): number {
  const lineLenSq = (l2.x - l1.x) ** 2 + (l2.y - l1.y) ** 2;
  if (lineLenSq === 0) {
    return distance(p, l1);
  }

  const rawT = ((p.x - l1.x) * (l2.x - l1.x) + (p.y - l1.y) * (l2.y - l1.y)) / lineLenSq;
  const t = Math.max(0, Math.min(1, rawT));

  return distance(p, {
    x: l1.x + t * (l2.x - l1.x),
    y: l1.y + t * (l2.y - l1.y)
  });
}

export function getElementBounds(element: WhiteboardElement): BoundingBox {
  return getCachedGeometry(element).bounds;
}

export function getExpandedViewportBounds(
  viewportWidth: number,
  viewportHeight: number,
  camera: Camera,
  scale = 1.5
): BoundingBox {
  const worldW = viewportWidth / camera.zoom;
  const worldH = viewportHeight / camera.zoom;
  const padFactor = (scale - 1) / 2;

  return {
    x: -camera.x / camera.zoom - worldW * padFactor,
    y: -camera.y / camera.zoom - worldH * padFactor,
    width: worldW * scale,
    height: worldH * scale
  };
}

export function boxesIntersect(a: BoundingBox, b: BoundingBox): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function getSelectionBounds(elements: WhiteboardElement[]): BoundingBox | null {
  if (elements.length === 0) {
    return null;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    const b = getElementBounds(el);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY
  };
}

export function isPointInElement(point: Point, element: WhiteboardElement, tolerance = 8): boolean {
  // Fast O(1) AABB reject using cached bounds
  const b = getElementBounds(element);
  if (
    point.x < b.x - tolerance ||
    point.x > b.x + b.width + tolerance ||
    point.y < b.y - tolerance ||
    point.y > b.y + b.height + tolerance
  ) {
    return false;
  }

  switch (element.type) {
    case 'stroke': {
      const threshold = Math.max(element.width / 2, tolerance);

      for (let i = 0; i < element.points.length - 1; i++) {
        if (pointToLineDistance(point, element.points[i], element.points[i + 1]) <= threshold) {
          return true;
        }
      }

      return element.points.length === 1 && distance(point, element.points[0]) <= threshold;
    }

    case 'rectangle':
    case 'text':
      return true;

    case 'ellipse': {
      const rx = b.width / 2;
      const ry = b.height / 2;

      if (rx === 0 || ry === 0) {
        return false;
      }

      const cx = b.x + rx;
      const cy = b.y + ry;

      return ((point.x - cx) ** 2) / ((rx + tolerance) ** 2) + ((point.y - cy) ** 2) / ((ry + tolerance) ** 2) <= 1;
    }

    case 'line':
    case 'arrow': {
      const threshold = Math.max(element.strokeWidth / 2, tolerance);
      return pointToLineDistance(point, { x: element.x1, y: element.y1 }, { x: element.x2, y: element.y2 }) <= threshold;
    }
  }
}

export function getResizeHandles(bbox: BoundingBox): { type: ResizeHandle; x: number; y: number }[] {
  const { x, y, width, height } = bbox;

  return [
    { type: 'tl', x, y },
    { type: 'tr', x: x + width, y },
    { type: 'bl', x, y: y + height },
    { type: 'br', x: x + width, y: y + height }
  ];
}

export function getHandleAtPoint(
  point: Point,
  bbox: BoundingBox,
  zoom: number,
  hitRadiusScreen = 12
): ResizeHandle | null {
  const hitRadius = hitRadiusScreen / zoom;

  for (const h of getResizeHandles(bbox)) {
    if (Math.hypot(point.x - h.x, point.y - h.y) <= hitRadius) {
      return h.type;
    }
  }

  return null;
}

export function translateElement(
  el: WhiteboardElement,
  dx: number,
  dy: number,
  newId?: string
): WhiteboardElement {
  const now = Date.now();
  const base = newId ? { id: newId, createdAt: now, updatedAt: now } : { updatedAt: now };

  switch (el.type) {
    case 'stroke':
      return {
        ...el,
        ...base,
        points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
      };

    case 'line':
    case 'arrow':
      return {
        ...el,
        ...base,
        x1: el.x1 + dx,
        y1: el.y1 + dy,
        x2: el.x2 + dx,
        y2: el.y2 + dy
      };

    case 'rectangle':
    case 'ellipse':
    case 'text':
      return {
        ...el,
        ...base,
        x: el.x + dx,
        y: el.y + dy
      };
  }
}

export function resizeShapeElement(
  orig: ShapeElement,
  handle: ResizeHandle,
  target: Point
): ShapeElement {
  let { x, y, width, height } = orig;

  if (handle.includes('r')) {
    width = Math.max(10, target.x - x);
  }
  if (handle.includes('b')) {
    height = Math.max(10, target.y - y);
  }
  if (handle.includes('l')) {
    const right = x + width;
    x = Math.min(target.x, right - 10);
    width = right - x;
  }
  if (handle.includes('t')) {
    const bottom = y + height;
    y = Math.min(target.y, bottom - 10);
    height = bottom - y;
  }

  return {
    ...orig,
    x,
    y,
    width,
    height,
    updatedAt: Date.now()
  };
}

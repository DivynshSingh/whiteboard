import {
  Point,
  Camera,
  WhiteboardElement,
  ShapeElement,
  BoundingBox,
  ResizeHandle
} from '../types';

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
  switch (element.type) {
    case 'stroke': {
      if (element.points.length === 0) {
        return { x: 0, y: 0, width: 0, height: 0 };
      }

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const p of element.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }

      const pad = element.width / 2;

      return {
        x: minX - pad,
        y: minY - pad,
        width: Math.max(maxX - minX + pad * 2, 8),
        height: Math.max(maxY - minY + pad * 2, 8)
      };
    }

    case 'rectangle':
    case 'ellipse': {
      return {
        x: Math.min(element.x, element.x + element.width),
        y: Math.min(element.y, element.y + element.height),
        width: Math.abs(element.width),
        height: Math.abs(element.height)
      };
    }

    case 'line':
    case 'arrow': {
      return {
        x: Math.min(element.x1, element.x2),
        y: Math.min(element.y1, element.y2),
        width: Math.max(Math.abs(element.x2 - element.x1), 8),
        height: Math.max(Math.abs(element.y2 - element.y1), 8)
      };
    }

    case 'text': {
      const lines = element.text.split('\n');
      const maxLineLen = Math.max(...lines.map((l) => l.length), 1);

      return {
        x: element.x,
        y: element.y,
        width: Math.max(maxLineLen * element.fontSize * 0.6, 40),
        height: Math.max(lines.length * (element.fontSize * 1.3), 24)
      };
    }
  }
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
    case 'text': {
      const b = getElementBounds(element);

      return (
        point.x >= b.x - tolerance &&
        point.x <= b.x + b.width + tolerance &&
        point.y >= b.y - tolerance &&
        point.y <= b.y + b.height + tolerance
      );
    }

    case 'ellipse': {
      const b = getElementBounds(element);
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

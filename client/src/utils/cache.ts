import { BoundingBox, Point, StrokeElement, WhiteboardElement } from '../types';

export interface CachedGeometry {
  bounds: BoundingBox;
  strokePath?: Path2D;
  strokePathMed?: Path2D;
  strokePathLow?: Path2D;
  shapePath?: Path2D;
}

const cache = new WeakMap<WhiteboardElement, CachedGeometry>();

function computeBounds(element: WhiteboardElement): BoundingBox {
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

function decimatePoints(points: Point[], minStepSq: number): Point[] {
  if (points.length <= 2) return points;

  const result: Point[] = [points[0]];
  let last = points[0];

  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const dx = p.x - last.x;
    const dy = p.y - last.y;

    if (dx * dx + dy * dy >= minStepSq) {
      result.push(p);
      last = p;
    }
  }

  result.push(points[points.length - 1]);
  return result;
}

function buildStrokePath(points: Point[], smooth: boolean): Path2D {
  const path = new Path2D();
  if (points.length === 0) return path;

  path.moveTo(points[0].x, points[0].y);

  if (points.length === 1) {
    return path;
  }

  if (!smooth || points.length === 2) {
    for (let i = 1; i < points.length; i++) {
      path.lineTo(points[i].x, points[i].y);
    }
    return path;
  }

  for (let i = 1; i < points.length - 1; i++) {
    const xc = (points[i].x + points[i + 1].x) / 2;
    const yc = (points[i].y + points[i + 1].y) / 2;
    path.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
  }

  path.lineTo(points[points.length - 1].x, points[points.length - 1].y);
  return path;
}

export function getCachedGeometry(element: WhiteboardElement): CachedGeometry {
  let entry = cache.get(element);

  if (!entry) {
    entry = { bounds: computeBounds(element) };
    cache.set(element, entry);
  }

  return entry;
}

export function getStrokePathLOD(element: StrokeElement, zoom: number): Path2D {
  const entry = getCachedGeometry(element);

  if (zoom < 0.3) {
    if (!entry.strokePathLow) {
      entry.strokePathLow = buildStrokePath(decimatePoints(element.points, 36), false);
    }
    return entry.strokePathLow;
  }

  if (zoom < 0.65) {
    if (!entry.strokePathMed) {
      entry.strokePathMed = buildStrokePath(decimatePoints(element.points, 6), false);
    }
    return entry.strokePathMed;
  }

  if (!entry.strokePath) {
    entry.strokePath = buildStrokePath(element.points, true);
  }

  return entry.strokePath;
}

export function getShapePath(element: WhiteboardElement): Path2D | null {
  if (element.type !== 'rectangle' && element.type !== 'ellipse') {
    return null;
  }

  const entry = getCachedGeometry(element);

  if (!entry.shapePath) {
    const path = new Path2D();
    const x = element.width < 0 ? element.x + element.width : element.x;
    const y = element.height < 0 ? element.y + element.height : element.y;
    const w = Math.abs(element.width);
    const h = Math.abs(element.height);

    if (element.type === 'rectangle') {
      path.rect(x, y, w, h);
    } else {
      path.ellipse(
        x + w / 2,
        y + h / 2,
        Math.max(w / 2, 0.1),
        Math.max(h / 2, 0.1),
        0,
        0,
        Math.PI * 2
      );
    }

    entry.shapePath = path;
  }

  return entry.shapePath;
}

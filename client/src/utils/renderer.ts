import {
  Camera,
  WhiteboardElement,
  StrokeElement,
  ShapeElement,
  LineElement,
  TextElement,
  BoundingBox,
  User,
  RemoteStreamStroke,
  LaserTrail,
  Point
} from '../types';
import { getCachedGeometry, getShapePath, getStrokePathLOD } from './cache';
import {
  boxesIntersect,
  getElementBounds,
  getResizeHandles,
  getSelectionBounds
} from './geometry';

export function renderGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: Camera
) {
  ctx.save();
  ctx.fillStyle = '#F4F1EA';
  ctx.fillRect(0, 0, width, height);

  let gridSize = 24 * camera.zoom;

  // LOD: double grid spacing when zoomed out so dot count stays bounded
  while (gridSize > 0 && gridSize < 12) {
    gridSize *= 2;
  }

  if (gridSize >= 6) {
    const offsetX = ((camera.x % gridSize) + gridSize) % gridSize;
    const offsetY = ((camera.y % gridSize) + gridSize) % gridSize;
    const dotSize = camera.zoom > 1.5 ? 2.6 : 2;
    const half = dotSize / 2;

    ctx.fillStyle = '#CFC9BA';
    ctx.beginPath();

    // Batch all grid dots into one path + a single fill() GPU call
    for (let x = offsetX; x < width; x += gridSize) {
      for (let y = offsetY; y < height; y += gridSize) {
        ctx.rect(x - half, y - half, dotSize, dotSize);
      }
    }

    ctx.fill();
  }

  ctx.restore();
}

function getEffectiveStrokeStyle(
  style: 'solid' | 'dashed' | 'dotted' | undefined,
  zoom: number
): 'solid' | 'dashed' | 'dotted' {
  // LOD: sub-pixel dashes are slow to rasterize and visually indistinguishable from solid
  if (zoom < 0.4) return 'solid';
  return style || 'solid';
}

function setStrokeStyle(
  ctx: CanvasRenderingContext2D,
  style: 'solid' | 'dashed' | 'dotted',
  width = 2
) {
  if (style === 'dashed') {
    ctx.setLineDash([width * 3, width * 2]);
  } else if (style === 'dotted') {
    ctx.setLineDash([width, width * 1.5]);
  } else {
    ctx.setLineDash([]);
  }
}

export function drawStroke(ctx: CanvasRenderingContext2D, element: StrokeElement, zoom = 1) {
  if (element.points.length === 0) return;

  ctx.save();
  ctx.strokeStyle = element.color;
  ctx.lineWidth = element.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (element.isHighlighter) {
    ctx.globalAlpha = 0.38;
    ctx.globalCompositeOperation = 'multiply';
  } else {
    ctx.globalAlpha = element.opacity ?? 1;
  }

  const pts = element.points;

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, element.width / 2, 0, Math.PI * 2);
    ctx.fillStyle = element.color;
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.stroke(getStrokePathLOD(element, zoom));
  ctx.restore();
}

export function drawShape(ctx: CanvasRenderingContext2D, element: ShapeElement, zoom = 1) {
  const path = getShapePath(element);
  if (!path) return;

  ctx.save();
  ctx.strokeStyle = element.color;
  ctx.lineWidth = element.strokeWidth;
  setStrokeStyle(ctx, getEffectiveStrokeStyle(element.strokeStyle, zoom), element.strokeWidth);

  if (element.fill && element.fill !== 'transparent') {
    ctx.fillStyle = element.fill;
    ctx.fill(path);
  }

  if (element.strokeWidth > 0 && element.color !== 'transparent') {
    ctx.stroke(path);
  }

  ctx.restore();
}

export function drawLine(ctx: CanvasRenderingContext2D, element: LineElement, zoom = 1) {
  if (element.strokeWidth <= 0) return;

  ctx.save();
  ctx.strokeStyle = element.color;
  ctx.lineWidth = element.strokeWidth;
  setStrokeStyle(ctx, getEffectiveStrokeStyle(element.strokeStyle, zoom), element.strokeWidth);

  if (element.type === 'arrow') {
    const dx = element.x2 - element.x1;
    const dy = element.y2 - element.y1;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const headLen = Math.max(element.strokeWidth * 3.5, 12);
    const baseOffset = headLen * Math.cos(Math.PI / 6);

    if (len > baseOffset * 0.85) {
      const shaftEndLen = len - baseOffset * 0.85;

      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(element.x1, element.y1);
      ctx.lineTo(
        element.x1 + shaftEndLen * Math.cos(angle),
        element.y1 + shaftEndLen * Math.sin(angle)
      );
      ctx.stroke();
    }

    // LOD: skip tiny sub-pixel arrowheads when zoomed far out
    if (headLen * zoom >= 3) {
      ctx.setLineDash([]);
      ctx.fillStyle = element.color;
      ctx.beginPath();
      ctx.moveTo(element.x2, element.y2);
      ctx.lineTo(
        element.x2 - headLen * Math.cos(angle - Math.PI / 6),
        element.y2 - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        element.x2 - headLen * Math.cos(angle + Math.PI / 6),
        element.y2 - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
    }
  } else {
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(element.x1, element.y1);
    ctx.lineTo(element.x2, element.y2);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawText(ctx: CanvasRenderingContext2D, element: TextElement, zoom = 1) {
  if (!element.text) return;

  ctx.save();
  ctx.fillStyle = element.color;

  const lines = element.text.split('\n');
  const lineHeight = element.fontSize * 1.3;

  // LOD: replace unreadable tiny text with fast bar proxies to avoid glyph shaping cost
  if (element.fontSize * zoom < 4.5) {
    const barH = Math.max(element.fontSize * 0.65, 1 / zoom);
    ctx.globalAlpha = 0.6;
    ctx.beginPath();

    for (let i = 0; i < lines.length; i++) {
      const barW = Math.max(lines[i].length * element.fontSize * 0.55, 6);
      ctx.rect(element.x, element.y + i * lineHeight, barW, barH);
    }

    ctx.fill();
    ctx.restore();
    return;
  }

  const fontStyle = element.italic ? 'italic ' : '';
  const fontWeight = element.bold ? 'bold ' : 'normal ';

  ctx.font = `${fontStyle}${fontWeight}${element.fontSize}px ${element.fontFamily || '"Space Grotesk", sans-serif'}`;
  ctx.textBaseline = 'top';

  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], element.x, element.y + i * lineHeight);
  }

  ctx.restore();
}

export function drawElement(ctx: CanvasRenderingContext2D, element: WhiteboardElement, zoom = 1) {
  // LOD: sub-pixel bounding proxy when element is smaller than ~1.5 screen pixels
  const bounds = getCachedGeometry(element).bounds;
  const screenSpan = Math.max(bounds.width, bounds.height) * zoom;

  if (screenSpan < 0.4) return;

  if (screenSpan < 1.8 && element.type !== 'text') {
    ctx.save();
    ctx.fillStyle = element.color === 'transparent' ? '#181816' : element.color;
    ctx.fillRect(bounds.x, bounds.y, Math.max(bounds.width, 1 / zoom), Math.max(bounds.height, 1 / zoom));
    ctx.restore();
    return;
  }

  switch (element.type) {
    case 'stroke':
      drawStroke(ctx, element, zoom);
      break;

    case 'rectangle':
    case 'ellipse':
      drawShape(ctx, element, zoom);
      break;

    case 'line':
    case 'arrow':
      drawLine(ctx, element, zoom);
      break;

    case 'text':
      drawText(ctx, element, zoom);
      break;
  }
}

interface BatchKey {
  kind: 'stroke' | 'shape' | 'line';
  color: string;
  width: number;
  style: 'solid' | 'dashed' | 'dotted';
}

function getBatchKey(el: WhiteboardElement, zoom: number): BatchKey | null {
  if (el.type === 'stroke' && !el.isHighlighter && (el.opacity ?? 1) === 1 && el.points.length > 1) {
    return { kind: 'stroke', color: el.color, width: el.width, style: 'solid' };
  }

  if (
    (el.type === 'rectangle' || el.type === 'ellipse') &&
    (!el.fill || el.fill === 'transparent') &&
    el.strokeWidth > 0 &&
    el.color !== 'transparent'
  ) {
    return {
      kind: 'shape',
      color: el.color,
      width: el.strokeWidth,
      style: getEffectiveStrokeStyle(el.strokeStyle, zoom)
    };
  }

  if (el.type === 'line' && el.strokeWidth > 0) {
    return {
      kind: 'line',
      color: el.color,
      width: el.strokeWidth,
      style: getEffectiveStrokeStyle(el.strokeStyle, zoom)
    };
  }

  return null;
}

function sameBatchKey(a: BatchKey, b: BatchKey): boolean {
  return a.kind === b.kind && a.color === b.color && a.width === b.width && a.style === b.style;
}

/**
 * Renders visible elements inside `cullBounds` using geometry caching, LOD,
 * and z-order-safe adjacent-run batching into combined Path2D calls.
 */
export function renderElementsBatched(
  ctx: CanvasRenderingContext2D,
  elements: WhiteboardElement[],
  zoom: number,
  cullBounds: BoundingBox,
  skipIds?: Set<string>
): number {
  let activeKey: BatchKey | null = null;
  let activePath: Path2D | null = null;
  let drawnCount = 0;

  const flushBatch = () => {
    if (!activeKey || !activePath) return;

    ctx.save();
    ctx.strokeStyle = activeKey.color;
    ctx.lineWidth = activeKey.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = activeKey.kind === 'shape' ? 'miter' : 'round';
    setStrokeStyle(ctx, activeKey.style, activeKey.width);
    ctx.stroke(activePath);
    ctx.restore();

    activeKey = null;
    activePath = null;
  };

  for (const el of elements) {
    if (skipIds?.has(el.id)) continue;

    // 150% Viewport Culling
    const bounds = getElementBounds(el);
    if (!boxesIntersect(bounds, cullBounds)) continue;

    drawnCount++;

    const screenSpan = Math.max(bounds.width, bounds.height) * zoom;
    const key = screenSpan >= 1.8 ? getBatchKey(el, zoom) : null;

    if (key) {
      if (activeKey && sameBatchKey(activeKey, key) && activePath) {
        if (el.type === 'stroke') {
          activePath.addPath(getStrokePathLOD(el, zoom));
        } else if (el.type === 'line') {
          activePath.moveTo(el.x1, el.y1);
          activePath.lineTo(el.x2, el.y2);
        } else {
          const shapePath = getShapePath(el);
          if (shapePath) activePath.addPath(shapePath);
        }
        continue;
      }

      flushBatch();

      const newPath = new Path2D();
      if (el.type === 'stroke') {
        newPath.addPath(getStrokePathLOD(el, zoom));
      } else if (el.type === 'line') {
        newPath.moveTo(el.x1, el.y1);
        newPath.lineTo(el.x2, el.y2);
      } else {
        const shapePath = getShapePath(el);
        if (shapePath) newPath.addPath(shapePath);
      }

      activeKey = key;
      activePath = newPath;
      continue;
    }

    flushBatch();
    drawElement(ctx, el, zoom);
  }

  flushBatch();
  return drawnCount;
}

export function drawSelectionBox(
  ctx: CanvasRenderingContext2D,
  elements: WhiteboardElement[],
  camera: Camera
) {
  const bbox = getSelectionBounds(elements);
  if (!bbox) return;

  ctx.save();
  ctx.strokeStyle = '#1B4965';
  ctx.lineWidth = 1.5 / camera.zoom;
  ctx.setLineDash([4 / camera.zoom, 4 / camera.zoom]);

  const pad = 4 / camera.zoom;
  ctx.strokeRect(bbox.x - pad, bbox.y - pad, bbox.width + pad * 2, bbox.height + pad * 2);

  ctx.setLineDash([]);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#181816';
  ctx.lineWidth = 1.5 / camera.zoom;

  const handleSize = 8 / camera.zoom;

  for (const h of getResizeHandles(bbox)) {
    ctx.fillRect(h.x - handleSize / 2, h.y - handleSize / 2, handleSize, handleSize);
    ctx.strokeRect(h.x - handleSize / 2, h.y - handleSize / 2, handleSize, handleSize);
  }

  ctx.restore();
}

export function drawMarquee(
  ctx: CanvasRenderingContext2D,
  start: Point,
  current: Point,
  camera: Camera
) {
  ctx.save();

  const minX = Math.min(start.x, current.x);
  const minY = Math.min(start.y, current.y);
  const w = Math.abs(current.x - start.x);
  const h = Math.abs(current.y - start.y);

  ctx.fillStyle = 'rgba(27, 73, 101, 0.1)';
  ctx.fillRect(minX, minY, w, h);

  ctx.strokeStyle = '#1B4965';
  ctx.lineWidth = 1.25 / camera.zoom;
  ctx.setLineDash([4 / camera.zoom, 4 / camera.zoom]);
  ctx.strokeRect(minX, minY, w, h);

  ctx.restore();
}

export function drawRemoteStreamStrokes(
  ctx: CanvasRenderingContext2D,
  streams: Map<string, RemoteStreamStroke>,
  zoom = 1
) {
  streams.forEach((stream) => {
    drawStroke(
      ctx,
      {
        id: stream.strokeId,
        creatorId: stream.userId,
        type: 'stroke',
        points: stream.points,
        color: stream.color,
        width: stream.width,
        opacity: 0.9,
        isHighlighter: stream.isHighlighter,
        createdAt: 0,
        updatedAt: 0
      },
      zoom
    );
  });
}

export function drawRemoteCursors(
  ctx: CanvasRenderingContext2D,
  users: User[],
  currentUserId: string,
  camera: Camera
) {
  ctx.save();

  for (const user of users) {
    if (!user.cursor || user.id === currentUserId) continue;

    const { x, y } = user.cursor;
    const color = user.color || '#E33E2B';

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 / camera.zoom, 1 / camera.zoom);

    ctx.fillStyle = color;
    ctx.strokeStyle = '#181816';
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 15);
    ctx.lineTo(4.5, 11.5);
    ctx.lineTo(8.5, 19);
    ctx.lineTo(11, 18);
    ctx.lineTo(7, 10.5);
    ctx.lineTo(12.5, 10.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const badgeText = (user.name || 'ANON').toUpperCase();
    ctx.font = '700 10px "IBM Plex Mono", monospace';

    const textWidth = ctx.measureText(badgeText).width;
    const badgeHeight = 18;
    const badgeWidth = textWidth + 10;

    ctx.fillStyle = '#181816';
    ctx.fillRect(15, 13, badgeWidth, badgeHeight);

    ctx.fillStyle = color;
    ctx.fillRect(13, 11, badgeWidth, badgeHeight);

    ctx.strokeStyle = '#181816';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(13, 11, badgeWidth, badgeHeight);

    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 18, 11 + badgeHeight / 2);

    ctx.restore();
  }

  ctx.restore();
}

export function drawLaserTrails(
  ctx: CanvasRenderingContext2D,
  trailsByUser: Map<string, LaserTrail[]>,
  now: number
) {
  const DURATION = 1400;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  trailsByUser.forEach((trails) => {
    for (const trail of trails) {
      const validPoints = trail.points.filter((p) => now - p.timestamp < DURATION);
      if (validPoints.length === 0) continue;

      const color = trail.color || '#E33E2B';

      if (validPoints.length === 1) {
        const age = now - validPoints[0].timestamp;
        const alpha = Math.max(0, 1 - age / DURATION);

        ctx.beginPath();
        ctx.arc(validPoints[0].point.x, validPoints[0].point.y, 4 * alpha, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha * 0.9;
        ctx.fill();
        continue;
      }

      for (let i = 0; i < validPoints.length - 1; i++) {
        const p1 = validPoints[i];
        const p2 = validPoints[i + 1];
        const age = now - p2.timestamp;
        const alpha = Math.max(0, 1 - age / DURATION);

        ctx.beginPath();
        ctx.moveTo(p1.point.x, p1.point.y);
        ctx.lineTo(p2.point.x, p2.point.y);

        // Crisp outer halo + inner laser core (no expensive per-segment shadowBlur)
        ctx.strokeStyle = color;
        ctx.lineWidth = 10 * alpha;
        ctx.globalAlpha = alpha * 0.24;
        ctx.stroke();

        ctx.lineWidth = 4.5 * alpha;
        ctx.globalAlpha = alpha * 0.88;
        ctx.stroke();
      }
    }
  });

  ctx.restore();
}

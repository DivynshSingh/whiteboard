import {
  Camera,
  WhiteboardElement,
  StrokeElement,
  ShapeElement,
  LineElement,
  TextElement,
  User,
  RemoteStreamStroke,
  LaserTrail,
  Point
} from '../types';
import { getSelectionBounds, getResizeHandles } from './geometry';

export function renderGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: Camera
) {
  ctx.save();
  ctx.fillStyle = '#F4F1EA'; // Archival Newsprint
  ctx.fillRect(0, 0, width, height);

  const gridSize = 24 * camera.zoom;
  if (gridSize > 6) {
    const offsetX = camera.x % gridSize;
    const offsetY = camera.y % gridSize;
    ctx.fillStyle = '#CFC9BA'; // Newsprint drafting dot
    const dotRadius = camera.zoom > 1.5 ? 1.4 : 1;

    for (let x = offsetX; x < width; x += gridSize) {
      for (let y = offsetY; y < height; y += gridSize) {
        ctx.beginPath();
        ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function setStrokeStyle(ctx: CanvasRenderingContext2D, style?: 'solid' | 'dashed' | 'dotted', width = 2) {
  if (style === 'dashed') ctx.setLineDash([width * 3, width * 2]);
  else if (style === 'dotted') ctx.setLineDash([width, width * 1.5]);
  else ctx.setLineDash([]);
}

export function drawStroke(ctx: CanvasRenderingContext2D, element: StrokeElement) {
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

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = (pts[i].x + pts[i + 1].x) / 2;
      const yc = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  }

  ctx.stroke();
  ctx.restore();
}

export function drawShape(ctx: CanvasRenderingContext2D, element: ShapeElement) {
  ctx.save();
  ctx.strokeStyle = element.color;
  ctx.lineWidth = element.strokeWidth;
  setStrokeStyle(ctx, element.strokeStyle, element.strokeWidth);

  const x = element.width < 0 ? element.x + element.width : element.x;
  const y = element.height < 0 ? element.y + element.height : element.y;
  const w = Math.abs(element.width);
  const h = Math.abs(element.height);

  ctx.beginPath();
  if (element.type === 'rectangle') {
    ctx.rect(x, y, w, h);
  } else {
    ctx.ellipse(x + w / 2, y + h / 2, Math.max(w / 2, 0.1), Math.max(h / 2, 0.1), 0, 0, Math.PI * 2);
  }

  if (element.fill && element.fill !== 'transparent') {
    ctx.fillStyle = element.fill;
    ctx.fill();
  }
  if (element.strokeWidth > 0 && element.color !== 'transparent') {
    ctx.stroke();
  }
  ctx.restore();
}

export function drawLine(ctx: CanvasRenderingContext2D, element: LineElement) {
  if (element.strokeWidth <= 0) return;

  ctx.save();
  ctx.strokeStyle = element.color;
  ctx.lineWidth = element.strokeWidth;
  setStrokeStyle(ctx, element.strokeStyle, element.strokeWidth);

  if (element.type === 'arrow') {
    const dx = element.x2 - element.x1;
    const dy = element.y2 - element.y1;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const headLen = Math.max(element.strokeWidth * 3.5, 12);
    const baseOffset = headLen * Math.cos(Math.PI / 6);

    // Stop shaft inside the base of the triangle so nothing protrudes past the tip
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
  } else {
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(element.x1, element.y1);
    ctx.lineTo(element.x2, element.y2);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawText(ctx: CanvasRenderingContext2D, element: TextElement) {
  if (!element.text) return;
  ctx.save();
  const fontStyle = element.italic ? 'italic ' : '';
  const fontWeight = element.bold ? 'bold ' : 'normal ';
  ctx.font = `${fontStyle}${fontWeight}${element.fontSize}px ${element.fontFamily || '"Space Grotesk", sans-serif'}`;
  ctx.fillStyle = element.color;
  ctx.textBaseline = 'top';

  const lines = element.text.split('\n');
  const lineHeight = element.fontSize * 1.3;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], element.x, element.y + i * lineHeight);
  }
  ctx.restore();
}

export function drawElement(ctx: CanvasRenderingContext2D, element: WhiteboardElement) {
  switch (element.type) {
    case 'stroke':
      drawStroke(ctx, element);
      break;
    case 'rectangle':
    case 'ellipse':
      drawShape(ctx, element);
      break;
    case 'line':
    case 'arrow':
      drawLine(ctx, element);
      break;
    case 'text':
      drawText(ctx, element);
      break;
  }
}

export function drawSelectionBox(
  ctx: CanvasRenderingContext2D,
  elements: WhiteboardElement[],
  camera: Camera
) {
  const bbox = getSelectionBounds(elements);
  if (!bbox) return;

  ctx.save();
  ctx.strokeStyle = '#1B4965'; // Risograph Federal Blue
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
  streams: Map<string, RemoteStreamStroke>
) {
  streams.forEach((stream) => {
    drawStroke(ctx, {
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
    });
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

      if (validPoints.length === 1) {
        const age = now - validPoints[0].timestamp;
        const alpha = Math.max(0, 1 - age / DURATION);
        ctx.beginPath();
        ctx.arc(validPoints[0].point.x, validPoints[0].point.y, 4 * alpha, 0, Math.PI * 2);
        ctx.fillStyle = trail.color || '#E33E2B';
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
        ctx.strokeStyle = trail.color || '#E33E2B';
        ctx.lineWidth = 6 * alpha;
        ctx.globalAlpha = alpha * 0.85;
        ctx.shadowColor = trail.color || '#E33E2B';
        ctx.shadowBlur = 8 * alpha;
        ctx.stroke();
      }
    }
  });

  ctx.restore();
}

import {
  Camera,
  WhiteboardElement,
  StrokeElement,
  ShapeElement,
  LineElement,
  TextElement,
  StickyElement,
  BoundingBox,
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
  ctx.fillStyle = '#f8fafc'; // light slate background
  ctx.fillRect(0, 0, width, height);

  const gridSize = 24 * camera.zoom;
  if (gridSize > 6) {
    const offsetX = camera.x % gridSize;
    const offsetY = camera.y % gridSize;

    ctx.fillStyle = '#cbd5e1'; // subtle dot grid
    const dotRadius = camera.zoom > 1.5 ? 1.5 : 1;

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
  if (style === 'dashed') {
    ctx.setLineDash([width * 3, width * 2]);
  } else if (style === 'dotted') {
    ctx.setLineDash([width, width * 1.5]);
  } else {
    ctx.setLineDash([]);
  }
}

export function drawStroke(ctx: CanvasRenderingContext2D, element: StrokeElement) {
  if (element.points.length === 0) return;

  ctx.save();
  ctx.strokeStyle = element.color;
  ctx.lineWidth = element.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (element.isHighlighter) {
    ctx.globalAlpha = 0.35;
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
    // Smooth quadratic curve through midpoints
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

  if (element.type === 'rectangle') {
    const radius = Math.min(element.borderRadius ?? 8, w / 2, h / 2);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);

    if (element.fill && element.fill !== 'transparent') {
      ctx.fillStyle = element.fill;
      ctx.fill();
    }
    if (element.strokeWidth > 0 && element.color !== 'transparent') {
      ctx.stroke();
    }
  } else if (element.type === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, Math.max(w / 2, 0.1), Math.max(h / 2, 0.1), 0, 0, Math.PI * 2);

    if (element.fill && element.fill !== 'transparent') {
      ctx.fillStyle = element.fill;
      ctx.fill();
    }
    if (element.strokeWidth > 0 && element.color !== 'transparent') {
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawLine(ctx: CanvasRenderingContext2D, element: LineElement) {
  ctx.save();
  ctx.strokeStyle = element.color;
  ctx.lineWidth = element.strokeWidth;
  ctx.lineCap = 'round';
  setStrokeStyle(ctx, element.strokeStyle, element.strokeWidth);

  ctx.beginPath();
  ctx.moveTo(element.x1, element.y1);
  ctx.lineTo(element.x2, element.y2);
  ctx.stroke();

  if (element.type === 'arrow') {
    // Draw arrowhead
    const angle = Math.atan2(element.y2 - element.y1, element.x2 - element.x1);
    const headLen = Math.max(element.strokeWidth * 3.5, 12);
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

  ctx.restore();
}

export function drawText(ctx: CanvasRenderingContext2D, element: TextElement) {
  if (!element.text) return;
  ctx.save();
  const fontStyle = element.italic ? 'italic ' : '';
  const fontWeight = element.bold ? 'bold ' : 'normal ';
  ctx.font = `${fontStyle}${fontWeight}${element.fontSize}px ${element.fontFamily || 'sans-serif'}`;
  ctx.fillStyle = element.color;
  ctx.textBaseline = 'top';

  const lines = element.text.split('\n');
  const lineHeight = element.fontSize * 1.3;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], element.x, element.y + i * lineHeight);
  }

  ctx.restore();
}

export function drawSticky(ctx: CanvasRenderingContext2D, element: StickyElement) {
  ctx.save();
  const x = element.x;
  const y = element.y;
  const w = Math.max(element.width, 100);
  const h = Math.max(element.height, 100);

  // Soft drop shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.12)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 4;

  // Background note
  ctx.fillStyle = element.color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();

  // Reset shadow for content
  ctx.shadowColor = 'transparent';

  // Subtle top tape/header accent
  ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 16, [6, 6, 0, 0]);
  ctx.fill();

  // Inner text
  const fontSize = element.fontSize || 16;
  ctx.font = `${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.fillStyle = element.textColor || '#1f2937';
  ctx.textBaseline = 'top';

  const pad = 12;
  const textW = w - pad * 2;
  const lines: string[] = [];

  const rawLines = (element.text || '').split('\n');
  for (const rawLine of rawLines) {
    const words = rawLine.split(' ');
    let currentLine = '';
    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const metrics = ctx.measureText(testLine);
      if (metrics.width > textW && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    lines.push(currentLine);
  }

  const lineHeight = fontSize * 1.35;
  const maxLines = Math.floor((h - pad - 20) / lineHeight);
  const displayLines = lines.slice(0, maxLines);

  for (let i = 0; i < displayLines.length; i++) {
    ctx.fillText(displayLines[i], x + pad, y + 24 + i * lineHeight);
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
    case 'sticky':
      drawSticky(ctx, element);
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
  ctx.strokeStyle = '#3b82f6'; // vibrant blue
  ctx.lineWidth = 1.5 / camera.zoom;
  ctx.setLineDash([4 / camera.zoom, 4 / camera.zoom]);

  const pad = 4 / camera.zoom;
  ctx.strokeRect(bbox.x - pad, bbox.y - pad, bbox.width + pad * 2, bbox.height + pad * 2);

  // Handles
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 1.5 / camera.zoom;
  const handleSize = 8 / camera.zoom;

  const handles = getResizeHandles(bbox);
  for (const h of handles) {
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

  ctx.fillStyle = 'rgba(59, 130, 246, 0.08)';
  ctx.fillRect(minX, minY, w, h);

  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 1 / camera.zoom;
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
    const color = user.color || '#ef4444';

    // Draw SVG-like cursor arrow
    ctx.save();
    ctx.translate(x, y);
    const scale = 1 / camera.zoom;
    ctx.scale(scale, scale);

    // Cursor pointer path
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 16);
    ctx.lineTo(4.5, 12);
    ctx.lineTo(8.5, 20);
    ctx.lineTo(11, 19);
    ctx.lineTo(7, 11);
    ctx.lineTo(13, 11);
    ctx.closePath();

    ctx.fill();
    ctx.stroke();

    // User name badge
    const badgeText = user.name || 'Anonymous';
    ctx.font = 'bold 11px sans-serif';
    const textWidth = ctx.measureText(badgeText).width;
    const badgeHeight = 18;
    const badgeWidth = textWidth + 12;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(14, 12, badgeWidth, badgeHeight, 4);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 20, 12 + badgeHeight / 2);

    ctx.restore();
  }
  ctx.restore();
}

export function drawLaserTrails(
  ctx: CanvasRenderingContext2D,
  trails: LaserTrail[],
  now: number
) {
  const DURATION = 1500; // ms trail lifetime
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const trail of trails) {
    const validPoints = trail.points.filter(p => now - p.timestamp < DURATION);
    if (validPoints.length < 2) continue;

    for (let i = 0; i < validPoints.length - 1; i++) {
      const p1 = validPoints[i];
      const p2 = validPoints[i + 1];
      const age = now - p2.timestamp;
      const alpha = Math.max(0, 1 - age / DURATION);

      ctx.beginPath();
      ctx.moveTo(p1.point.x, p1.point.y);
      ctx.lineTo(p2.point.x, p2.point.y);
      ctx.strokeStyle = trail.color || '#ef4444';
      ctx.lineWidth = 6 * alpha;
      ctx.globalAlpha = alpha * 0.8;
      ctx.shadowColor = trail.color || '#ef4444';
      ctx.shadowBlur = 10 * alpha;
      ctx.stroke();
    }
  }

  ctx.restore();
}

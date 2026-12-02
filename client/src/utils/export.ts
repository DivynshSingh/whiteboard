import { WhiteboardElement } from '../types';
import { getSelectionBounds } from './geometry';
import { drawElement } from './renderer';

export function exportToPNG(
  elements: WhiteboardElement[],
  fileName = 'whiteboard-export.png',
  backgroundColor: string | null = '#F4F1EA'
) {
  if (elements.length === 0) {
    alert('Canvas is empty. Draw something before exporting!');
    return;
  }

  const bounds = getSelectionBounds(elements);
  if (!bounds) return;

  const padding = 40;
  const width = bounds.width + padding * 2;
  const height = bounds.height + padding * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  if (backgroundColor) {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, width, height);
  }

  // Translate canvas to elements offset
  ctx.save();
  ctx.translate(-bounds.x + padding, -bounds.y + padding);

  for (const el of elements) {
    drawElement(ctx, el);
  }

  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function exportToJSON(elements: WhiteboardElement[], roomName = 'whiteboard') {
  const data = JSON.stringify({
    version: 1,
    exportedAt: new Date().toISOString(),
    elements
  }, null, 2);

  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${roomName}-backup.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function importFromJSON(file: File): Promise<WhiteboardElement[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target?.result as string);
        if (Array.isArray(parsed.elements)) {
          resolve(parsed.elements);
        } else if (Array.isArray(parsed)) {
          resolve(parsed);
        } else {
          reject(new Error('Invalid whiteboard file format'));
        }
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

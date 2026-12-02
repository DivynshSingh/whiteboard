export interface Point {
  x: number;
  y: number;
}

export type ToolType =
  | 'select'
  | 'pan'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'text'
  | 'laser';

export interface BaseElement {
  id: string;
  creatorId: string;
  createdAt: number;
  updatedAt: number;
}

export interface StrokeElement extends BaseElement {
  type: 'stroke';
  points: Point[];
  color: string;
  width: number;
  opacity: number;
  isHighlighter?: boolean;
}

export interface ShapeElement extends BaseElement {
  type: 'rectangle' | 'ellipse';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  fill: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  borderRadius?: number;
}

export interface LineElement extends BaseElement {
  type: 'line' | 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
}

export interface TextElement extends BaseElement {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  bold?: boolean;
  italic?: boolean;
}

export type WhiteboardElement =
  | StrokeElement
  | ShapeElement
  | LineElement
  | TextElement;

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface User {
  id: string;
  name: string;
  color: string;
  cursor?: Point | null;
}

export interface RemoteStreamStroke {
  userId: string;
  strokeId: string;
  points: Point[];
  color: string;
  width: number;
  isHighlighter?: boolean;
}

export interface LaserTrail {
  id: string;
  userId: string;
  userName: string;
  color: string;
  points: { point: Point; timestamp: number }[];
  ended?: boolean;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ResizeHandle = 'tl' | 'tr' | 'bl' | 'br' | 'edge-t' | 'edge-b' | 'edge-l' | 'edge-r' | 'p1' | 'p2';

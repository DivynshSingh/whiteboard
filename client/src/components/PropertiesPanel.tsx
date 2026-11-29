import React, { useState } from 'react';
import { ToolType, WhiteboardElement } from '../types';
import { Bold, Italic, Trash2, Copy, ChevronDown, ChevronUp, Sliders } from 'lucide-react';

interface PropertiesPanelProps {
  currentTool: ToolType;
  selectedElements: WhiteboardElement[];
  strokeColor: string;
  onChangeStrokeColor: (color: string) => void;
  fillColor: string;
  onChangeFillColor: (fill: string) => void;
  strokeWidth: number;
  onChangeStrokeWidth: (width: number) => void;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  onChangeStrokeStyle: (style: 'solid' | 'dashed' | 'dotted') => void;
  stickyColor: string;
  onChangeStickyColor: (color: string) => void;
  fontSize: number;
  onChangeFontSize: (size: number) => void;
  isBold: boolean;
  onToggleBold: () => void;
  isItalic: boolean;
  onToggleItalic: () => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
}

const STROKE_COLORS = [
  '#000000', '#64748b', '#ef4444', '#f97316', '#eab308',
  '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'
];

const STICKY_COLORS = [
  { name: 'Yellow', bg: '#fef08a', text: '#854d0e' },
  { name: 'Blue', bg: '#bae6fd', text: '#0369a1' },
  { name: 'Green', bg: '#bbf7d0', text: '#15803d' },
  { name: 'Pink', bg: '#fbcfe8', text: '#be185d' },
  { name: 'Orange', bg: '#fed7aa', text: '#c2410c' },
  { name: 'Purple', bg: '#e9d5ff', text: '#6b21a8' }
];

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  currentTool,
  selectedElements,
  strokeColor,
  onChangeStrokeColor,
  fillColor,
  onChangeFillColor,
  strokeWidth,
  onChangeStrokeWidth,
  strokeStyle,
  onChangeStrokeStyle,
  stickyColor,
  onChangeStickyColor,
  fontSize,
  onChangeFontSize,
  isBold,
  onToggleBold,
  isItalic,
  onToggleItalic,
  onDeleteSelected,
  onDuplicateSelected
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const hasSelection = selectedElements.length > 0;
  const isStickyMode = currentTool === 'sticky' || selectedElements.some(e => e.type === 'sticky');
  const isTextMode = currentTool === 'text' || selectedElements.some(e => e.type === 'text');
  const isShapeMode =
    ['rectangle', 'ellipse', 'line', 'arrow'].includes(currentTool) ||
    selectedElements.some(e => ['rectangle', 'ellipse', 'line', 'arrow'].includes(e.type));
  const isPenMode = currentTool === 'pen' || currentTool === 'highlighter' || selectedElements.some(e => e.type === 'stroke');

  // If no relevant tool is selected and no element selected, we can hide or keep minimal
  if (currentTool === 'pan' || currentTool === 'eraser' || currentTool === 'laser' || currentTool === 'select') {
    if (!hasSelection) return null;
  }

  return (
    <aside className="absolute left-2 sm:left-4 top-28 sm:top-20 z-20 bg-white/95 backdrop-blur-md p-2.5 sm:p-3 rounded-2xl shadow-lg border border-slate-200/90 w-48 sm:w-56 flex flex-col gap-2.5 text-xs transition-all">
      {/* Header with collapse button */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold text-slate-700 text-[11px]">
          <Sliders size={13} className="text-blue-600" />
          <span>{hasSelection ? `${selectedElements.length} Selected` : 'Style Options'}</span>
        </div>
        <div className="flex items-center gap-1">
          {hasSelection && (
            <>
              <button
                onClick={onDuplicateSelected}
                className="p-1 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                title="Duplicate (Ctrl+D)"
              >
                <Copy size={13} />
              </button>
              <button
                onClick={onDeleteSelected}
                className="p-1 rounded text-rose-600 hover:bg-rose-50"
                title="Delete"
              >
                <Trash2 size={13} />
              </button>
            </>
          )}
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            title={isCollapsed ? 'Expand panel' : 'Collapse panel'}
          >
            {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="flex flex-col gap-3">
          {/* Sticky Note Palette */}
          {isStickyMode && (
            <div>
              <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                Note Color
              </label>
              <div className="grid grid-cols-6 gap-1">
                {STICKY_COLORS.map(c => (
                  <button
                    key={c.bg}
                    onClick={() => onChangeStickyColor(c.bg)}
                    className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md border border-slate-300 shadow-2xs transition-transform ${
                      stickyColor === c.bg ? 'scale-110 ring-2 ring-blue-500' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.bg }}
                    title={c.name}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Stroke Color */}
          {!isStickyMode && (isPenMode || isShapeMode || isTextMode || hasSelection) && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                  {isTextMode ? 'Text Color' : 'Stroke Color'}
                </label>
                <input
                  type="color"
                  value={strokeColor}
                  onChange={(e) => onChangeStrokeColor(e.target.value)}
                  className="w-4 h-4 sm:w-5 sm:h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                  title="Custom Color"
                />
              </div>
              <div className="grid grid-cols-5 gap-1">
                {STROKE_COLORS.map(c => (
                  <button
                    key={c}
                    onClick={() => onChangeStrokeColor(c)}
                    className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full border border-slate-300 shadow-2xs transition-transform ${
                      strokeColor === c ? 'scale-110 ring-2 ring-blue-500' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Fill Color for Shapes */}
          {isShapeMode && (
            <div>
              <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                Fill
              </label>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => onChangeFillColor('transparent')}
                  className={`flex-1 py-1 px-1 text-center text-[10px] sm:text-[11px] font-medium rounded-lg border transition-colors ${
                    fillColor === 'transparent' ? 'bg-blue-50 border-blue-500 text-blue-700 font-semibold' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  None
                </button>
                <button
                  onClick={() => onChangeFillColor(`${strokeColor}22`)}
                  className={`flex-1 py-1 px-1 text-center text-[10px] sm:text-[11px] font-medium rounded-lg border transition-colors ${
                    fillColor.endsWith('22') ? 'bg-blue-50 border-blue-500 text-blue-700 font-semibold' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Tint
                </button>
                <button
                  onClick={() => onChangeFillColor(strokeColor)}
                  className={`flex-1 py-1 px-1 text-center text-[10px] sm:text-[11px] font-medium rounded-lg border transition-colors ${
                    fillColor === strokeColor && fillColor !== 'transparent' ? 'bg-blue-50 border-blue-500 text-blue-700 font-semibold' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Solid
                </button>
              </div>
            </div>
          )}

          {/* Stroke Width */}
          {(isPenMode || isShapeMode) && !isStickyMode && (
            <div>
              <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                Stroke Width
              </label>
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 sm:p-1 rounded-xl">
                {[2, 4, 8, 14].map(w => (
                  <button
                    key={w}
                    onClick={() => onChangeStrokeWidth(w)}
                    className={`flex-1 py-1 sm:py-1.5 flex items-center justify-center rounded-lg transition-colors ${
                      strokeWidth === w ? 'bg-white shadow-2xs font-bold text-blue-600' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <div
                      className="rounded-full bg-current"
                      style={{ width: Math.max(w * 1.2, 3), height: Math.max(w * 1.2, 3) }}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Stroke Style (Solid / Dashed / Dotted) */}
          {isShapeMode && (
            <div>
              <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                Stroke Style
              </label>
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 sm:p-1 rounded-xl">
                {(['solid', 'dashed', 'dotted'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => onChangeStrokeStyle(s)}
                    className={`flex-1 py-1 text-[10px] sm:text-[11px] capitalize rounded-lg transition-colors ${
                      strokeStyle === s ? 'bg-white shadow-2xs font-semibold text-blue-600' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Text Options */}
          {isTextMode && (
            <div>
              <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                Typography
              </label>
              <div className="flex items-center gap-1 mb-1.5">
                {[16, 20, 28, 36].map(s => (
                  <button
                    key={s}
                    onClick={() => onChangeFontSize(s)}
                    className={`flex-1 py-1 text-center text-xs rounded-lg transition-colors ${
                      fontSize === s ? 'bg-blue-600 text-white font-bold' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={onToggleBold}
                  className={`flex-1 py-1 flex items-center justify-center rounded-lg border transition-colors ${
                    isBold ? 'bg-blue-50 border-blue-500 text-blue-700 font-bold' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Bold size={13} />
                </button>
                <button
                  onClick={onToggleItalic}
                  className={`flex-1 py-1 flex items-center justify-center rounded-lg border transition-colors ${
                    isItalic ? 'bg-blue-50 border-blue-500 text-blue-700 font-bold' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Italic size={13} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};

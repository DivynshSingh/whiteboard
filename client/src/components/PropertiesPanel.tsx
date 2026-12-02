import React, { useState } from 'react';
import { ToolType, WhiteboardElement } from '../types';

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
  fontSize: number;
  onChangeFontSize: (size: number) => void;
  isBold: boolean;
  onToggleBold: () => void;
  isItalic: boolean;
  onToggleItalic: () => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
}

const INK_SWATCHES = ['#181816', '#E33E2B', '#1B4965', '#C25E38', '#F4D35E', '#2D6A4F'];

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
  fontSize,
  onChangeFontSize,
  isBold,
  onToggleBold,
  isItalic,
  onToggleItalic,
  onDeleteSelected,
  onDuplicateSelected
}) => {
  const [isEditingWidth, setIsEditingWidth] = useState(false);
  const [draftWidth, setDraftWidth] = useState(String(strokeWidth));

  const hasSelection = selectedElements.length > 0;
  const isText = currentTool === 'text' || selectedElements.some((e) => e.type === 'text');
  const hasFill =
    currentTool === 'rectangle' ||
    currentTool === 'ellipse' ||
    selectedElements.some((e) => e.type === 'rectangle' || e.type === 'ellipse');
  const isShapeOrLine =
    ['rectangle', 'ellipse', 'line', 'arrow'].includes(currentTool) ||
    selectedElements.some((e) => ['rectangle', 'ellipse', 'line', 'arrow'].includes(e.type));
  const isStroke = currentTool === 'pen' || currentTool === 'highlighter' || selectedElements.some((e) => e.type === 'stroke');

  if (!hasSelection && !isText && !isShapeOrLine && !isStroke) return null;

  const handleWidthChange = (val: string) => {
    setDraftWidth(val);
    const parsed = parseInt(val, 10);
    if (!Number.isNaN(parsed)) {
      onChangeStrokeWidth(Math.max(0, Math.min(24, parsed)));
    }
  };

  const handleWidthBlur = () => {
    setIsEditingWidth(false);
    const parsed = parseInt(draftWidth, 10);
    const clamped = Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(24, parsed));
    setDraftWidth(String(clamped));
    onChangeStrokeWidth(clamped);
  };

  return (
    <aside className="absolute left-3 top-26 z-20 bg-[#F4F1EA] border-2 border-[#181816] riso-shadow-sm p-2 flex flex-col gap-2 font-mono-riso text-[10px]">
      {hasSelection && (
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b-2 border-[#181816]">
          <span className="font-bold">{selectedElements.length} SEL</span>
          <div className="flex gap-1">
            <button onClick={onDuplicateSelected} className="px-1.5 py-0.5 bg-white border border-[#181816] hover:bg-[#F4D35E]">
              DUP
            </button>
            <button onClick={onDeleteSelected} className="px-1.5 py-0.5 bg-[#E33E2B] text-white border border-[#181816]">
              DEL
            </button>
          </div>
        </div>
      )}

      {/* Swatches */}
      <div className="flex items-center gap-1">
        {INK_SWATCHES.map((c) => (
          <button
            key={c}
            onClick={() => onChangeStrokeColor(c)}
            className={`w-4 h-4 border border-[#181816] ${strokeColor === c ? 'ring-2 ring-[#E33E2B] ring-offset-1' : ''}`}
            style={{ backgroundColor: c }}
          />
        ))}
        <input
          type="color"
          value={strokeColor}
          onChange={(e) => onChangeStrokeColor(e.target.value)}
          className="w-4 h-4 p-0 border border-[#181816] bg-transparent cursor-pointer"
          title="Custom ink"
        />
      </div>

      {/* Stroke width (0-24) & style */}
      {(isStroke || isShapeOrLine) && (
        <div className="flex items-center gap-1.5">
          <label className="font-bold text-[#181816]">PX</label>
          <input
            type="number"
            min={0}
            max={24}
            value={isEditingWidth ? draftWidth : String(strokeWidth)}
            onFocus={() => {
              setIsEditingWidth(true);
              setDraftWidth(String(strokeWidth));
            }}
            onChange={(e) => handleWidthChange(e.target.value)}
            onBlur={handleWidthBlur}
            className="w-12 px-1.5 py-0.5 bg-white border border-[#181816] text-[#181816] focus:outline-none focus:bg-[#FFFDF7]"
            title="Stroke width (0-24)"
          />
          {isShapeOrLine && (
            <button
              onClick={() =>
                onChangeStrokeStyle(
                  strokeStyle === 'solid' ? 'dashed' : strokeStyle === 'dashed' ? 'dotted' : 'solid'
                )
              }
              className="px-1.5 py-0.5 bg-white border border-[#181816] hover:bg-[#F4D35E] uppercase ml-auto"
            >
              {strokeStyle.slice(0, 3)}
            </button>
          )}
        </div>
      )}

      {/* Fill (rectangles & ellipses only) */}
      {hasFill && (
        <div className="flex gap-1">
          {[
            { label: 'NO FILL', val: 'transparent' },
            { label: 'TINT', val: `${strokeColor}33` },
            { label: 'SOLID', val: strokeColor }
          ].map((f) => (
            <button
              key={f.label}
              onClick={() => onChangeFillColor(f.val)}
              className={`flex-1 px-1 py-0.5 border border-[#181816] ${
                (f.val === 'transparent' && fillColor === 'transparent') ||
                (f.val.endsWith('33') && fillColor.endsWith('33')) ||
                (f.val === strokeColor && fillColor === strokeColor)
                  ? 'bg-[#1B4965] text-white'
                  : 'bg-white hover:bg-[#F4D35E]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Typography */}
      {isText && (
        <div className="flex items-center gap-1">
          {[16, 20, 28, 36].map((s) => (
            <button
              key={s}
              onClick={() => onChangeFontSize(s)}
              className={`px-1.5 py-0.5 border border-[#181816] ${
                fontSize === s ? 'bg-[#181816] text-[#F4D35E]' : 'bg-white hover:bg-[#F4D35E]'
              }`}
            >
              {s}
            </button>
          ))}
          <button
            onClick={onToggleBold}
            className={`px-1.5 py-0.5 border border-[#181816] font-bold ${
              isBold ? 'bg-[#E33E2B] text-white' : 'bg-white'
            }`}
          >
            B
          </button>
          <button
            onClick={onToggleItalic}
            className={`px-1.5 py-0.5 border border-[#181816] italic ${
              isItalic ? 'bg-[#E33E2B] text-white' : 'bg-white'
            }`}
          >
            I
          </button>
        </div>
      )}
    </aside>
  );
};

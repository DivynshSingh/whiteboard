import React from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import type { IconSvgElement } from '@hugeicons/react';
import {
  Cursor02Icon,
  HandIcon,
  PencilEdit01Icon,
  HighlighterIcon,
  EraserIcon,
  SquareIcon,
  CircleIcon,
  ArrowRight02Icon,
  SlashIcon,
  TextIcon,
  MagicWand01Icon,
  CenterFocusIcon
} from '@hugeicons/core-free-icons';
import { ToolType } from '../types';

interface ToolbarProps {
  currentTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  onReposition: () => void;
}

const TOOLS: { id: ToolType; label: string; key: string; icon: IconSvgElement }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: Cursor02Icon },
  { id: 'pan', label: 'Pan', key: 'H', icon: HandIcon },
  { id: 'pen', label: 'Pen', key: 'P', icon: PencilEdit01Icon },
  { id: 'highlighter', label: 'Marker', key: 'Shift+P', icon: HighlighterIcon },
  { id: 'eraser', label: 'Eraser', key: 'E', icon: EraserIcon },
  { id: 'rectangle', label: 'Box', key: 'R', icon: SquareIcon },
  { id: 'ellipse', label: 'Circle', key: 'O', icon: CircleIcon },
  { id: 'arrow', label: 'Arrow', key: 'A', icon: ArrowRight02Icon },
  { id: 'line', label: 'Line', key: 'L', icon: SlashIcon },
  { id: 'text', label: 'Text', key: 'T', icon: TextIcon },
  { id: 'laser', label: 'Laser', key: 'K', icon: MagicWand01Icon }
];

export const Toolbar: React.FC<ToolbarProps> = ({
  currentTool,
  onSelectTool,
  onReposition
}) => {
  return (
    <div className="absolute top-[2.9rem] left-1/2 -translate-x-1/2 z-20 flex items-center bg-[#F4F1EA] border-2 border-[#181816] riso-shadow max-w-[96vw] overflow-x-auto">
      {TOOLS.map((tool, i) => {
        const active = currentTool === tool.id;

        return (
          <button
            key={tool.id}
            onClick={() => onSelectTool(tool.id)}
            className={`px-2 py-1.5 flex items-center gap-1 font-mono-riso text-[0.65rem] font-bold whitespace-nowrap transition-colors ${
              i > 0 ? 'border-l-2 border-[#181816]' : ''
            } ${
              active
                ? 'bg-[#E33E2B] text-white'
                : 'bg-[#F4F1EA] text-[#181816] hover:bg-[#F4D35E]'
            }`}
            title={`${tool.label} (${tool.key})`}
          >
            <HugeiconsIcon
              icon={tool.icon}
              size={16}
              className="w-4 h-4 shrink-0"
              strokeWidth={2}
            />
            <span className={`hidden md:inline text-[0.58rem] ${active ? 'text-[#F4D35E]' : 'text-[#6B675E]'}`}>
              {tool.key === 'Shift+P' ? '⇧P' : tool.key}
            </span>
          </button>
        );
      })}

      {/* Reposition camera to last element edited by YOU */}
      <button
        onClick={onReposition}
        className="px-2 py-1.5 flex items-center gap-1 font-mono-riso text-[0.65rem] font-bold whitespace-nowrap border-l-2 border-[#181816] bg-[#EAE5D9] text-[#181816] hover:bg-[#F4D35E] active:bg-[#1B4965] active:text-white transition-colors"
        title="Reposition to your last edited element (F)"
      >
        <HugeiconsIcon
          icon={CenterFocusIcon}
          size={16}
          className="w-4 h-4 shrink-0"
          strokeWidth={2}
        />
        <span className="hidden md:inline text-[0.58rem] text-[#1B4965]">F</span>
      </button>
    </div>
  );
};

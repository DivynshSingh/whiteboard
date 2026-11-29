import React from 'react';
import {
  MousePointer,
  Hand,
  Pencil,
  Highlighter,
  Square,
  Circle,
  MoveRight,
  Minus,
  Type,
  StickyNote,
  Flame,
  Eraser
} from 'lucide-react';
import { ToolType } from '../types';

interface ToolbarProps {
  currentTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
}

interface ToolConfig {
  id: ToolType;
  label: string;
  icon: React.ComponentType<{ size: number; className?: string }>;
  shortcut: string;
}

export const Toolbar: React.FC<ToolbarProps> = ({ currentTool, onSelectTool }) => {
  const tools: ToolConfig[] = [
    { id: 'select', label: 'Select / Move', icon: MousePointer, shortcut: 'V' },
    { id: 'pan', label: 'Hand / Pan', icon: Hand, shortcut: 'H' },
    { id: 'pen', label: 'Pen', icon: Pencil, shortcut: 'P' },
    { id: 'highlighter', label: 'Highlighter', icon: Highlighter, shortcut: 'Shift+P' },
    { id: 'eraser', label: 'Eraser', icon: Eraser, shortcut: 'E' },
    { id: 'rectangle', label: 'Rectangle', icon: Square, shortcut: 'R' },
    { id: 'ellipse', label: 'Ellipse', icon: Circle, shortcut: 'O' },
    { id: 'arrow', label: 'Arrow', icon: MoveRight, shortcut: 'A' },
    { id: 'line', label: 'Line', icon: Minus, shortcut: 'L' },
    { id: 'text', label: 'Text', icon: Type, shortcut: 'T' },
    { id: 'sticky', label: 'Sticky Note', icon: StickyNote, shortcut: 'S' },
    { id: 'laser', label: 'Laser Pointer', icon: Flame, shortcut: 'K' }
  ];

  return (
    <div className="absolute top-14 sm:top-16 left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5 sm:gap-1 bg-white/95 backdrop-blur-md px-1.5 sm:px-2 py-1 sm:py-1.5 rounded-2xl shadow-lg border border-slate-200/80 max-w-[96vw] overflow-x-auto">
      {tools.map((tool, index) => {
        const Icon = tool.icon;
        const isActive = currentTool === tool.id;

        // Group separators
        const showSeparator = index === 1 || index === 4 || index === 8 || index === 10;

        return (
          <React.Fragment key={tool.id}>
            <button
              onClick={() => onSelectTool(tool.id)}
              className={`relative p-2 rounded-xl transition-all duration-150 flex items-center justify-center group ${
                isActive
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 scale-105'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 active:scale-95'
              }`}
              title={`${tool.label} (${tool.shortcut})`}
            >
              <Icon size={18} />
              
              {/* Tooltip on hover */}
              <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity bg-slate-900 text-white text-[10px] font-medium py-1 px-2 rounded-md whitespace-nowrap shadow-md z-40">
                {tool.label} <span className="text-slate-400 font-mono">({tool.shortcut})</span>
              </div>
            </button>
            {showSeparator && <div className="h-5 w-px bg-slate-200 mx-0.5" />}
          </React.Fragment>
        );
      })}
    </div>
  );
};

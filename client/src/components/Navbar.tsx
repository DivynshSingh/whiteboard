import React, { useState } from 'react';
import {
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  Upload,
  Trash2,
  Copy,
  Check,
  Users,
  Sparkles
} from 'lucide-react';
import { Camera, User, WhiteboardElement } from '../types';
import { exportToPNG, exportToJSON, importFromJSON } from '../utils/export';

interface NavbarProps {
  roomId: string;
  currentUser: User;
  users: User[];
  camera: Camera;
  onCameraChange: (camera: Camera) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  elements: WhiteboardElement[];
  onImportElements: (elements: WhiteboardElement[]) => void;
  onUpdateCurrentUser: (user: Partial<User>) => void;
  onResetView: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  roomId,
  currentUser,
  users,
  camera,
  onCameraChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClear,
  elements,
  onImportElements,
  onUpdateCurrentUser,
  onResetView
}) => {
  const [copied, setCopied] = useState(false);
  const [showUsersModal, setShowUsersModal] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempName, setTempName] = useState(currentUser.name);

  const copyRoomLink = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleZoom = (factor: number) => {
    const newZoom = Math.max(0.1, Math.min(5, camera.zoom * factor));
    onCameraChange({ ...camera, zoom: newZoom });
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const imported = await importFromJSON(file);
        onImportElements(imported);
      } catch (err) {
        alert('Failed to load JSON file.');
      }
    }
  };

  const colorPresets = [
    '#3b82f6', '#ef4444', '#10b981', '#f59e0b',
    '#8b5cf6', '#ec4899', '#06b6d4', '#64748b'
  ];

  return (
    <header className="absolute top-0 left-0 right-0 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between z-30 shadow-xs">
      {/* Left: Brand & Room */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 font-bold text-slate-800 text-base">
          <div className="w-8 h-8 rounded-lg bg-linear-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-xs">
            <Sparkles size={18} />
          </div>
          <span className="hidden sm:inline">CollabBoard</span>
        </div>

        <div className="h-4 w-px bg-slate-300 mx-1" />

        {/* Room Share Badge */}
        <button
          onClick={copyRoomLink}
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition-colors"
          title="Click to copy invite link"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Room: <strong className="font-semibold text-slate-900">{roomId}</strong></span>
          {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} className="text-slate-500" />}
        </button>
      </div>

      {/* Middle: Undo / Redo & Zoom Viewport Controls (hidden on small phones to preserve space) */}
      <div className="hidden sm:flex items-center gap-1 bg-slate-100/90 rounded-xl p-1 border border-slate-200 shadow-2xs">
        <button
          onClick={onUndo}
          disabled={!canUndo}
          className={`p-1.5 rounded-lg transition-colors ${
            canUndo ? 'text-slate-700 hover:bg-white hover:shadow-2xs active:scale-95' : 'text-slate-300 cursor-not-allowed'
          }`}
          title="Undo (Ctrl+Z)"
        >
          <Undo2 size={16} />
        </button>
        <button
          onClick={onRedo}
          disabled={!canRedo}
          className={`p-1.5 rounded-lg transition-colors ${
            canRedo ? 'text-slate-700 hover:bg-white hover:shadow-2xs active:scale-95' : 'text-slate-300 cursor-not-allowed'
          }`}
          title="Redo (Ctrl+Y)"
        >
          <Redo2 size={16} />
        </button>

        <div className="h-4 w-px bg-slate-300 mx-1" />

        <button
          onClick={() => handleZoom(0.85)}
          className="p-1.5 text-slate-700 hover:bg-white hover:shadow-2xs rounded-lg transition-colors active:scale-95"
          title="Zoom Out"
        >
          <ZoomOut size={16} />
        </button>

        <button
          onClick={onResetView}
          className="px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-white hover:shadow-2xs rounded-lg transition-colors min-w-[50px] text-center"
          title="Click to reset view (100%)"
        >
          {Math.round(camera.zoom * 100)}%
        </button>

        <button
          onClick={() => handleZoom(1.15)}
          className="p-1.5 text-slate-700 hover:bg-white hover:shadow-2xs rounded-lg transition-colors active:scale-95"
          title="Zoom In"
        >
          <ZoomIn size={16} />
        </button>

        <button
          onClick={onResetView}
          className="p-1.5 text-slate-700 hover:bg-white hover:shadow-2xs rounded-lg transition-colors active:scale-95"
          title="Reset to Center"
        >
          <Maximize2 size={15} />
        </button>
      </div>

      {/* Right: Collaborators, Export, Clear */}
      <div className="flex items-center gap-2">
        {/* Collaborators Avatar Stack */}
        <div className="relative">
          <button
            onClick={() => setShowUsersModal(!showUsersModal)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition-colors text-xs font-medium"
            title="Online collaborators"
          >
            <Users size={14} className="text-blue-600" />
            <span>{users.length} online</span>
          </button>

          {/* User List Popup */}
          {showUsersModal && (
            <div className="absolute right-0 top-10 w-64 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50 text-xs">
              <div className="font-semibold text-slate-800 pb-2 border-b border-slate-100 flex justify-between items-center">
                <span>Collaborators ({users.length})</span>
                <span className="text-[10px] text-slate-400">Live</span>
              </div>
              <div className="max-h-48 overflow-y-auto py-2 space-y-1.5">
                {users.map((u) => {
                  const isMe = u.id === currentUser.id;
                  return (
                    <div key={u.id} className="flex items-center justify-between px-2 py-1 rounded-lg bg-slate-50">
                      <div className="flex items-center gap-2 truncate">
                        <div
                          className="w-3.5 h-3.5 rounded-full shrink-0 shadow-2xs"
                          style={{ backgroundColor: u.color }}
                        />
                        <span className="font-medium text-slate-700 truncate">
                          {u.name} {isMe && '(You)'}
                        </span>
                      </div>
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    </div>
                  );
                })}
              </div>

              {/* Edit my profile */}
              <div className="pt-2 border-t border-slate-100 mt-1">
                <div className="text-[11px] font-medium text-slate-600 mb-1">Your Name & Color:</div>
                <div className="flex gap-1.5 mb-2">
                  <input
                    type="text"
                    value={tempName}
                    onChange={(e) => setTempName(e.target.value)}
                    onBlur={() => onUpdateCurrentUser({ name: tempName.trim() || 'Anonymous' })}
                    className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded-md focus:outline-blue-500"
                    placeholder="Your name"
                  />
                </div>
                <div className="flex items-center gap-1">
                  {colorPresets.map((c) => (
                    <button
                      key={c}
                      onClick={() => onUpdateCurrentUser({ color: c })}
                      className={`w-5 h-5 rounded-full transition-transform ${
                        currentUser.color === c ? 'scale-125 ring-2 ring-blue-500 ring-offset-1' : 'hover:scale-110'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Export / Import */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => exportToPNG(elements, `whiteboard-${roomId}.png`)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors"
            title="Export as PNG"
          >
            <Download size={14} />
            <span className="hidden md:inline">PNG</span>
          </button>

          <button
            onClick={() => exportToJSON(elements, roomId)}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors"
            title="Save JSON Backup"
          >
            <span className="hidden md:inline">JSON</span>
          </button>

          <label
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
            title="Import JSON Backup"
          >
            <Upload size={14} />
            <input type="file" accept=".json" onChange={handleFileImport} className="hidden" />
          </label>
        </div>

        {/* Clear Board */}
        <button
          onClick={onClear}
          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
          title="Clear canvas"
        >
          <Trash2 size={16} />
        </button>
      </div>
    </header>
  );
};

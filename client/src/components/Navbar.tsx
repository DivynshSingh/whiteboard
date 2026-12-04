import React, { useState, useRef, useEffect } from 'react';
import { Camera, User, WhiteboardElement } from '../types';
import { exportToPNG, exportToJSON, importFromJSON } from '../utils/export';
import { LobbyMode } from './JoinModal';

interface NavbarProps {
  isLocal: boolean;
  roomId: string;
  currentUser: User;
  users: User[];
  camera: Camera;
  onCameraChange: (camera: Camera) => void;
  onClear: () => void;
  elements: WhiteboardElement[];
  onImportElements: (elements: WhiteboardElement[]) => void;
  onUpdateCurrentUser: (user: Partial<User>) => void;
  onResetView: () => void;
  onOpenRoomModal: (mode: LobbyMode) => void;
  onSwitchToLocal: () => void;
}

const PRESET_COLORS = ['#E33E2B', '#1B4965', '#C25E38', '#2D6A4F', '#7B2CBF', '#181816'];

export const Navbar: React.FC<NavbarProps> = ({
  isLocal,
  roomId,
  currentUser,
  users,
  camera,
  onCameraChange,
  onClear,
  elements,
  onImportElements,
  onUpdateCurrentUser,
  onResetView,
  onOpenRoomModal,
  onSwitchToLocal
}) => {
  const [copied, setCopied] = useState(false);
  const [showRoomMenu, setShowRoomMenu] = useState(false);
  const [showUsers, setShowUsers] = useState(false);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [showExportSub, setShowExportSub] = useState(false);
  const [tempName, setTempName] = useState(currentUser.name);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const roomMenuRef = useRef<HTMLDivElement | null>(null);
  const fileMenuRef = useRef<HTMLDivElement | null>(null);
  const usersMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;

      if (roomMenuRef.current && !roomMenuRef.current.contains(target)) {
        setShowRoomMenu(false);
      }

      if (fileMenuRef.current && !fileMenuRef.current.contains(target)) {
        setShowFileMenu(false);
        setShowExportSub(false);
      }

      if (usersMenuRef.current && !usersMenuRef.current.contains(target)) {
        setShowUsers(false);
      }
    };

    document.addEventListener('pointerdown', onDocPointerDown);
    return () => document.removeEventListener('pointerdown', onDocPointerDown);
  }, []);

  const copyRoomLink = () => {
    if (isLocal) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
    navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const adjustZoom = (delta: number) => {
    const nextZoom = Math.round(Math.max(0.1, Math.min(5, camera.zoom + delta)) * 100) / 100;
    onCameraChange({ ...camera, zoom: nextZoom });
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      onImportElements(await importFromJSON(file));
    } catch {
      alert('Invalid JSON file.');
    }

    e.target.value = '';
  };

  return (
    <header className="absolute top-0 left-0 right-0 h-[2.4rem] bg-[#F4F1EA] border-b-2 border-[#181816] px-2.5 sm:px-3 flex items-center justify-between z-30 text-xs">
      {/* Left: Local / Room Switcher + Live Count */}
      <div className="flex items-center gap-1.5 min-w-0">
        <div
          className="relative"
          ref={roomMenuRef}
          onMouseEnter={() => setShowRoomMenu(true)}
          onMouseLeave={() => setShowRoomMenu(false)}
        >
          <button
            onClick={() => {
              if (isLocal) {
                setShowRoomMenu((p) => !p);
              } else {
                copyRoomLink();
              }
            }}
            className="font-mono-riso px-2.5 py-0.5 bg-white border-2 border-[#181816] hover:bg-[#F4D35E] text-[#181816] truncate max-w-[8rem] sm:max-w-none transition-colors font-semibold"
            title={isLocal ? 'Hover for room options' : 'Click to copy room invite URL'}
          >
            {isLocal ? 'Local' : copied ? 'COPIED!' : `RM:${roomId}`}
          </button>

          {showRoomMenu && (
            <div className="absolute left-0 top-full pt-1 w-40 z-50">
              <div className="bg-[#F4F1EA] border-2 border-[#181816] riso-shadow-sm flex flex-col font-mono-riso text-[0.7rem]">
                <button
                  onClick={() => {
                    setShowRoomMenu(false);
                    onOpenRoomModal('join');
                  }}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-[#F4D35E] border-b-2 border-[#181816]"
                >
                  Join A Room
                </button>

                <button
                  onClick={() => {
                    setShowRoomMenu(false);
                    onOpenRoomModal('create');
                  }}
                  className={`w-full px-2.5 py-1.5 text-left hover:bg-[#F4D35E] ${
                    !isLocal ? 'border-b-2 border-[#181816]' : ''
                  }`}
                >
                  Create Room
                </button>

                {!isLocal && (
                  <button
                    onClick={() => {
                      setShowRoomMenu(false);
                      onSwitchToLocal();
                    }}
                    className="w-full px-2.5 py-1.5 text-left hover:bg-[#F4D35E] text-[#1B4965] font-semibold"
                  >
                    Local Lobby
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="relative" ref={usersMenuRef}>
          <button
            onClick={() => setShowUsers((p) => !p)}
            className="font-mono-riso px-2 py-0.5 bg-[#1B4965] text-white border-2 border-[#181816] hover:bg-[#153a50] whitespace-nowrap"
          >
            {users.length} LIVE
          </button>

          {showUsers && (
            <div className="absolute left-0 top-full mt-1.5 w-60 bg-[#F4F1EA] border-2 border-[#181816] riso-shadow p-3 z-50 font-sans">
              <div className="font-mono-riso text-[0.7rem] font-bold uppercase border-b-2 border-[#181816] pb-1.5 mb-2 flex justify-between">
                <span>{isLocal ? 'Local (Only You)' : `Active (${users.length})`}</span>
                <button onClick={() => setShowUsers(false)} className="text-[#E33E2B]">
                  [X]
                </button>
              </div>

              <div className="max-h-36 overflow-y-auto space-y-1 mb-3">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center gap-2 px-1.5 py-1 bg-white border border-[#181816]"
                  >
                    <span
                      className="w-2.5 h-2.5 shrink-0 border border-[#181816]"
                      style={{ backgroundColor: u.color }}
                    />
                    <span className="truncate font-medium">
                      {u.name} {u.id === currentUser.id ? '(YOU)' : ''}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t-2 border-[#181816] pt-2">
                <input
                  type="text"
                  value={tempName}
                  onChange={(e) => setTempName(e.target.value)}
                  onBlur={() => onUpdateCurrentUser({ name: tempName.trim() || 'ANON' })}
                  className="w-full px-2 py-1 bg-white border-2 border-[#181816] mb-2 text-xs"
                  placeholder="Your handle"
                />

                <div className="flex gap-1.5">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => onUpdateCurrentUser({ color: c })}
                      className={`w-5 h-5 border border-[#181816] ${
                        currentUser.color === c ? 'ring-2 ring-[#E33E2B]' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: File Dropdown (Export -> PNG/JSON, Import), Clear, and rightmost Zoom Bar */}
      <div className="flex items-center gap-1.5 font-mono-riso">
        <div className="relative" ref={fileMenuRef}>
          <button
            onClick={() => {
              setShowFileMenu((p) => !p);
              setShowExportSub(false);
            }}
            className="px-2 py-0.5 bg-white border-2 border-[#181816] hover:bg-[#F4D35E]"
          >
            FILE
          </button>

          {showFileMenu && (
            <div className="absolute right-0 top-full mt-1.5 w-28 bg-[#F4F1EA] border-2 border-[#181816] riso-shadow-sm z-50 flex flex-col">
              <div
                className="relative"
                onMouseEnter={() => setShowExportSub(true)}
                onMouseLeave={() => setShowExportSub(false)}
              >
                <button
                  onClick={() => setShowExportSub((p) => !p)}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-[#F4D35E] flex items-center justify-between border-b-2 border-[#181816]"
                >
                  <span>EXPORT</span>
                  <span>&rsaquo;</span>
                </button>

                {showExportSub && (
                  <div className="absolute right-full top-[-2px] w-24 bg-[#F4F1EA] border-2 border-[#181816] riso-shadow-sm flex flex-col">
                    <button
                      onClick={() => {
                        exportToPNG(elements, `board-${isLocal ? 'local' : roomId}.png`);
                        setShowFileMenu(false);
                        setShowExportSub(false);
                      }}
                      className="w-full px-2.5 py-1.5 text-left hover:bg-[#F4D35E] border-b-2 border-[#181816]"
                    >
                      PNG
                    </button>

                    <button
                      onClick={() => {
                        exportToJSON(elements, isLocal ? 'local' : roomId);
                        setShowFileMenu(false);
                        setShowExportSub(false);
                      }}
                      className="w-full px-2.5 py-1.5 text-left hover:bg-[#F4D35E]"
                    >
                      JSON
                    </button>
                  </div>
                )}
              </div>

              <button
                onClick={() => {
                  setShowFileMenu(false);
                  setShowExportSub(false);
                  fileInputRef.current?.click();
                }}
                className="w-full px-2.5 py-1.5 text-left hover:bg-[#F4D35E]"
              >
                IMPORT
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleImport}
            className="hidden"
          />
        </div>

        <button
          onClick={onClear}
          className="px-2 py-0.5 bg-[#E33E2B] text-white border-2 border-[#181816] hover:bg-[#c83220]"
          title="Clear board"
        >
          CLR
        </button>

        {/* Rightmost Zoom Bar (- 100% +) */}
        <div className="flex items-center">
          <button
            onClick={() => adjustZoom(-0.15)}
            className="px-1.5 sm:px-2 py-0.5 bg-white border-2 border-[#181816] hover:bg-[#F4D35E]"
            title="Zoom Out (-15%)"
          >
            -
          </button>

          <button
            onClick={onResetView}
            className="px-1.5 sm:px-2 py-0.5 bg-white border-y-2 border-[#181816] hover:bg-[#F4D35E] min-w-[3rem] sm:min-w-[3.25rem] text-center font-semibold"
            title="Reset Zoom & Pan"
          >
            {Math.round(camera.zoom * 100)}%
          </button>

          <button
            onClick={() => adjustZoom(0.15)}
            className="px-1.5 sm:px-2 py-0.5 bg-white border-2 border-[#181816] hover:bg-[#F4D35E]"
            title="Zoom In (+15%)"
          >
            +
          </button>
        </div>
      </div>
    </header>
  );
};

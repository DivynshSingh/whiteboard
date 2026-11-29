import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Camera,
  ToolType,
  User,
  WhiteboardElement,
  RemoteStreamStroke,
  LaserTrail,
  Point
} from './types';
import { Navbar } from './components/Navbar';
import { Toolbar } from './components/Toolbar';
import { PropertiesPanel } from './components/PropertiesPanel';
import { WhiteboardCanvas } from './components/WhiteboardCanvas';
import { JoinModal } from './components/JoinModal';
import { socketService } from './services/socket';
import { generateId } from './utils/id';

const ANIMAL_NAMES = ['Fox', 'Falcon', 'Owl', 'Panda', 'Otter', 'Dolphin', 'Tiger', 'Lynx', 'Eagle'];
const RANDOM_NAME = `Artist ${ANIMAL_NAMES[Math.floor(Math.random() * ANIMAL_NAMES.length)]}`;
const DEFAULT_COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];
const RANDOM_COLOR = DEFAULT_COLORS[Math.floor(Math.random() * DEFAULT_COLORS.length)];

export const App: React.FC = () => {
  // Current user state (persisted in localStorage)
  const [currentUser, setCurrentUser] = useState<User>(() => {
    const saved = localStorage.getItem('whiteboard_user');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return {
      id: generateId(),
      name: RANDOM_NAME,
      color: RANDOM_COLOR
    };
  });

  // Room state
  const [roomId, setRoomId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room') || 'main-room';
  });
  const [isJoined, setIsJoined] = useState<boolean>(false);

  // Online users in the room
  const [users, setUsers] = useState<User[]>([]);

  // Canvas Viewport Camera
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, zoom: 1 });

  // Whiteboard Elements State
  const [elements, setElements] = useState<WhiteboardElement[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // History for Undo / Redo
  const [history, setHistory] = useState<WhiteboardElement[][]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  // Tools & Properties
  const [currentTool, setCurrentTool] = useState<ToolType>('pen');
  const [strokeColor, setStrokeColor] = useState<string>('#000000');
  const [fillColor, setFillColor] = useState<string>('transparent');
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [strokeStyle, setStrokeStyle] = useState<'solid' | 'dashed' | 'dotted'>('solid');
  const [stickyColor, setStickyColor] = useState<string>('#fef08a');
  const [fontSize, setFontSize] = useState<number>(20);
  const [isBold, setIsBold] = useState<boolean>(false);
  const [isItalic, setIsItalic] = useState<boolean>(false);

  // Real-time collaborative transient data
  const [remoteStreams, setRemoteStreams] = useState<Map<string, RemoteStreamStroke>>(new Map());
  const [laserTrails, setLaserTrails] = useState<LaserTrail[]>([]);

  // Helper to push history
  const pushHistory = useCallback((newElements: WhiteboardElement[]) => {
    setHistory((prev) => {
      const trimmed = prev.slice(0, historyIndex + 1);
      return [...trimmed, newElements];
    });
    setHistoryIndex((prev) => prev + 1);
  }, [historyIndex]);

  // Persist user profile
  useEffect(() => {
    localStorage.setItem('whiteboard_user', JSON.stringify(currentUser));
  }, [currentUser]);

  // Update URL search param when room changes
  useEffect(() => {
    if (isJoined) {
      const url = new URL(window.location.href);
      url.searchParams.set('room', roomId);
      window.history.replaceState({}, '', url.toString());
    }
  }, [roomId, isJoined]);

  // Socket.io Realtime Collaboration Connection
  useEffect(() => {
    if (!isJoined) return;

    const socket = socketService.connect();
    socketService.joinRoom(roomId, currentUser);

    const handleRoomState = (data: { elements: WhiteboardElement[]; users: User[] }) => {
      setElements(data.elements || []);
      setUsers(data.users || []);
      setHistory([data.elements || []]);
      setHistoryIndex(0);
    };

    const handleUserJoined = (user: User) => {
      setUsers((prev) => {
        const filtered = prev.filter((u) => u.id !== user.id);
        return [...filtered, user];
      });
    };

    const handleUserLeft = (userId: string) => {
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      setRemoteStreams((prev) => {
        const next = new Map(prev);
        next.delete(userId);
        return next;
      });
    };

    const handleRemoteCursor = ({ userId, cursor }: { userId: string; cursor: Point | null }) => {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, cursor } : u))
      );
    };

    const handleRemoteLaser = ({
      userId,
      userName,
      color,
      point
    }: {
      userId: string;
      userName: string;
      color: string;
      point: Point | null;
    }) => {
      if (!point) return;
      setLaserTrails((prev) => {
        const existing = prev.find((t) => t.userId === userId);
        const newPoint = { point, timestamp: Date.now() };
        if (existing) {
          return prev.map((t) =>
            t.userId === userId
              ? { ...t, points: [...t.points.slice(-40), newPoint] }
              : t
          );
        } else {
          return [...prev, { userId, userName, color, points: [newPoint] }];
        }
      });
    };

    const handleStreamPoint = ({
      userId,
      strokeId,
      point,
      color,
      width,
      isHighlighter
    }: {
      userId: string;
      strokeId: string;
      point: Point;
      color: string;
      width: number;
      isHighlighter?: boolean;
    }) => {
      setRemoteStreams((prev) => {
        const next = new Map(prev);
        const existing = next.get(userId);
        if (existing && existing.strokeId === strokeId) {
          next.set(userId, {
            ...existing,
            points: [...existing.points, point]
          });
        } else {
          next.set(userId, {
            userId,
            strokeId,
            points: [point],
            color,
            width,
            isHighlighter
          });
        }
        return next;
      });
    };

    const handleStreamEnded = ({ userId, element }: { userId: string; element: WhiteboardElement }) => {
      setRemoteStreams((prev) => {
        const next = new Map(prev);
        next.delete(userId);
        return next;
      });
      setElements((prev) => {
        const exists = prev.some((el) => el.id === element.id);
        if (exists) {
          return prev.map((el) => (el.id === element.id ? element : el));
        }
        return [...prev, element];
      });
    };

    const handleElementDrawn = (element: WhiteboardElement) => {
      setElements((prev) => {
        const exists = prev.some((el) => el.id === element.id);
        if (exists) {
          return prev.map((el) => (el.id === element.id ? element : el));
        }
        return [...prev, element];
      });
    };

    const handleElementsUpdated = (updated: WhiteboardElement[]) => {
      setElements((prev) => {
        const map = new Map(updated.map((el) => [el.id, el]));
        return prev.map((el) => map.get(el.id) || el);
      });
    };

    const handleElementsDeleted = (deletedIds: string[]) => {
      const set = new Set(deletedIds);
      setElements((prev) => prev.filter((el) => !set.has(el.id)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        deletedIds.forEach((id) => next.delete(id));
        return next;
      });
    };

    const handleCanvasCleared = () => {
      setElements([]);
      setSelectedIds(new Set());
    };

    const handleElementsSynced = (synced: WhiteboardElement[]) => {
      setElements(synced);
      setSelectedIds(new Set());
    };

    socket.on('room-state', handleRoomState);
    socket.on('user-joined', handleUserJoined);
    socket.on('user-left', handleUserLeft);
    socket.on('remote-cursor', handleRemoteCursor);
    socket.on('remote-laser', handleRemoteLaser);
    socket.on('stream-point', handleStreamPoint);
    socket.on('stream-ended', handleStreamEnded);
    socket.on('element-drawn', handleElementDrawn);
    socket.on('elements-updated', handleElementsUpdated);
    socket.on('elements-deleted', handleElementsDeleted);
    socket.on('canvas-cleared', handleCanvasCleared);
    socket.on('elements-synced', handleElementsSynced);

    return () => {
      socket.off('room-state', handleRoomState);
      socket.off('user-joined', handleUserJoined);
      socket.off('user-left', handleUserLeft);
      socket.off('remote-cursor', handleRemoteCursor);
      socket.off('remote-laser', handleRemoteLaser);
      socket.off('stream-point', handleStreamPoint);
      socket.off('stream-ended', handleStreamEnded);
      socket.off('element-drawn', handleElementDrawn);
      socket.off('elements-updated', handleElementsUpdated);
      socket.off('elements-deleted', handleElementsDeleted);
      socket.off('canvas-cleared', handleCanvasCleared);
      socket.off('elements-synced', handleElementsSynced);
    };
  }, [isJoined, roomId, currentUser]);

  // Clean up laser trails periodically
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setLaserTrails((prev) =>
        prev
          .map((t) => ({
            ...t,
            points: t.points.filter((p) => now - p.timestamp < 1500)
          }))
          .filter((t) => t.points.length > 0)
      );
    }, 200);

    return () => clearInterval(timer);
  }, []);

  // Element Actions
  const handleAddElement = useCallback((element: WhiteboardElement) => {
    setElements((prev) => {
      const next = [...prev, element];
      pushHistory(next);
      return next;
    });
  }, [pushHistory]);

  const handleUpdateElements = useCallback((updated: WhiteboardElement[]) => {
    setElements((prev) => {
      const map = new Map(updated.map((el) => [el.id, el]));
      const next = prev.map((el) => map.get(el.id) || el);
      return next;
    });
    socketService.emitUpdateElements(roomId, updated);
  }, [roomId]);

  const handleDeleteElements = useCallback((ids: string[]) => {
    const set = new Set(ids);
    setElements((prev) => {
      const next = prev.filter((el) => !set.has(el.id));
      pushHistory(next);
      return next;
    });
    setSelectedIds(new Set());
    socketService.emitDeleteElements(roomId, ids);
  }, [roomId, pushHistory]);

  const handleClearCanvas = useCallback(() => {
    if (elements.length === 0) return;
    if (window.confirm('Are you sure you want to clear the entire whiteboard?')) {
      setElements([]);
      setSelectedIds(new Set());
      pushHistory([]);
      socketService.emitClearCanvas(roomId);
    }
  }, [elements, roomId, pushHistory]);

  const handleImportElements = useCallback((imported: WhiteboardElement[]) => {
    setElements(imported);
    setSelectedIds(new Set());
    pushHistory(imported);
    socketService.emitSyncElements(roomId, imported);
  }, [roomId, pushHistory]);

  // Undo / Redo
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const prevIdx = historyIndex - 1;
    const targetState = history[prevIdx];
    setHistoryIndex(prevIdx);
    setElements(targetState);
    socketService.emitSyncElements(roomId, targetState);
  }, [canUndo, historyIndex, history, roomId]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const nextIdx = historyIndex + 1;
    const targetState = history[nextIdx];
    setHistoryIndex(nextIdx);
    setElements(targetState);
    socketService.emitSyncElements(roomId, targetState);
  }, [canRedo, historyIndex, history, roomId]);

  // Duplicate Selected
  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const duplicated: WhiteboardElement[] = [];
    const newSelectedIds = new Set<string>();

    for (const el of elements) {
      if (selectedIds.has(el.id)) {
        const id = generateId();
        newSelectedIds.add(id);
        const offset = 20;

        if (el.type === 'rectangle' || el.type === 'ellipse' || el.type === 'sticky' || el.type === 'text') {
          duplicated.push({
            ...el,
            id,
            x: el.x + offset,
            y: el.y + offset,
            createdAt: Date.now(),
            updatedAt: Date.now()
          });
        } else if (el.type === 'line' || el.type === 'arrow') {
          duplicated.push({
            ...el,
            id,
            x1: el.x1 + offset,
            y1: el.y1 + offset,
            x2: el.x2 + offset,
            y2: el.y2 + offset,
            createdAt: Date.now(),
            updatedAt: Date.now()
          });
        } else if (el.type === 'stroke') {
          duplicated.push({
            ...el,
            id,
            points: el.points.map((p) => ({ x: p.x + offset, y: p.y + offset })),
            createdAt: Date.now(),
            updatedAt: Date.now()
          });
        }
      }
    }

    if (duplicated.length > 0) {
      setElements((prev) => {
        const next = [...prev, ...duplicated];
        pushHistory(next);
        return next;
      });
      setSelectedIds(newSelectedIds);
      duplicated.forEach((el) => socketService.emitDrawElement(roomId, el));
    }
  }, [selectedIds, elements, roomId, pushHistory]);

  // Add local laser point
  const handleAddLaserPoint = useCallback((point: Point) => {
    setLaserTrails((prev) => {
      const existing = prev.find((t) => t.userId === currentUser.id);
      const newPoint = { point, timestamp: Date.now() };
      if (existing) {
        return prev.map((t) =>
          t.userId === currentUser.id
            ? { ...t, points: [...t.points.slice(-40), newPoint] }
            : t
        );
      } else {
        return [
          ...prev,
          {
            userId: currentUser.id,
            userName: currentUser.name,
            color: currentUser.color,
            points: [newPoint]
          }
        ];
      }
    });
  }, [currentUser]);

  // Reset view to origin
  const handleResetView = useCallback(() => {
    setCamera({ x: 0, y: 0, zoom: 1 });
  }, []);

  // Keyboard shortcut listener for tools and undo/redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      // Undo / Redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      // Duplicate
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }

      // Single-key Tool Shortcuts
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case 'v':
            setCurrentTool('select');
            break;
          case 'h':
            setCurrentTool('pan');
            break;
          case 'p':
            if (e.shiftKey) {
              setCurrentTool('highlighter');
            } else {
              setCurrentTool('pen');
            }
            break;
          case 'e':
            setCurrentTool('eraser');
            break;
          case 'r':
            setCurrentTool('rectangle');
            break;
          case 'o':
            setCurrentTool('ellipse');
            break;
          case 'a':
            setCurrentTool('arrow');
            break;
          case 'l':
            setCurrentTool('line');
            break;
          case 't':
            setCurrentTool('text');
            break;
          case 's':
            setCurrentTool('sticky');
            break;
          case 'k':
            setCurrentTool('laser');
            break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, handleDuplicateSelected]);

  // Selected elements array
  const selectedElements = useMemo(
    () => elements.filter((el) => selectedIds.has(el.id)),
    [elements, selectedIds]
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-50 font-sans">
      {/* Join Room Modal */}
      {!isJoined && (
        <JoinModal
          initialRoomId={roomId}
          currentUser={currentUser}
          onJoin={(room, user) => {
            setRoomId(room);
            setCurrentUser(user);
            setIsJoined(true);
          }}
        />
      )}

      {/* Top Navigation */}
      <Navbar
        roomId={roomId}
        currentUser={currentUser}
        users={users}
        camera={camera}
        onCameraChange={setCamera}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onClear={handleClearCanvas}
        elements={elements}
        onImportElements={handleImportElements}
        onUpdateCurrentUser={(updated) => setCurrentUser({ ...currentUser, ...updated })}
        onResetView={handleResetView}
      />

      {/* Main Floating Tool Dock */}
      <Toolbar currentTool={currentTool} onSelectTool={setCurrentTool} />

      {/* Contextual Properties Palette */}
      <PropertiesPanel
        currentTool={currentTool}
        selectedElements={selectedElements}
        strokeColor={strokeColor}
        onChangeStrokeColor={(color) => {
          setStrokeColor(color);
          if (selectedIds.size > 0) {
            const updated = elements.map((el) =>
              selectedIds.has(el.id)
                ? ({ ...el, color, updatedAt: Date.now() } as WhiteboardElement)
                : el
            );
            handleUpdateElements(updated);
          }
        }}
        fillColor={fillColor}
        onChangeFillColor={(fill) => {
          setFillColor(fill);
          if (selectedIds.size > 0) {
            const updated = elements.map((el) =>
              selectedIds.has(el.id) && ('fill' in el)
                ? ({ ...el, fill, updatedAt: Date.now() } as WhiteboardElement)
                : el
            );
            handleUpdateElements(updated);
          }
        }}
        strokeWidth={strokeWidth}
        onChangeStrokeWidth={(width) => {
          setStrokeWidth(width);
          if (selectedIds.size > 0) {
            const updated = elements.map((el) => {
              if (!selectedIds.has(el.id)) return el;
              if (el.type === 'stroke') return { ...el, width, updatedAt: Date.now() };
              if ('strokeWidth' in el) return { ...el, strokeWidth: width, updatedAt: Date.now() };
              return el;
            });
            handleUpdateElements(updated);
          }
        }}
        strokeStyle={strokeStyle}
        onChangeStrokeStyle={(style) => {
          setStrokeStyle(style);
          if (selectedIds.size > 0) {
            const updated = elements.map((el) =>
              selectedIds.has(el.id) && ('strokeStyle' in el)
                ? ({ ...el, strokeStyle: style, updatedAt: Date.now() } as WhiteboardElement)
                : el
            );
            handleUpdateElements(updated);
          }
        }}
        stickyColor={stickyColor}
        onChangeStickyColor={(color) => {
          setStickyColor(color);
          if (selectedIds.size > 0) {
            const updated = elements.map((el) =>
              selectedIds.has(el.id) && el.type === 'sticky'
                ? { ...el, color, updatedAt: Date.now() }
                : el
            );
            handleUpdateElements(updated);
          }
        }}
        fontSize={fontSize}
        onChangeFontSize={(size) => {
          setFontSize(size);
          if (selectedIds.size > 0) {
            const updated = elements.map((el) =>
              selectedIds.has(el.id) && (el.type === 'text' || el.type === 'sticky')
                ? { ...el, fontSize: size, updatedAt: Date.now() }
                : el
            );
            handleUpdateElements(updated);
          }
        }}
        isBold={isBold}
        onToggleBold={() => setIsBold((prev) => !prev)}
        isItalic={isItalic}
        onToggleItalic={() => setIsItalic((prev) => !prev)}
        onDeleteSelected={() => handleDeleteElements(Array.from(selectedIds))}
        onDuplicateSelected={handleDuplicateSelected}
      />

      {/* Main Interactive Canvas Area */}
      <WhiteboardCanvas
        roomId={roomId}
        currentUser={currentUser}
        users={users}
        currentTool={currentTool}
        strokeColor={strokeColor}
        fillColor={fillColor}
        strokeWidth={strokeWidth}
        strokeStyle={strokeStyle}
        stickyColor={stickyColor}
        fontSize={fontSize}
        isBold={isBold}
        isItalic={isItalic}
        camera={camera}
        onCameraChange={setCamera}
        elements={elements}
        selectedIds={selectedIds}
        onSelectElements={setSelectedIds}
        onAddElement={handleAddElement}
        onUpdateElements={handleUpdateElements}
        onDeleteElements={handleDeleteElements}
        remoteStreams={remoteStreams}
        laserTrails={laserTrails}
        onAddLaserPoint={handleAddLaserPoint}
      />
    </div>
  );
};

export default App;

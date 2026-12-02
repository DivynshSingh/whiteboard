import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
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
import { translateElement } from './utils/geometry';

const NAMES = ['Klee', 'Albers', 'Moholy', 'Breuer', 'Gropius', 'Bayer', 'Stölzl', 'Brandt'];
const COLORS = ['#E33E2B', '#1B4965', '#C25E38', '#2D6A4F', '#7B2CBF', '#D97706'];

interface HistoryState {
  index: number;
  historySnapshots: WhiteboardElement[][];
}

export const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User>(() => {
    try {
      const saved = localStorage.getItem('whiteboard_user');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      id: generateId(),
      name: NAMES[Math.floor(Math.random() * NAMES.length)],
      color: COLORS[Math.floor(Math.random() * COLORS.length)]
    };
  });

  const [roomId, setRoomId] = useState<string>(() => {
    return new URLSearchParams(window.location.search).get('room') || 'studio-01';
  });
  const [isJoined, setIsJoined] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, zoom: 1 });

  const [elements, setElements] = useState<WhiteboardElement[]>([]);
  const elementsRef = useRef(elements);
  useEffect(() => {
    elementsRef.current = elements;
  }, [elements]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Unified history object: { index, historySnapshots }
  const [history, setHistory] = useState<HistoryState>({ index: -1, historySnapshots: [] });

  const [currentTool, setCurrentTool] = useState<ToolType>('pen');
  const [strokeColor, setStrokeColor] = useState('#181816');
  const [fillColor, setFillColor] = useState('transparent');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [strokeStyle, setStrokeStyle] = useState<'solid' | 'dashed' | 'dotted'>('solid');
  const [fontSize, setFontSize] = useState(20);
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);

  const [remoteStreams, setRemoteStreams] = useState<Map<string, RemoteStreamStroke>>(new Map());
  const [laserTrails, setLaserTrails] = useState<Map<string, LaserTrail[]>>(new Map());

  const pushHistory = useCallback((snapshot: WhiteboardElement[]) => {
    setHistory((prev) => {
      const nextSnapshots = [...prev.historySnapshots.slice(0, prev.index + 1), snapshot].slice(-60);
      return { index: nextSnapshots.length - 1, historySnapshots: nextSnapshots };
    });
  }, []);

  useEffect(() => {
    localStorage.setItem('whiteboard_user', JSON.stringify(currentUser));
  }, [currentUser]);

  useEffect(() => {
    if (isJoined) {
      const url = new URL(window.location.href);
      url.searchParams.set('room', roomId);
      window.history.replaceState({}, '', url.toString());
    }
  }, [roomId, isJoined]);

  // Prevent browser pinch-zoom of the UI shell & Safari gesture zoom globally
  useEffect(() => {
    const preventCtrlWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    };
    const preventGesture = (e: Event) => e.preventDefault();

    window.addEventListener('wheel', preventCtrlWheel, { passive: false });
    document.addEventListener('gesturestart', preventGesture, { passive: false } as AddEventListenerOptions);
    document.addEventListener('gesturechange', preventGesture, { passive: false } as AddEventListenerOptions);
    document.addEventListener('gestureend', preventGesture, { passive: false } as AddEventListenerOptions);
    return () => {
      window.removeEventListener('wheel', preventCtrlWheel);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
    };
  }, []);

  // Append a point to a specific laser trailId under a userId
  const appendLaserPoint = useCallback(
    (userId: string, userName: string, color: string, trailId: string, point: Point | null) => {
      setLaserTrails((prev) => {
        const next = new Map(prev);
        const userTrails = next.get(userId) || [];

        if (!point) {
          next.set(
            userId,
            userTrails.map((t) => (t.id === trailId ? { ...t, ended: true } : t))
          );
          return next;
        }

        const newPt = { point, timestamp: Date.now() };
        const idx = userTrails.findIndex((t) => t.id === trailId);
        if (idx >= 0) {
          const updatedTrails = userTrails.map((t, i) =>
            i === idx ? { ...t, points: [...t.points.slice(-80), newPt] } : t
          );
          next.set(userId, updatedTrails);
        } else {
          next.set(userId, [
            ...userTrails,
            { id: trailId, userId, userName, color, points: [newPt] }
          ]);
        }
        return next;
      });
    },
    []
  );

  // Socket.io connection
  useEffect(() => {
    if (!isJoined) return;
    const socket = socketService.connect();
    socketService.joinRoom(roomId, currentUser);

    const onRoomState = (data: { elements: WhiteboardElement[]; users: User[] }) => {
      const initial = data.elements || [];
      setElements(initial);
      setUsers(data.users || []);
      setHistory({ index: 0, historySnapshots: [initial] });
    };

    const onUserJoined = (user: User) => {
      setUsers((prev) => [...prev.filter((u) => u.id !== user.id), user]);
    };

    const onUserLeft = (userId: string) => {
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      setRemoteStreams((prev) => {
        const next = new Map(prev);
        next.delete(userId);
        return next;
      });
    };

    const onRemoteCursor = ({ userId, cursor }: { userId: string; cursor: Point | null }) => {
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, cursor } : u)));
    };

    const onRemoteLaser = ({
      userId,
      userName,
      color,
      trailId,
      point
    }: {
      userId: string;
      userName: string;
      color: string;
      trailId: string;
      point: Point | null;
    }) => {
      if (trailId) appendLaserPoint(userId, userName, color, trailId, point);
    };

    const onStreamPoint = ({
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
          next.set(userId, { ...existing, points: [...existing.points, point] });
        } else {
          next.set(userId, { userId, strokeId, points: [point], color, width, isHighlighter });
        }
        return next;
      });
    };

    const onStreamEnded = ({ userId, element }: { userId: string; element: WhiteboardElement }) => {
      setRemoteStreams((prev) => {
        const next = new Map(prev);
        next.delete(userId);
        return next;
      });
      setElements((prev) =>
        prev.some((el) => el.id === element.id)
          ? prev.map((el) => (el.id === element.id ? element : el))
          : [...prev, element]
      );
    };

    const onElementDrawn = (element: WhiteboardElement) => {
      setElements((prev) =>
        prev.some((el) => el.id === element.id)
          ? prev.map((el) => (el.id === element.id ? element : el))
          : [...prev, element]
      );
    };

    const onElementsUpdated = (updated: WhiteboardElement[]) => {
      const map = new Map(updated.map((el) => [el.id, el]));
      setElements((prev) => prev.map((el) => map.get(el.id) || el));
    };

    const onElementsDeleted = (deletedIds: string[]) => {
      const del = new Set(deletedIds);
      setElements((prev) => prev.filter((el) => !del.has(el.id)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        deletedIds.forEach((id) => next.delete(id));
        return next;
      });
    };

    const onCanvasCleared = () => {
      setElements([]);
      setSelectedIds(new Set());
    };

    const onElementsSynced = (synced: WhiteboardElement[]) => {
      setElements(synced);
      setSelectedIds(new Set());
    };

    socket.on('room-state', onRoomState);
    socket.on('user-joined', onUserJoined);
    socket.on('user-left', onUserLeft);
    socket.on('remote-cursor', onRemoteCursor);
    socket.on('remote-laser', onRemoteLaser);
    socket.on('stream-point', onStreamPoint);
    socket.on('stream-ended', onStreamEnded);
    socket.on('element-drawn', onElementDrawn);
    socket.on('elements-updated', onElementsUpdated);
    socket.on('elements-deleted', onElementsDeleted);
    socket.on('canvas-cleared', onCanvasCleared);
    socket.on('elements-synced', onElementsSynced);

    return () => {
      socket.off('room-state', onRoomState);
      socket.off('user-joined', onUserJoined);
      socket.off('user-left', onUserLeft);
      socket.off('remote-cursor', onRemoteCursor);
      socket.off('remote-laser', onRemoteLaser);
      socket.off('stream-point', onStreamPoint);
      socket.off('stream-ended', onStreamEnded);
      socket.off('element-drawn', onElementDrawn);
      socket.off('elements-updated', onElementsUpdated);
      socket.off('elements-deleted', onElementsDeleted);
      socket.off('canvas-cleared', onCanvasCleared);
      socket.off('elements-synced', onElementsSynced);
    };
  }, [isJoined, roomId, currentUser, appendLaserPoint]);

  // Periodically prune expired laser points across all user trails
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setLaserTrails((prev) => {
        const next = new Map<string, LaserTrail[]>();
        prev.forEach((trails, userId) => {
          const active = trails
            .map((t) => ({ ...t, points: t.points.filter((p) => now - p.timestamp < 1400) }))
            .filter((t) => t.points.length > 0);
          if (active.length > 0) next.set(userId, active);
        });
        return next;
      });
    }, 200);
    return () => clearInterval(timer);
  }, []);

  const handleAddElement = useCallback(
    (element: WhiteboardElement) => {
      const next = [...elementsRef.current, element];
      setElements(next);
      pushHistory(next);
    },
    [pushHistory]
  );

  const handleUpdateElements = useCallback(
    (updated: WhiteboardElement[], commit = false) => {
      const map = new Map(updated.map((el) => [el.id, el]));
      const next = elementsRef.current.map((el) => map.get(el.id) || el);
      setElements(next);
      if (commit) pushHistory(next);
      socketService.emitUpdateElements(roomId, updated);
    },
    [roomId, pushHistory]
  );

  const handleCommitHistory = useCallback(() => {
    pushHistory(elementsRef.current);
  }, [pushHistory]);

  const handleDeleteElements = useCallback(
    (ids: string[]) => {
      const del = new Set(ids);
      const next = elementsRef.current.filter((el) => !del.has(el.id));
      setElements(next);
      setSelectedIds(new Set());
      pushHistory(next);
      socketService.emitDeleteElements(roomId, ids);
    },
    [roomId, pushHistory]
  );

  const handleClearCanvas = useCallback(() => {
    if (elementsRef.current.length === 0) return;
    if (window.confirm('Clear the entire studio board?')) {
      setElements([]);
      setSelectedIds(new Set());
      pushHistory([]);
      socketService.emitClearCanvas(roomId);
    }
  }, [roomId, pushHistory]);

  const handleImportElements = useCallback(
    (imported: WhiteboardElement[]) => {
      setElements(imported);
      setSelectedIds(new Set());
      pushHistory(imported);
      socketService.emitSyncElements(roomId, imported);
    },
    [roomId, pushHistory]
  );

  const canUndo = history.index > 0;
  const canRedo = history.index < history.historySnapshots.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const prevIdx = history.index - 1;
    const target = history.historySnapshots[prevIdx];
    setHistory({ ...history, index: prevIdx });
    setElements(target);
    socketService.emitSyncElements(roomId, target);
  }, [canUndo, history, roomId]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const nextIdx = history.index + 1;
    const target = history.historySnapshots[nextIdx];
    setHistory({ ...history, index: nextIdx });
    setElements(target);
    socketService.emitSyncElements(roomId, target);
  }, [canRedo, history, roomId]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const duplicated: WhiteboardElement[] = [];
    const newIds = new Set<string>();
    const offset = 20;

    for (const el of elementsRef.current) {
      if (!selectedIds.has(el.id)) continue;
      const id = generateId();
      newIds.add(id);
      duplicated.push(translateElement(el, offset, offset, id));
    }

    if (duplicated.length > 0) {
      const next = [...elementsRef.current, ...duplicated];
      setElements(next);
      setSelectedIds(newIds);
      pushHistory(next);
      duplicated.forEach((el) => socketService.emitDrawElement(roomId, el));
    }
  }, [selectedIds, roomId, pushHistory]);

  const handleAddLaserPoint = useCallback(
    (trailId: string, point: Point) => {
      appendLaserPoint(currentUser.id, currentUser.name, currentUser.color, trailId, point);
    },
    [currentUser, appendLaserPoint]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const keyMap: Record<string, ToolType> = {
          v: 'select',
          h: 'pan',
          e: 'eraser',
          r: 'rectangle',
          o: 'ellipse',
          a: 'arrow',
          l: 'line',
          t: 'text',
          k: 'laser'
        };
        const k = e.key.toLowerCase();
        if (k === 'p') setCurrentTool(e.shiftKey ? 'highlighter' : 'pen');
        else if (keyMap[k]) setCurrentTool(keyMap[k]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleDuplicateSelected]);

  const selectedElements = useMemo(
    () => elements.filter((el) => selectedIds.has(el.id)),
    [elements, selectedIds]
  );

  return (
    <div className="relative w-screen h-dvh overflow-hidden bg-[#F4F1EA]">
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

      <Navbar
        roomId={roomId}
        currentUser={currentUser}
        users={users}
        camera={camera}
        onCameraChange={setCamera}
        onClear={handleClearCanvas}
        elements={elements}
        onImportElements={handleImportElements}
        onUpdateCurrentUser={(updated) => setCurrentUser({ ...currentUser, ...updated })}
        onResetView={() => setCamera({ x: 0, y: 0, zoom: 1 })}
      />

      <Toolbar currentTool={currentTool} onSelectTool={setCurrentTool} />

      <PropertiesPanel
        currentTool={currentTool}
        selectedElements={selectedElements}
        strokeColor={strokeColor}
        onChangeStrokeColor={(color) => {
          setStrokeColor(color);
          if (selectedIds.size > 0) {
            handleUpdateElements(
              elements.filter((el) => selectedIds.has(el.id)).map((el) => ({ ...el, color, updatedAt: Date.now() })),
              true
            );
          }
        }}
        fillColor={fillColor}
        onChangeFillColor={(fill) => {
          setFillColor(fill);
          if (selectedIds.size > 0) {
            handleUpdateElements(
              elements
                .filter((el) => selectedIds.has(el.id) && 'fill' in el)
                .map((el) => ({ ...el, fill, updatedAt: Date.now() } as WhiteboardElement)),
              true
            );
          }
        }}
        strokeWidth={strokeWidth}
        onChangeStrokeWidth={(width) => {
          setStrokeWidth(width);
          if (selectedIds.size > 0) {
            handleUpdateElements(
              elements
                .filter((el) => selectedIds.has(el.id))
                .map((el) =>
                  el.type === 'stroke'
                    ? { ...el, width, updatedAt: Date.now() }
                    : 'strokeWidth' in el
                    ? { ...el, strokeWidth: width, updatedAt: Date.now() }
                    : el
                ),
              true
            );
          }
        }}
        strokeStyle={strokeStyle}
        onChangeStrokeStyle={(style) => {
          setStrokeStyle(style);
          if (selectedIds.size > 0) {
            handleUpdateElements(
              elements
                .filter((el) => selectedIds.has(el.id) && 'strokeStyle' in el)
                .map((el) => ({ ...el, strokeStyle: style, updatedAt: Date.now() } as WhiteboardElement)),
              true
            );
          }
        }}
        fontSize={fontSize}
        onChangeFontSize={(size) => {
          setFontSize(size);
          if (selectedIds.size > 0) {
            handleUpdateElements(
              elements
                .filter((el) => selectedIds.has(el.id) && el.type === 'text')
                .map((el) => ({ ...el, fontSize: size, updatedAt: Date.now() })),
              true
            );
          }
        }}
        isBold={isBold}
        onToggleBold={() => setIsBold((p) => !p)}
        isItalic={isItalic}
        onToggleItalic={() => setIsItalic((p) => !p)}
        onDeleteSelected={() => handleDeleteElements(Array.from(selectedIds))}
        onDuplicateSelected={handleDuplicateSelected}
      />

      <WhiteboardCanvas
        roomId={roomId}
        currentUser={currentUser}
        users={users}
        currentTool={currentTool}
        strokeColor={strokeColor}
        fillColor={fillColor}
        strokeWidth={strokeWidth}
        strokeStyle={strokeStyle}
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
        onCommitHistory={handleCommitHistory}
        onDeleteElements={handleDeleteElements}
        remoteStreams={remoteStreams}
        laserTrails={laserTrails}
        onAddLaserPoint={handleAddLaserPoint}
      />
    </div>
  );
};

export default App;

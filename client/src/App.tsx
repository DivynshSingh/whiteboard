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

const KEY_TO_TOOL: Record<string, ToolType> = {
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

interface HistoryState {
  index: number;
  snapshots: WhiteboardElement[][];
}

function upsertElement(list: WhiteboardElement[], element: WhiteboardElement): WhiteboardElement[] {
  const exists = list.some((el) => el.id === element.id);

  if (exists) {
    return list.map((el) => (el.id === element.id ? element : el));
  }

  return [...list, element];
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

  // Unified history state: { index, snapshots }
  const [history, setHistory] = useState<HistoryState>({ index: -1, snapshots: [] });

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
      const nextSnapshots = [...prev.snapshots.slice(0, prev.index + 1), snapshot].slice(-60);
      return { index: nextSnapshots.length - 1, snapshots: nextSnapshots };
    });
  }, []);

  useEffect(() => {
    localStorage.setItem('whiteboard_user', JSON.stringify(currentUser));
  }, [currentUser]);

  useEffect(() => {
    if (!isJoined) return;

    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    window.history.replaceState({}, '', url.toString());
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
          next.set(
            userId,
            userTrails.map((t, i) => (i === idx ? { ...t, points: [...t.points.slice(-80), newPt] } : t))
          );
        } else {
          next.set(userId, [...userTrails, { id: trailId, userId, userName, color, points: [newPt] }]);
        }

        return next;
      });
    },
    []
  );

  // Socket.io room subscription
  useEffect(() => {
    if (!isJoined) return;

    const socket = socketService.connect();
    socketService.joinRoom(roomId, currentUser);

    const listeners: Array<[string, (...args: never[]) => void]> = [
      [
        'room-state',
        (data: { elements: WhiteboardElement[]; users: User[] }) => {
          const initial = data.elements || [];
          setElements(initial);
          setUsers(data.users || []);
          setHistory({ index: 0, snapshots: [initial] });
        }
      ],
      [
        'user-joined',
        (user: User) => {
          setUsers((prev) => [...prev.filter((u) => u.id !== user.id), user]);
        }
      ],
      [
        'user-left',
        (userId: string) => {
          setUsers((prev) => prev.filter((u) => u.id !== userId));
          setRemoteStreams((prev) => {
            const next = new Map(prev);
            next.delete(userId);
            return next;
          });
        }
      ],
      [
        'remote-cursor',
        ({ userId, cursor }: { userId: string; cursor: Point | null }) => {
          setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, cursor } : u)));
        }
      ],
      [
        'remote-laser',
        ({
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
        }
      ],
      [
        'stream-point',
        ({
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
        }
      ],
      [
        'stream-ended',
        ({ userId, element }: { userId: string; element: WhiteboardElement }) => {
          setRemoteStreams((prev) => {
            const next = new Map(prev);
            next.delete(userId);
            return next;
          });
          setElements((prev) => upsertElement(prev, element));
        }
      ],
      [
        'element-drawn',
        (element: WhiteboardElement) => {
          setElements((prev) => upsertElement(prev, element));
        }
      ],
      [
        'elements-updated',
        (updated: WhiteboardElement[]) => {
          const map = new Map(updated.map((el) => [el.id, el]));
          setElements((prev) => prev.map((el) => map.get(el.id) || el));
        }
      ],
      [
        'elements-deleted',
        (deletedIds: string[]) => {
          const del = new Set(deletedIds);
          setElements((prev) => prev.filter((el) => !del.has(el.id)));
          setSelectedIds((prev) => {
            const next = new Set(prev);
            deletedIds.forEach((id) => next.delete(id));
            return next;
          });
        }
      ],
      [
        'canvas-cleared',
        () => {
          setElements([]);
          setSelectedIds(new Set());
        }
      ],
      [
        'elements-synced',
        (synced: WhiteboardElement[]) => {
          setElements(synced);
          setSelectedIds(new Set());
        }
      ]
    ];

    for (const [event, fn] of listeners) {
      socket.on(event, fn as (...args: unknown[]) => void);
    }

    return () => {
      for (const [event, fn] of listeners) {
        socket.off(event, fn as (...args: unknown[]) => void);
      }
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

          if (active.length > 0) {
            next.set(userId, active);
          }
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

  const stepHistory = useCallback(
    (delta: -1 | 1) => {
      const targetIdx = history.index + delta;
      if (targetIdx < 0 || targetIdx >= history.snapshots.length) return;

      const target = history.snapshots[targetIdx];
      setHistory({ ...history, index: targetIdx });
      setElements(target);
      socketService.emitSyncElements(roomId, target);
    },
    [history, roomId]
  );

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

  // Global keyboard shortcuts (Undo/Redo, Duplicate, Tool selection)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        stepHistory(e.shiftKey ? 1 : -1);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        stepHistory(1);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();

        if (k === 'p') {
          setCurrentTool(e.shiftKey ? 'highlighter' : 'pen');
        } else if (KEY_TO_TOOL[k]) {
          setCurrentTool(KEY_TO_TOOL[k]);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepHistory, handleDuplicateSelected]);

  const selectedElements = useMemo(
    () => elements.filter((el) => selectedIds.has(el.id)),
    [elements, selectedIds]
  );

  const updateSelected = (transform: (el: WhiteboardElement) => WhiteboardElement | null) => {
    if (selectedIds.size === 0) return;

    const changed = elements
      .filter((el) => selectedIds.has(el.id))
      .map(transform)
      .filter((el): el is WhiteboardElement => el !== null);

    if (changed.length > 0) {
      handleUpdateElements(changed, true);
    }
  };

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
          updateSelected((el) => ({ ...el, color, updatedAt: Date.now() }));
        }}
        fillColor={fillColor}
        onChangeFillColor={(fill) => {
          setFillColor(fill);
          updateSelected((el) => ('fill' in el ? { ...el, fill, updatedAt: Date.now() } : null));
        }}
        strokeWidth={strokeWidth}
        onChangeStrokeWidth={(width) => {
          setStrokeWidth(width);
          updateSelected((el) => {
            if (el.type === 'stroke') return { ...el, width, updatedAt: Date.now() };
            if ('strokeWidth' in el) return { ...el, strokeWidth: width, updatedAt: Date.now() };
            return null;
          });
        }}
        strokeStyle={strokeStyle}
        onChangeStrokeStyle={(style) => {
          setStrokeStyle(style);
          updateSelected((el) => ('strokeStyle' in el ? { ...el, strokeStyle: style, updatedAt: Date.now() } : null));
        }}
        fontSize={fontSize}
        onChangeFontSize={(size) => {
          setFontSize(size);
          updateSelected((el) => (el.type === 'text' ? { ...el, fontSize: size, updatedAt: Date.now() } : null));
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

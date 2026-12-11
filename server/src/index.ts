import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { WhiteboardElement, User, Point } from './types.js';

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: [
      'https://riso-board.dvynsh.workers.dev',
      'http://localhost:5173',
      'http://127.0.0.1:5173'
    ],
    methods: ['GET', 'POST']
  }
});

interface RoomData {
  elements: Map<string, WhiteboardElement>;
  users: Map<string, User>;
}

interface RoomAck {
  ok: boolean;
  error?: string;
  roomId?: string;
  user?: User;
  elements?: WhiteboardElement[];
  users?: User[];
}

const rooms = new Map<string, RoomData>();

// REST endpoints
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', activeRooms: rooms.size, timestamp: Date.now() });
});

app.get('/api/rooms/:roomId', (req, res) => {
  const room = rooms.get(req.params.roomId);

  if (!room) {
    return res.status(404).json({ error: 'Room not found' });
  }

  res.json({
    elementCount: room.elements.size,
    userCount: room.users.size
  });
});

io.on('connection', (socket) => {
  let currentRoomId: string | null = null;
  let currentUser: User | null = null;

  const leaveCurrentRoom = () => {
    if (!currentRoomId || !currentUser) return;

    socket.leave(currentRoomId);
    const prevRoom = rooms.get(currentRoomId);

    if (prevRoom) {
      prevRoom.users.delete(currentUser.id);
      socket.to(currentRoomId).emit('user-left', currentUser.id);

      if (prevRoom.users.size === 0 && prevRoom.elements.size === 0) {
        rooms.delete(currentRoomId);
      }
    }

    currentRoomId = null;
    currentUser = null;
  };

  // Create a new room with user-supplied roomId
  socket.on(
    'create-room',
    ({ roomId, user }: { roomId: string; user: User }, ack?: (res: RoomAck) => void) => {
      const trimmedId = (roomId || '').trim();

      if (!trimmedId || !user) {
        ack?.({ ok: false, error: 'Room ID is required' });
        return;
      }

      if (rooms.has(trimmedId)) {
        ack?.({ ok: false, error: 'Room already exists' });
        return;
      }

      leaveCurrentRoom();

      const room: RoomData = {
        elements: new Map<string, WhiteboardElement>(),
        users: new Map<string, User>()
      };
      rooms.set(trimmedId, room);

      currentRoomId = trimmedId;
      currentUser = { ...user, id: socket.id };
      socket.join(trimmedId);
      room.users.set(currentUser.id, currentUser);

      const state = {
        elements: [] as WhiteboardElement[],
        users: Array.from(room.users.values())
      };

      socket.emit('room-state', state);
      ack?.({ ok: true, roomId: trimmedId, user: currentUser, ...state });
    }
  );

  // Join an existing room (fails with "Room not found" if it doesn't exist)
  socket.on(
    'join-room',
    ({ roomId, user }: { roomId: string; user: User }, ack?: (res: RoomAck) => void) => {
      const trimmedId = (roomId || '').trim();

      if (!trimmedId || !user) {
        ack?.({ ok: false, error: 'Room ID is required' });
        return;
      }

      const room = rooms.get(trimmedId);

      if (!room) {
        ack?.({ ok: false, error: 'Room not found' });
        return;
      }

      leaveCurrentRoom();

      currentRoomId = trimmedId;
      currentUser = { ...user, id: socket.id };
      socket.join(trimmedId);
      room.users.set(currentUser.id, currentUser);

      const state = {
        elements: Array.from(room.elements.values()),
        users: Array.from(room.users.values())
      };

      socket.emit('room-state', state);
      socket.to(trimmedId).emit('user-joined', currentUser);
      ack?.({ ok: true, roomId: trimmedId, user: currentUser, ...state });
    }
  );

  socket.on('leave-room', () => {
    leaveCurrentRoom();
  });

  // Cursor movement
  socket.on('cursor-move', ({ roomId, cursor }: { roomId: string; cursor: Point | null }) => {
    if (!roomId || !currentUser || currentRoomId !== roomId) return;

    const room = rooms.get(roomId);
    if (room && room.users.has(currentUser.id)) {
      room.users.get(currentUser.id)!.cursor = cursor;
    }

    socket.to(roomId).emit('remote-cursor', {
      userId: currentUser.id,
      cursor
    });
  });

  // Laser pointer broadcast (multiple independent trails per user via trailId)
  socket.on(
    'laser-point',
    ({ roomId, trailId, point }: { roomId: string; trailId: string; point: Point | null }) => {
      if (!roomId || !currentUser || !trailId || currentRoomId !== roomId) return;

      socket.to(roomId).emit('remote-laser', {
        userId: currentUser.id,
        userName: currentUser.name,
        color: currentUser.color,
        trailId,
        point
      });
    }
  );

  // Realtime stroke streaming for pen/highlighter
  socket.on(
    'draw-stream',
    ({
      roomId,
      strokeId,
      point,
      color,
      width,
      isHighlighter
    }: {
      roomId: string;
      strokeId: string;
      point: Point;
      color: string;
      width: number;
      isHighlighter?: boolean;
    }) => {
      if (!roomId || !currentUser || currentRoomId !== roomId) return;

      socket.to(roomId).emit('stream-point', {
        userId: currentUser.id,
        strokeId,
        point,
        color,
        width,
        isHighlighter
      });
    }
  );

  // Finish a streamed stroke
  socket.on('draw-stream-end', ({ roomId, element }: { roomId: string; element: WhiteboardElement }) => {
    if (!roomId || !element || currentRoomId !== roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    room.elements.set(element.id, element);
    socket.to(roomId).emit('stream-ended', {
      userId: currentUser?.id || socket.id,
      element
    });
  });

  // Finished element drawn or added
  socket.on('draw-element', ({ roomId, element }: { roomId: string; element: WhiteboardElement }) => {
    if (!roomId || !element || currentRoomId !== roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    room.elements.set(element.id, element);
    socket.to(roomId).emit('element-drawn', element);
  });

  // Elements updated (move, resize, color change)
  socket.on('update-elements', ({ roomId, elements }: { roomId: string; elements: WhiteboardElement[] }) => {
    if (!roomId || !elements?.length || currentRoomId !== roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    for (const el of elements) {
      room.elements.set(el.id, el);
    }

    socket.to(roomId).emit('elements-updated', elements);
  });

  // Elements deleted
  socket.on('delete-elements', ({ roomId, elementIds }: { roomId: string; elementIds: string[] }) => {
    if (!roomId || !elementIds?.length || currentRoomId !== roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    for (const id of elementIds) {
      room.elements.delete(id);
    }

    socket.to(roomId).emit('elements-deleted', elementIds);
  });

  // Clear canvas
  socket.on('clear-canvas', ({ roomId }: { roomId: string }) => {
    if (!roomId || currentRoomId !== roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    room.elements.clear();
    socket.to(roomId).emit('canvas-cleared');
  });

  // Synchronize entire board (e.g. from JSON import or undo/redo)
  socket.on('sync-elements', ({ roomId, elements }: { roomId: string; elements: WhiteboardElement[] }) => {
    if (!roomId || !elements || currentRoomId !== roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    room.elements.clear();
    for (const el of elements) {
      room.elements.set(el.id, el);
    }

    socket.to(roomId).emit('elements-synced', elements);
  });

  socket.on('disconnect', () => {
    leaveCurrentRoom();
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`[WS] Whiteboard WebSocket Server running on http://localhost:${PORT}`);
});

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
    origin: '*',
    methods: ['GET', 'POST']
  }
});

interface RoomData {
  elements: Map<string, WhiteboardElement>;
  users: Map<string, User>;
}

const rooms = new Map<string, RoomData>();

function getOrCreateRoom(roomId: string): RoomData {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      elements: new Map<string, WhiteboardElement>(),
      users: new Map<string, User>()
    };
    rooms.set(roomId, room);
  }
  return room;
}

// REST endpoints
app.get('/api/health', (req, res) => {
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

  socket.on('join-room', ({ roomId, user }: { roomId: string; user: User }) => {
    if (!roomId || !user) return;

    // Leave previous room if any
    if (currentRoomId && currentRoomId !== roomId) {
      socket.leave(currentRoomId);
      const prevRoom = rooms.get(currentRoomId);
      if (prevRoom && currentUser) {
        prevRoom.users.delete(currentUser.id);
        socket.to(currentRoomId).emit('user-left', currentUser.id);
      }
    }

    currentRoomId = roomId;
    currentUser = { ...user, id: socket.id };
    socket.join(roomId);

    const room = getOrCreateRoom(roomId);
    room.users.set(currentUser.id, currentUser);

    // Send room state to the newly joined user
    socket.emit('room-state', {
      elements: Array.from(room.elements.values()),
      users: Array.from(room.users.values())
    });

    // Notify other users in the room
    socket.to(roomId).emit('user-joined', currentUser);
  });

  // Cursor movement
  socket.on('cursor-move', ({ roomId, cursor }: { roomId: string; cursor: Point | null }) => {
    if (!roomId || !currentUser) return;
    const room = rooms.get(roomId);
    if (room && room.users.has(currentUser.id)) {
      const u = room.users.get(currentUser.id)!;
      u.cursor = cursor;
    }
    socket.to(roomId).emit('remote-cursor', {
      userId: currentUser.id,
      cursor
    });
  });

  // Laser pointer broadcast (multiple independent trails per user via trailId)
  socket.on('laser-point', ({ roomId, trailId, point }: { roomId: string; trailId: string; point: Point | null }) => {
    if (!roomId || !currentUser || !trailId) return;
    socket.to(roomId).emit('remote-laser', {
      userId: currentUser.id,
      userName: currentUser.name,
      color: currentUser.color,
      trailId,
      point
    });
  });

  // Realtime stroke streaming for pen/highlighter
  socket.on('draw-stream', ({ roomId, strokeId, point, color, width, isHighlighter }: {
    roomId: string;
    strokeId: string;
    point: Point;
    color: string;
    width: number;
    isHighlighter?: boolean;
  }) => {
    if (!roomId || !currentUser) return;
    socket.to(roomId).emit('stream-point', {
      userId: currentUser.id,
      strokeId,
      point,
      color,
      width,
      isHighlighter
    });
  });

  // Finish a streamed stroke
  socket.on('draw-stream-end', ({ roomId, element }: { roomId: string; element: WhiteboardElement }) => {
    if (!roomId || !element) return;
    const room = getOrCreateRoom(roomId);
    room.elements.set(element.id, element);
    socket.to(roomId).emit('stream-ended', {
      userId: currentUser?.id || socket.id,
      element
    });
  });

  // Finished element drawn or added
  socket.on('draw-element', ({ roomId, element }: { roomId: string; element: WhiteboardElement }) => {
    if (!roomId || !element) return;
    const room = getOrCreateRoom(roomId);
    room.elements.set(element.id, element);
    socket.to(roomId).emit('element-drawn', element);
  });

  // Elements updated (move, resize, color change)
  socket.on('update-elements', ({ roomId, elements }: { roomId: string; elements: WhiteboardElement[] }) => {
    if (!roomId || !elements || !elements.length) return;
    const room = getOrCreateRoom(roomId);
    for (const el of elements) {
      room.elements.set(el.id, el);
    }
    socket.to(roomId).emit('elements-updated', elements);
  });

  // Elements deleted
  socket.on('delete-elements', ({ roomId, elementIds }: { roomId: string; elementIds: string[] }) => {
    if (!roomId || !elementIds || !elementIds.length) return;
    const room = getOrCreateRoom(roomId);
    for (const id of elementIds) {
      room.elements.delete(id);
    }
    socket.to(roomId).emit('elements-deleted', elementIds);
  });

  // Clear canvas
  socket.on('clear-canvas', ({ roomId }: { roomId: string }) => {
    if (!roomId) return;
    const room = getOrCreateRoom(roomId);
    room.elements.clear();
    socket.to(roomId).emit('canvas-cleared');
  });

  // Synchronize entire board (e.g. from JSON import or undo/redo)
  socket.on('sync-elements', ({ roomId, elements }: { roomId: string; elements: WhiteboardElement[] }) => {
    if (!roomId || !elements) return;
    const room = getOrCreateRoom(roomId);
    room.elements.clear();
    for (const el of elements) {
      room.elements.set(el.id, el);
    }
    socket.to(roomId).emit('elements-synced', elements);
  });

  socket.on('disconnect', () => {
    if (currentRoomId && currentUser) {
      const room = rooms.get(currentRoomId);
      if (room) {
        room.users.delete(currentUser.id);
        socket.to(currentRoomId).emit('user-left', currentUser.id);
        if (room.users.size === 0 && room.elements.size === 0) {
          rooms.delete(currentRoomId);
        }
      }
    }
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚀 Whiteboard WebSocket Server running on http://localhost:${PORT}`);
});

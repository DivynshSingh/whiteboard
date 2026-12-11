import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { WhiteboardElement, User, Point } from './types.js';

const app = express();
app.use(cors());
app.use(express.json());

const logEvent = (scope: string, message: string, meta?: Record<string, unknown>) => {
  const ts = new Date().toISOString();
  if (meta) {
    console.log(`${ts} [${scope}] ${message}`, JSON.stringify(meta));
  } else {
    console.log(`${ts} [${scope}] ${message}`);
  }
};

const pickHeaders = (headers: http.IncomingHttpHeaders) => ({
  host: headers.host,
  origin: headers.origin,
  connection: headers.connection,
  upgrade: headers.upgrade,
  userAgent: headers['user-agent'],
  xForwardedFor: headers['x-forwarded-for'],
  xForwardedProto: headers['x-forwarded-proto'],
  xForwardedHost: headers['x-forwarded-host'],
  secWebSocketVersion: headers['sec-websocket-version'],
  secWebSocketKey: headers['sec-websocket-key'] ? 'present' : undefined,
  secWebSocketExtensions: headers['sec-websocket-extensions'],
  secWebSocketProtocol: headers['sec-websocket-protocol']
});

const getEngineSid = (conn: unknown): string | undefined => {
  return (conn as { id?: string } | undefined)?.id;
};

const getRemoteAddress = (socket: unknown): string | undefined => {
  return (socket as { remoteAddress?: string } | undefined)?.remoteAddress;
};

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

// Log all incoming HTTP requests (must be attached after Socket.IO wraps 'request')
server.prependListener('request', (req, res) => {
  const startedAt = Date.now();
  const remoteAddress = req.socket?.remoteAddress;

  logEvent('HTTP:REQ', `${req.method || 'GET'} ${req.url || ''}`, {
    httpVersion: req.httpVersion,
    remoteAddress,
    headers: pickHeaders(req.headers)
  });

  res.on('finish', () => {
    logEvent('HTTP:RES', `${req.method || 'GET'} ${req.url || ''}`, {
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt
    });
  });

  res.on('close', () => {
    if (!res.writableFinished) {
      logEvent('HTTP:ABORT', `${req.method || 'GET'} ${req.url || ''}`, {
        statusCode: res.statusCode,
        durationMs: Date.now() - startedAt
      });
    }
  });
});

// Log every WebSocket upgrade attempt before Engine.IO handles/aborts it
server.prependListener('upgrade', (req, socket, head) => {
  const startedAt = Date.now();

  logEvent('HTTP:UPGRADE', `Upgrade request ${req.url || ''}`, {
    httpVersion: req.httpVersion,
    remoteAddress: getRemoteAddress(socket),
    headBytes: head.length,
    headers: pickHeaders(req.headers)
  });

  socket.on('error', (err) => {
    logEvent('HTTP:UPGRADE_ERR', `Upgrade socket error ${req.url || ''}`, {
      error: err.message
    });
  });

  socket.once('close', (hadError?: boolean) => {
    logEvent('HTTP:UPGRADE_CLOSE', `Upgrade socket closed ${req.url || ''}`, {
      hadError: Boolean(hadError),
      durationMs: Date.now() - startedAt
    });
  });
});

server.on('clientError', (err, socket) => {
  logEvent('HTTP:CLIENT_ERR', err.message, {
    code: (err as NodeJS.ErrnoException).code,
    remoteAddress: getRemoteAddress(socket)
  });
});

io.engine.on('initial_headers', (headers: Record<string, string | string[]>, req: http.IncomingMessage) => {
  logEvent('ENGINE:HEADERS', `Initial headers ${req.url || ''}`, { headers });
});

io.engine.on(
  'connection_error',
  (err: { req?: http.IncomingMessage; code: number; message: string; context?: unknown }) => {
    logEvent('ENGINE:CONN_ERR', err.message, {
      code: err.code,
      context: err.context,
      url: err.req?.url,
      headers: err.req ? pickHeaders(err.req.headers) : undefined
    });
  }
);

io.engine.on('connection', (rawSocket) => {
  const sid = getEngineSid(rawSocket);

  logEvent('ENGINE:CONNECT', 'Engine session opened', {
    sid,
    transport: rawSocket.transport.name,
    remoteAddress: rawSocket.remoteAddress,
    origin: rawSocket.request?.headers?.origin
  });

  rawSocket.on('upgrading', (transport: { name: string }) => {
    logEvent('ENGINE:UPGRADING', 'Probing upgrade transport', {
      sid,
      from: rawSocket.transport.name,
      to: transport.name
    });
  });

  rawSocket.on('upgrade', (transport: { name: string }) => {
    logEvent('ENGINE:UPGRADED', 'Transport upgrade complete', {
      sid,
      transport: transport.name
    });
  });

  rawSocket.on('close', (reason: string, description?: unknown) => {
    logEvent('ENGINE:CLOSE', 'Engine session closed', {
      sid,
      transport: rawSocket.transport.name,
      reason,
      description
    });
  });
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

  logEvent('IO:CONNECT', 'Socket.IO connected', {
    socketId: socket.id,
    engineSid: getEngineSid(socket.conn),
    transport: socket.conn.transport.name,
    origin: socket.handshake.headers.origin,
    address: socket.handshake.address
  });

  socket.conn.on('upgrade', (transport) => {
    logEvent('IO:UPGRADE', 'Socket.IO transport upgraded', {
      socketId: socket.id,
      engineSid: getEngineSid(socket.conn),
      transport: transport.name
    });
  });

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
        logEvent('ROOM:CREATE_ERR', 'Missing roomId or user', { socketId: socket.id });
        ack?.({ ok: false, error: 'Room ID is required' });
        return;
      }

      if (rooms.has(trimmedId)) {
        logEvent('ROOM:CREATE_ERR', 'Room already exists', { socketId: socket.id, roomId: trimmedId });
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
      logEvent('ROOM:CREATE_OK', 'Room created', {
        socketId: socket.id,
        roomId: trimmedId,
        transport: socket.conn.transport.name
      });
      ack?.({ ok: true, roomId: trimmedId, user: currentUser, ...state });
    }
  );

  // Join an existing room (fails with "Room not found" if it doesn't exist)
  socket.on(
    'join-room',
    ({ roomId, user }: { roomId: string; user: User }, ack?: (res: RoomAck) => void) => {
      const trimmedId = (roomId || '').trim();

      if (!trimmedId || !user) {
        logEvent('ROOM:JOIN_ERR', 'Missing roomId or user', { socketId: socket.id });
        ack?.({ ok: false, error: 'Room ID is required' });
        return;
      }

      const room = rooms.get(trimmedId);

      if (!room) {
        logEvent('ROOM:JOIN_ERR', 'Room not found', { socketId: socket.id, roomId: trimmedId });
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
      logEvent('ROOM:JOIN_OK', 'Room joined', {
        socketId: socket.id,
        roomId: trimmedId,
        transport: socket.conn.transport.name,
        userCount: room.users.size
      });
      ack?.({ ok: true, roomId: trimmedId, user: currentUser, ...state });
    }
  );

  socket.on('leave-room', () => {
    logEvent('ROOM:LEAVE', 'Client left room', { socketId: socket.id, roomId: currentRoomId });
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

  socket.on('disconnect', (reason, details) => {
    logEvent('IO:DISCONNECT', 'Socket.IO disconnected', {
      socketId: socket.id,
      engineSid: getEngineSid(socket.conn),
      transport: socket.conn.transport.name,
      roomId: currentRoomId,
      reason,
      details
    });
    leaveCurrentRoom();
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`[WS] Whiteboard WebSocket Server running on http://localhost:${PORT}`);
});

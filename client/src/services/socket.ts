import { io, Socket } from 'socket.io-client';
import { WhiteboardElement, User, Point } from '../types';

export interface RoomActionResult {
  ok: boolean;
  error?: string;
  roomId?: string;
  user?: User;
  elements?: WhiteboardElement[];
  users?: User[];
}

class SocketService {
  private socket: Socket | null = null;
  private activeRoomId: string | null = null;

  private getServerUrl(): string {
    return import.meta.env.VITE_SERVER_URL || 'https://riso-board-be.duckdns.org';
  }

  connect(): Socket {
    if (!this.socket) {
      this.socket = io(this.getServerUrl(), {
        transports: ['polling', 'websocket'],
        tryAllTransports: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000
      });
    } else if (!this.socket.connected && !this.socket.active) {
      this.socket.connect();
    }

    return this.socket;
  }

  getSocket() {
    return this.socket;
  }

  private emitRoomAction(
    event: 'create-room' | 'join-room',
    roomId: string,
    user: User
  ): Promise<RoomActionResult> {
    const socket = this.connect();

    return new Promise((resolve) => {
      let settled = false;

      const finish = (res: RoomActionResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.off('connect', sendAction);
        socket.off('connect_error', onConnectError);

        if (res.ok && res.roomId) {
          this.activeRoomId = res.roomId;
        } else if (!this.activeRoomId && !socket.connected) {
          socket.disconnect();
        }

        resolve(res);
      };

      const sendAction = () => {
        socket.emit(event, { roomId, user }, (res: RoomActionResult) => {
          finish(res || { ok: false, error: 'Unexpected server response' });
        });
      };

      const onConnectError = () => {
        finish({ ok: false, error: 'Unable to connect to server' });
      };

      const timer = setTimeout(() => {
        finish({ ok: false, error: 'Server timed out' });
      }, 8000);

      if (socket.connected) {
        sendAction();
        return;
      }

      socket.once('connect', sendAction);
      socket.once('connect_error', onConnectError);
    });
  }

  createRoom(roomId: string, user: User): Promise<RoomActionResult> {
    return this.emitRoomAction('create-room', roomId, user);
  }

  joinRoom(roomId: string, user: User): Promise<RoomActionResult> {
    return this.emitRoomAction('join-room', roomId, user);
  }

  leaveRoom() {
    if (this.activeRoomId && this.socket) {
      this.socket.emit('leave-room');
    }
    this.activeRoomId = null;
  }

  private canEmit(roomId: string): boolean {
    return Boolean(this.socket && this.activeRoomId && this.activeRoomId === roomId);
  }

  emitCursor(roomId: string, cursor: Point | null) {
    if (this.canEmit(roomId)) {
      this.socket!.emit('cursor-move', { roomId, cursor });
    }
  }

  emitLaser(roomId: string, trailId: string, point: Point | null) {
    if (this.canEmit(roomId)) {
      this.socket!.emit('laser-point', { roomId, trailId, point });
    }
  }

  emitDrawStream(
    roomId: string,
    strokeId: string,
    point: Point,
    color: string,
    width: number,
    isHighlighter?: boolean
  ) {
    if (this.canEmit(roomId)) {
      this.socket!.emit('draw-stream', { roomId, strokeId, point, color, width, isHighlighter });
    }
  }

  emitDrawStreamEnd(roomId: string, element: WhiteboardElement) {
    if (this.canEmit(roomId)) {
      this.socket!.emit('draw-stream-end', { roomId, element });
    }
  }

  emitDrawElement(roomId: string, element: WhiteboardElement) {
    if (this.canEmit(roomId)) {
      this.socket!.emit('draw-element', { roomId, element });
    }
  }

  emitUpdateElements(roomId: string, elements: WhiteboardElement[]) {
    if (this.canEmit(roomId)) {
      this.socket!.emit('update-elements', { roomId, elements });
    }
  }

  emitDeleteElements(roomId: string, elementIds: string[]) {
    if (this.canEmit(roomId)) {
      this.socket!.emit('delete-elements', { roomId, elementIds });
    }
  }

  emitClearCanvas(roomId: string) {
    if (this.canEmit(roomId)) {
      this.socket!.emit('clear-canvas', { roomId });
    }
  }

  emitSyncElements(roomId: string, elements: WhiteboardElement[]) {
    if (this.canEmit(roomId)) {
      this.socket!.emit('sync-elements', { roomId, elements });
    }
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.activeRoomId = null;
  }
}

export const socketService = new SocketService();

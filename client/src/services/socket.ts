import { io, Socket } from 'socket.io-client';
import { WhiteboardElement, User, Point } from '../types';

class SocketService {
  private socket: Socket | null = null;

  private getServerUrl(): string {
    if (typeof window !== 'undefined' && window.location) {
      const hostname = window.location.hostname || 'localhost';
      return `http://${hostname}:5000`;
    }
    return 'http://localhost:5000';
  }

  connect() {
    if (!this.socket) {
      const url = this.getServerUrl();
      console.log('Connecting to whiteboard server at:', url);

      this.socket = io(url, {
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 10,
        reconnectionDelay: 1000
      });

      this.socket.on('connect', () => {
        console.log('Connected to whiteboard server, id:', this.socket?.id);
      });

      this.socket.on('connect_error', (err) => {
        console.warn('Socket connection error:', err.message);
      });
    }
    return this.socket;
  }

  getSocket() {
    return this.socket;
  }

  joinRoom(roomId: string, user: User) {
    if (this.socket) {
      this.socket.emit('join-room', { roomId, user });
    }
  }

  emitCursor(roomId: string, cursor: Point | null) {
    if (this.socket) {
      this.socket.emit('cursor-move', { roomId, cursor });
    }
  }

  emitLaser(roomId: string, point: Point | null) {
    if (this.socket) {
      this.socket.emit('laser-point', { roomId, point });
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
    if (this.socket) {
      this.socket.emit('draw-stream', { roomId, strokeId, point, color, width, isHighlighter });
    }
  }

  emitDrawStreamEnd(roomId: string, element: WhiteboardElement) {
    if (this.socket) {
      this.socket.emit('draw-stream-end', { roomId, element });
    }
  }

  emitDrawElement(roomId: string, element: WhiteboardElement) {
    if (this.socket) {
      this.socket.emit('draw-element', { roomId, element });
    }
  }

  emitUpdateElements(roomId: string, elements: WhiteboardElement[]) {
    if (this.socket) {
      this.socket.emit('update-elements', { roomId, elements });
    }
  }

  emitDeleteElements(roomId: string, elementIds: string[]) {
    if (this.socket) {
      this.socket.emit('delete-elements', { roomId, elementIds });
    }
  }

  emitClearCanvas(roomId: string) {
    if (this.socket) {
      this.socket.emit('clear-canvas', { roomId });
    }
  }

  emitSyncElements(roomId: string, elements: WhiteboardElement[]) {
    if (this.socket) {
      this.socket.emit('sync-elements', { roomId, elements });
    }
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}

export const socketService = new SocketService();

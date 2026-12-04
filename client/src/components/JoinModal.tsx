import React, { useState } from 'react';
import { User, WhiteboardElement } from '../types';
import { socketService } from '../services/socket';

export type LobbyMode = 'local' | 'join' | 'create';

interface JoinModalProps {
  initialMode?: LobbyMode;
  initialRoomId: string;
  currentUser: User;
  canDismiss?: boolean;
  onClose?: () => void;
  onEnterLocal: (user: User) => void;
  onEnterRoom: (
    roomId: string,
    user: User,
    elements: WhiteboardElement[],
    users: User[]
  ) => void;
}

const AVATAR_COLORS = [
  '#E33E2B', '#1B4965', '#C25E38', '#2D6A4F',
  '#7B2CBF', '#D97706', '#0F766E', '#181816'
];

export const JoinModal: React.FC<JoinModalProps> = ({
  initialMode = 'local',
  initialRoomId,
  currentUser,
  canDismiss = false,
  onClose,
  onEnterLocal,
  onEnterRoom
}) => {
  const [mode, setMode] = useState<LobbyMode>(initialMode);
  const [roomId, setRoomId] = useState(initialRoomId || '');
  const [name, setName] = useState(currentUser.name);
  const [color, setColor] = useState(currentUser.color);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const switchMode = (nextMode: LobbyMode) => {
    setMode(nextMode);
    setError(null);
  };

  const handleCreateRandomId = () => {
    setRoomId(`riso-${Math.random().toString(36).substring(2, 7)}`);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const nextUser: User = {
      ...currentUser,
      name: name.trim() || 'ANON',
      color
    };

    if (mode === 'local') {
      onEnterLocal(nextUser);
      return;
    }

    const trimmedRoom = roomId.trim();
    if (!trimmedRoom) {
      setError('Please enter a room ID.');
      return;
    }

    setIsSubmitting(true);

    const res =
      mode === 'join'
        ? await socketService.joinRoom(trimmedRoom, nextUser)
        : await socketService.createRoom(trimmedRoom, nextUser);

    setIsSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Unable to enter room.');
      return;
    }

    onEnterRoom(
      res.roomId || trimmedRoom,
      res.user || nextUser,
      res.elements || [],
      res.users || [res.user || nextUser]
    );
  };

  const modeTabs: { id: LobbyMode; label: string }[] = [
    { id: 'local', label: 'LOCAL' },
    { id: 'join', label: 'JOIN A ROOM' },
    { id: 'create', label: 'CREATE A ROOM' }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181816]/65 p-4">
      <div className="bg-[#F4F1EA] border-2 border-[#181816] riso-shadow w-full max-w-[24rem] max-h-[92dvh] overflow-y-auto">
        <div className="bg-[#181816] text-[#F4F1EA] p-4 border-b-2 border-[#181816] flex items-start justify-between">
          <div>
            <div className="font-mono-riso text-[0.65rem] tracking-[0.2em] uppercase text-[#F4D35E]">
              STUDIO LOBBY // SESSION
            </div>
            <h2 className="text-xl font-bold tracking-tight mt-0.5">WHITEBOARD</h2>
          </div>

          {canDismiss && onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="font-mono-riso text-xs bg-[#E33E2B] text-white px-2 py-0.5 font-bold hover:bg-[#c83220]"
            >
              [X]
            </button>
          ) : (
            <span className="font-mono-riso text-[0.68rem] bg-[#E33E2B] text-white px-2 py-0.5 font-semibold">
              {mode === 'local' ? 'ONLY YOU' : 'LIVE SYNC'}
            </span>
          )}
        </div>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-3 border-b-2 border-[#181816] font-mono-riso text-[0.68rem] font-bold">
          {modeTabs.map((tab, i) => {
            const active = mode === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchMode(tab.id)}
                className={`py-2.5 px-2 transition-colors ${
                  i > 0 ? 'border-l-2 border-[#181816]' : ''
                } ${
                  active
                    ? 'bg-[#F4D35E] text-[#181816]'
                    : 'bg-white text-[#6B675E] hover:bg-[#EAE5D9] hover:text-[#181816]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          {mode === 'local' && (
            <div className="p-3 bg-white border-2 border-[#181816]">
              <div className="font-mono-riso text-[0.68rem] font-bold text-[#1B4965] uppercase">
                Local Lobby (Only You)
              </div>
              <p className="text-[#4B4840] mt-1 leading-relaxed">
                Sketch privately on this device. Switch to Join A Room or Create A Room anytime from the top-left bar.
              </p>
            </div>
          )}

          {mode !== 'local' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-mono-riso text-[0.68rem] font-semibold uppercase tracking-wider text-[#181816]">
                  {mode === 'join' ? 'Existing Room ID' : 'New Room ID'}
                </label>

                {mode === 'create' && (
                  <button
                    type="button"
                    onClick={handleCreateRandomId}
                    className="font-mono-riso text-[0.68rem] text-[#1B4965] underline underline-offset-2 hover:text-[#E33E2B] font-semibold"
                  >
                    + RANDOMIZE
                  </button>
                )}
              </div>

              <input
                type="text"
                required
                value={roomId}
                onChange={(e) => {
                  setRoomId(e.target.value);
                  setError(null);
                }}
                placeholder={mode === 'join' ? 'Enter room ID to join' : 'e.g. studio-01'}
                className="w-full px-3 py-2 text-sm font-mono-riso bg-white border-2 border-[#181816] focus:outline-none focus:bg-[#FFFDF7] text-[#181816]"
              />
            </div>
          )}

          <div>
            <label className="font-mono-riso text-[0.68rem] font-semibold uppercase tracking-wider text-[#181816] block mb-1.5">
              Your Handle
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Dieter"
              className="w-full px-3 py-2 text-sm bg-white border-2 border-[#181816] focus:outline-none focus:bg-[#FFFDF7] text-[#181816]"
            />
          </div>

          <div>
            <label className="font-mono-riso text-[0.68rem] font-semibold uppercase tracking-wider text-[#181816] block mb-2">
              Ink Swatch
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {AVATAR_COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 border-2 border-[#181816] transition-transform ${
                    color === c ? 'scale-110 ring-2 ring-[#E33E2B] ring-offset-2 ring-offset-[#F4F1EA]' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Select color ${c}`}
                />
              ))}
            </div>
          </div>

          {error && (
            <div className="p-2.5 bg-[#E33E2B] text-white border-2 border-[#181816] font-mono-riso text-[0.68rem] font-bold uppercase">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 bg-[#E33E2B] hover:bg-[#c83220] disabled:opacity-60 text-white font-mono-riso font-bold tracking-wider uppercase border-2 border-[#181816] riso-shadow-sm active:translate-x-[1px] active:translate-y-[1px] transition-all text-xs"
          >
            {isSubmitting
              ? mode === 'join'
                ? 'CHECKING ROOM...'
                : 'CREATING ROOM...'
              : mode === 'local'
              ? 'Enter Local Lobby ->'
              : mode === 'join'
              ? 'Join Room ->'
              : 'Create Room ->'}
          </button>
        </form>
      </div>
    </div>
  );
};

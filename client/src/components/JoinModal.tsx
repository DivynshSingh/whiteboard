import React, { useState } from 'react';
import { User } from '../types';

interface JoinModalProps {
  initialRoomId: string;
  currentUser: User;
  onJoin: (roomId: string, user: User) => void;
}

const AVATAR_COLORS = [
  '#E33E2B', '#1B4965', '#C25E38', '#2D6A4F',
  '#7B2CBF', '#D97706', '#0F766E', '#181816'
];

export const JoinModal: React.FC<JoinModalProps> = ({
  initialRoomId,
  currentUser,
  onJoin
}) => {
  const [roomId, setRoomId] = useState(initialRoomId || 'studio-01');
  const [name, setName] = useState(currentUser.name);
  const [color, setColor] = useState(currentUser.color);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onJoin(roomId.trim() || 'studio-01', {
      ...currentUser,
      name: name.trim() || 'ANON',
      color
    });
  };

  const handleCreateNewRoom = () => {
    setRoomId(`riso-${Math.random().toString(36).substring(2, 7)}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181816]/65 p-4">
      <div className="bg-[#F4F1EA] border-2 border-[#181816] riso-shadow w-full max-w-md">
        <div className="bg-[#181816] text-[#F4F1EA] p-5 border-b-2 border-[#181816] flex items-baseline justify-between">
          <div>
            <div className="font-mono-riso text-[10px] tracking-[0.2em] uppercase text-[#F4D35E]">
              ARCHIVAL EDITION // 01
            </div>
            <h2 className="text-2xl font-bold tracking-tight mt-1">RISO.BOARD</h2>
          </div>
          <span className="font-mono-riso text-[11px] bg-[#E33E2B] text-white px-2 py-0.5 font-semibold">
            LIVE CANVAS
          </span>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
          <div>
            <label className="font-mono-riso text-[11px] font-semibold uppercase tracking-wider text-[#181816] block mb-1.5">
              Collaborator Handle
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Dieter"
              className="w-full px-3 py-2.5 text-sm bg-white border-2 border-[#181816] focus:outline-none focus:bg-[#FFFDF7] text-[#181816]"
            />
          </div>

          <div>
            <label className="font-mono-riso text-[11px] font-semibold uppercase tracking-wider text-[#181816] block mb-2">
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

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-mono-riso text-[11px] font-semibold uppercase tracking-wider text-[#181816]">
                Studio Room
              </label>
              <button
                type="button"
                onClick={handleCreateNewRoom}
                className="font-mono-riso text-[11px] text-[#1B4965] underline underline-offset-2 hover:text-[#E33E2B] font-semibold"
              >
                + RANDOMIZE
              </button>
            </div>
            <input
              type="text"
              required
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              placeholder="studio-01"
              className="w-full px-3 py-2.5 text-sm font-mono-riso bg-white border-2 border-[#181816] focus:outline-none focus:bg-[#FFFDF7] text-[#181816]"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-[#E33E2B] hover:bg-[#c83220] text-white font-mono-riso font-bold tracking-wider uppercase border-2 border-[#181816] riso-shadow-sm active:translate-x-[1px] active:translate-y-[1px] transition-all text-xs"
          >
            Enter Studio &rarr;
          </button>
        </form>
      </div>
    </div>
  );
};

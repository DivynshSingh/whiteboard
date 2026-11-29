import React, { useState } from 'react';
import { User } from '../types';
import { Sparkles, ArrowRight, Palette, Users } from 'lucide-react';

interface JoinModalProps {
  initialRoomId: string;
  currentUser: User;
  onJoin: (roomId: string, user: User) => void;
}

const AVATAR_COLORS = [
  '#3b82f6', '#ef4444', '#10b981', '#f59e0b',
  '#8b5cf6', '#ec4899', '#06b6d4', '#f97316'
];

export const JoinModal: React.FC<JoinModalProps> = ({
  initialRoomId,
  currentUser,
  onJoin
}) => {
  const [roomId, setRoomId] = useState(initialRoomId || 'main-room');
  const [name, setName] = useState(currentUser.name);
  const [color, setColor] = useState(currentUser.color);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalRoom = roomId.trim() || 'main-room';
    const finalName = name.trim() || 'Anonymous';
    onJoin(finalRoom, { ...currentUser, name: finalName, color });
  };

  const handleCreateNewRoom = () => {
    const randomCode = Math.random().toString(36).substring(2, 8);
    setRoomId(`room-${randomCode}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="bg-linear-to-r from-blue-600 to-indigo-600 p-6 text-white text-center relative">
          <div className="w-12 h-12 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner">
            <Sparkles size={24} className="text-white" />
          </div>
          <h2 className="text-xl font-bold">Collaborative Whiteboard</h2>
          <p className="text-blue-100 text-xs mt-1">Real-time sketching, brainstorming & multiplayer canvas</p>
        </div>

        {/* Body Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Your Nickname</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sarah Connor"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-blue-500 focus:ring-1 focus:ring-blue-500 text-slate-800"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 flex items-center gap-1.5 mb-1.5">
              <Palette size={13} className="text-slate-500" />
              <span>Cursor & Presence Color</span>
            </label>
            <div className="flex items-center gap-2">
              {AVATAR_COLORS.map(c => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full transition-all ${
                    color === c ? 'scale-115 ring-2 ring-blue-500 ring-offset-2' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-slate-700 flex items-center gap-1">
                <Users size={13} className="text-slate-500" />
                <span>Room Name / Code</span>
              </label>
              <button
                type="button"
                onClick={handleCreateNewRoom}
                className="text-[11px] text-blue-600 hover:text-blue-700 font-medium"
              >
                + New Random Room
              </button>
            </div>
            <input
              type="text"
              required
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              placeholder="e.g. brain-storm-101"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:outline-blue-500 focus:ring-1 focus:ring-blue-500 text-slate-800"
            />
          </div>

          <button
            type="submit"
            className="w-full mt-2 py-3 bg-linear-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold rounded-xl flex items-center justify-center gap-2 shadow-md shadow-blue-500/25 transition-all text-sm active:scale-98"
          >
            <span>Enter Board</span>
            <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </div>
  );
};

# 🎨 CollabBoard - Real-Time Collaborative Whiteboard

A full-stack, real-time multiplayer whiteboard application built with **React**, **Vite**, **TypeScript**, **Tailwind CSS**, and **Socket.io**.

![Whiteboard Demo Preview](https://raw.githubusercontent.com/lucide-icons/lucide/main/icons/presentation.svg)

---

## ✨ Features

- 👥 **Multiplayer Real-Time Collaboration**:
  - Live socket-synced rooms with shareable room codes and URLs (`?room=XYZ`).
  - Real-time cursors with usernames and custom user colors.
  - Streaming strokes: See sketches and lines as other users are drawing them.
  - Live user presence avatar pill list and room participant counter.
- 🖌️ **Full Creative Drawing Suite**:
  - **Freehand Pen**: Smooth curves with adjustable stroke width and colors.
  - **Highlighter**: Semi-transparent highlighter with smooth line rendering.
  - **Shapes**: Rectangles (with rounded corners), Circles/Ellipses with customizable fill (Transparent, Tint, Solid) and borders (Solid, Dashed, Dotted).
  - **Connectors & Lines**: Straight lines and directional arrows.
  - **Rich Text**: In-place typography with configurable font size, bold, and italic styles.
  - **Sticky Notes**: Miro/FigJam style colored post-it notes with auto-wrapping text, editable by clicking or double-clicking.
  - **Laser Pointer**: Glowing, fading laser trail for interactive presentations.
  - **Object Eraser**: Point-and-click or drag-to-erase any element.
- 📐 **Infinite Canvas, Pan & Zoom**:
  - Infinite dot-grid background that scales and translates seamlessly.
  - Pan via Hand tool (`H`), Middle-click, or `Spacebar + Drag`.
  - Zoom via mouse wheel (centered on cursor) or Zoom controls (`-`, `+`, Reset to 100%).
- 🎯 **Selection, Move & Resize**:
  - Marquee drag selection for multiple elements.
  - Drag to move elements.
  - 8-point corner/edge resize handles to resize shapes and sticky notes.
- 🔄 **History & Undo / Redo**:
  - Undo (`Ctrl+Z`) and Redo (`Ctrl+Y` / `Ctrl+Shift+Z`) synchronized with canvas state.
  - Duplicate (`Ctrl+D`) selected elements.
- 💾 **Export & Backup**:
  - Export canvas to crisp **PNG** image.
  - Export / Save board backup to **JSON**.
  - Import / Load board from **JSON** file.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `V` | Select / Move Tool |
| `H` / `Space + Drag` | Pan / Hand Tool |
| `P` | Freehand Pen |
| `Shift + P` | Highlighter |
| `E` | Eraser |
| `R` | Rectangle Shape |
| `O` | Ellipse / Circle Shape |
| `A` | Arrow Connector |
| `L` | Straight Line |
| `T` | Text Tool |
| `S` | Sticky Note |
| `K` | Laser Pointer |
| `Ctrl + Z` | Undo |
| `Ctrl + Y` or `Ctrl + Shift + Z` | Redo |
| `Ctrl + D` | Duplicate Selected |
| `Delete` / `Backspace` | Delete Selected |

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v18+)
- npm

### 1. Install Dependencies
```bash
npm run install:all
```
*(or run `npm install` in the root, `/client`, and `/server`)*

### 2. Run Locally (Fullstack)
```bash
npm run dev
```
This runs both:
- **WebSocket Backend**: `http://localhost:5000`
- **Vite React Frontend**: `http://localhost:5173`

Open `http://localhost:5173` in your browser. Open a second browser tab (or incognito window) with the same room code to test live real-time multiplayer drawing!

---

## 📁 Project Structure

```
├── client/                     # Vite + React 19 + TypeScript Frontend
│   ├── src/
│   │   ├── components/
│   │   │   ├── Navbar.tsx      # Room code, users presence, zoom, undo/redo, export
│   │   │   ├── Toolbar.tsx     # Floating tool dock with shortcuts
│   │   │   ├── PropertiesPanel.tsx # Colors, stroke width, fills, typography
│   │   │   ├── WhiteboardCanvas.tsx # Canvas rendering & event listeners
│   │   │   └── JoinModal.tsx   # Nickname, avatar color, and room selector
│   │   ├── services/
│   │   │   └── socket.ts       # Socket.io client manager
│   │   ├── utils/
│   │   │   ├── geometry.ts     # Hit-testing, bounding boxes, resize calculations
│   │   │   ├── renderer.ts     # Canvas 2D render loop (grid, strokes, shapes, cursors)
│   │   │   └── export.ts       # PNG/JSON exporter & importer
│   │   ├── types.ts            # Element, User, and Camera type definitions
│   │   └── App.tsx             # Main application orchestrator
│   └── package.json
├── server/                     # Node.js + Express + Socket.io Server
│   ├── src/
│   │   ├── types.ts            # Shared schema definitions
│   │   └── index.ts            # Realtime WebSocket room synchronization
│   └── package.json
└── package.json                # Root orchestration scripts
```

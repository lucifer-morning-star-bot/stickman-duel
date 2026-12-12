const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_ROOM_PLAYERS = 6;

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript'
};

const server = http.createServer((req, res) => {
  const safePath = req.url === '/' ? 'index.html' : req.url.replace(/^\/+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  const ext = path.extname(filePath);
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end('File Not Found');
    }
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'text/plain' });
    res.end(content);
  });
});

const wss = new WebSocket.Server({ server });
const rooms = new Map(); // code -> { code, hostId, gameMode: 'ffa'|'teams', inMatch, players: [], arena, rematchVotes: Set }
let quickMatchQueue = null;
let nextClientId = 1;

function generateRoomCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? generateRoomCode() : code;
}

function createArenaConfig() {
  return {
    wind: Number(((Math.random() * 2 - 1) * 0.14).toFixed(3)),
    leftY: 390 + Math.floor(Math.random() * 50),
    rightY: 390 + Math.floor(Math.random() * 50),
    pillarHeight: 85 + Math.floor(Math.random() * 75),
    floaterY: Math.random() < 0.65 ? (150 + Math.floor(Math.random() * 80)) : null
  };
}

function sendJSON(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

function broadcastRoom(room, payload, excludeWs = null) {
  room.players.forEach(p => {
    if (p.ws !== excludeWs) sendJSON(p.ws, payload);
  });
}

function syncLobby(room) {
  const roster = room.players.map((p, idx) => ({
    id: p.id,
    name: p.name,
    slot: idx,
    team: idx % 2 === 0 ? 'blue' : 'red',
    isHost: p.id === room.hostId
  }));
  broadcastRoom(room, {
    type: 'lobby_update',
    roomCode: room.code,
    hostId: room.hostId,
    gameMode: room.gameMode,
    players: roster
  });
}

function startRoomMatch(room) {
  room.inMatch = true;
  room.arena = createArenaConfig();
  room.rematchVotes.clear();

  const roster = room.players.map((p, idx) => ({
    id: p.id,
    name: p.name,
    slot: idx,
    team: room.gameMode === 'teams' ? (idx % 2 === 0 ? 'blue' : 'red') : `ffa-${idx}`
  }));

  room.players.forEach((p, idx) => {
    sendJSON(p.ws, {
      type: 'match_start',
      roomCode: room.code,
      gameMode: room.gameMode,
      mySlot: idx,
      players: roster,
      arena: room.arena
    });
  });
}
function cleanupPlayer(ws) {
  if (quickMatchQueue === ws) quickMatchQueue = null;

  if (ws.roomCode && rooms.has(ws.roomCode)) {
    const room = rooms.get(ws.roomCode);
    room.players = room.players.filter(p => p.ws !== ws);
    room.rematchVotes.delete(ws.clientId);

    if (room.players.length === 0) {
      rooms.delete(ws.roomCode);
    } else {
      // Promote next player to host if the host left
      if (room.hostId === ws.clientId) {
        room.hostId = room.players[0].id;
      }
      if (room.inMatch) {
        broadcastRoom(room, { type: 'player_left', slot: ws.slot, name: ws.playerName });
      } else {
        syncLobby(room);
      }
    }
  }
  ws.roomCode = null;
}

wss.on('connection', (ws) => {
  ws.clientId = nextClientId++;
  ws.roomCode = null;
  ws.playerName = `Player ${ws.clientId}`;
  sendJSON(ws, { type: 'welcome', clientId: ws.clientId });

  ws.on('message', (raw) => {
    let data;
    try { data = JSON.parse(raw); } catch { return; }

    switch (data.type) {
      case 'create_room': {
        cleanupPlayer(ws);
        const code = generateRoomCode();
        ws.playerName = String(data.name || `Host #${ws.clientId}`).slice(0, 14);
        const room = {
          code,
          hostId: ws.clientId,
          gameMode: 'ffa', // 'ffa' or 'teams'
          inMatch: false,
          players: [{ id: ws.clientId, name: ws.playerName, ws }],
          arena: null,
          rematchVotes: new Set()
        };
        rooms.set(code, room);
        ws.roomCode = code;
        syncLobby(room);
        break;
      }

      case 'join_room': {
        cleanupPlayer(ws);
        const code = String(data.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) return sendJSON(ws, { type: 'error', message: 'Room not found. Check the code!' });
        if (room.players.length >= MAX_ROOM_PLAYERS) return sendJSON(ws, { type: 'error', message: 'Room is full (Max 6 players).' });
        if (room.inMatch) return sendJSON(ws, { type: 'error', message: 'Match already in progress! Wait for next round.' });

        ws.playerName = String(data.name || `Pro #${ws.clientId}`).slice(0, 14);
        room.players.push({ id: ws.clientId, name: ws.playerName, ws });
        ws.roomCode = code;
        syncLobby(room);
        break;
      }

      case 'set_room_mode': {
        const room = rooms.get(ws.roomCode);
        if (!room || room.hostId !== ws.clientId || room.inMatch) return;
        room.gameMode = data.gameMode === 'teams' ? 'teams' : 'ffa';
        syncLobby(room);
        break;
      }

      case 'start_room_match': {
        const room = rooms.get(ws.roomCode);
        if (!room || room.hostId !== ws.clientId || room.players.length < 2) return;
        startRoomMatch(room);
        break;
      }

      case 'quick_match': {
        cleanupPlayer(ws);
        ws.playerName = String(data.name || `Player #${ws.clientId}`).slice(0, 14);
        if (quickMatchQueue && quickMatchQueue.readyState === WebSocket.OPEN && quickMatchQueue !== ws) {
          const opp = quickMatchQueue;
          quickMatchQueue = null;
          const code = generateRoomCode();
          const room = {
            code,
            hostId: opp.clientId,
            gameMode: 'ffa',
            inMatch: true,
            players: [
              { id: opp.clientId, name: opp.playerName, ws: opp },
              { id: ws.clientId, name: ws.playerName, ws }
            ],
            arena: null,
            rematchVotes: new Set()
          };
          rooms.set(code, room);
          opp.roomCode = code;
          ws.roomCode = code;
          startRoomMatch(room);
        } else {
          quickMatchQueue = ws;
          sendJSON(ws, { type: 'waiting_quick_match' });
        }
        break;
      }

      case 'cancel_matchmaking': {
        cleanupPlayer(ws);
        break;
      }

      case 'sync_state':
      case 'shoot':
      case 'hit': {
        const room = rooms.get(ws.roomCode);
        if (!room) return;
        broadcastRoom(room, data, ws);
        break;
      }

            case 'lobby_chat': {
        const room = rooms.get(ws.roomCode);
        if (!room) return;
        const safeText = String(data.text || '').slice(0, 24);
        broadcastRoom(room, {
          type: 'lobby_chat',
          sender: ws.playerName,
          text: safeText
        });
        break;
      }

      case 'rematch': {
        const room = rooms.get(ws.roomCode);
        if (!room) return;
        room.rematchVotes.add(ws.clientId);
        broadcastRoom(room, {
          type: 'rematch_update',
          votes: room.rematchVotes.size,
          needed: room.players.length
        });
        if (room.rematchVotes.size >= room.players.length) {
          startRoomMatch(room);
        }
        break;
      }
    }
  });

  ws.on('close', () => cleanupPlayer(ws));
});

server.listen(PORT, () => {
  console.log(`Stickman Duel 6-Player Server running at http://localhost:${PORT}`);
});

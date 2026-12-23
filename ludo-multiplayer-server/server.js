const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("node:crypto");
const {
  createGame,
  rollDice,
  movePiece,
  getLegalMoves
} = require("./src/game");

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;
const ROOM_CODE_LENGTH = 6;
const app = express();
app.use(express.json());

app.get("/", (_req, res) => {
  res.json({
    name: "Ludo Multiplayer Server",
    status: "online",
    socket: "Socket.IO",
    endpoints: { health: "/health" }
  });
});
app.get("/health", (_req, res) => res.json({ ok: true, rooms: rooms.size }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(",").map((v) => v.trim())
      : "*",
    methods: ["GET", "POST"]
  },
  transports: ["websocket", "polling"]
});

const rooms = new Map();
const socketToRoom = new Map();

function cleanName(value) {
  const name = String(value || "").trim().replace(/\s+/g, " ").slice(0, 18);
  return name || "Guest";
}

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = Array.from(crypto.randomBytes(ROOM_CODE_LENGTH))
      .map((n) => chars[n % chars.length]).join("");
  } while (rooms.has(code));
  return code;
}

function publicRoom(room) {
  return {
    code: room.code,
    isPrivate: room.isPrivate,
    status: room.status,
    maxPlayers: MAX_PLAYERS,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      connected: p.connected,
      isHost: p.id === room.hostId
    }))
  };
}

function emitRoom(room) {
  io.to(room.code).emit("room:updated", publicRoom(room));
  if (!room.isPrivate && room.status === "waiting") {
    io.emit("rooms:list", listPublicRooms());
  }
}

function listPublicRooms() {
  return [...rooms.values()]
    .filter((r) => !r.isPrivate && r.status === "waiting" && r.players.length < MAX_PLAYERS)
    .map(publicRoom);
}

function emitError(socket, message, code = "BAD_REQUEST") {
  socket.emit("app:error", { code, message });
}

function getRoomForSocket(socket) {
  const code = socketToRoom.get(socket.id);
  return code ? rooms.get(code) : null;
}

function addPlayer(socket, room, name) {
  if (room.players.length >= MAX_PLAYERS) {
    emitError(socket, "Esta sala já está cheia.", "ROOM_FULL");
    return false;
  }
  if (room.status !== "waiting") {
    emitError(socket, "A partida já começou.", "GAME_STARTED");
    return false;
  }

  const player = {
    id: socket.id,
    name: cleanName(name),
    color: room.players.length,
    connected: true
  };
  room.players.push(player);
  socket.join(room.code);
  socketToRoom.set(socket.id, room.code);
  socket.emit("room:joined", {
    room: publicRoom(room),
    playerId: player.id
  });
  emitRoom(room);
  return true;
}

function removePlayer(socket, { disconnect = false } = {}) {
  const room = getRoomForSocket(socket);
  if (!room) return;

  const index = room.players.findIndex((p) => p.id === socket.id);
  if (index >= 0) {
    if (disconnect && room.status === "playing") {
      room.players[index].connected = false;
      socketToRoom.delete(socket.id);
      emitRoom(room);
      io.to(room.code).emit("player:disconnected", { playerId: socket.id });
      return;
    }

    room.players.splice(index, 1);
    room.players.forEach((p, i) => { p.color = i; });
  }

  socket.leave(room.code);
  socketToRoom.delete(socket.id);

  if (room.players.length === 0) {
    rooms.delete(room.code);
  } else {
    if (room.hostId === socket.id) room.hostId = room.players[0].id;
    if (room.status === "playing") {
      // A saída durante a partida encerra a sala nesta versão inicial de testes.
      room.status = "finished";
      room.game = null;
      io.to(room.code).emit("game:ended", {
        reason: "PLAYER_LEFT",
        message: "A partida foi encerrada porque um jogador saiu."
      });
    }
    emitRoom(room);
  }
}

io.on("connection", (socket) => {
  socket.emit("rooms:list", listPublicRooms());

  socket.on("rooms:list:request", () => {
    socket.emit("rooms:list", listPublicRooms());
  });

  socket.on("room:create", (payload = {}) => {
    if (getRoomForSocket(socket)) {
      emitError(socket, "Você já está em uma sala. Saia dela antes de criar outra.");
      return;
    }

    const isPrivate = payload.isPrivate !== false;
    const code = makeCode();
    const room = {
      code,
      isPrivate,
      status: "waiting",
      hostId: socket.id,
      players: [],
      game: null
    };
    rooms.set(code, room);
    addPlayer(socket, room, payload.name);
    socket.emit("room:created", { code, room: publicRoom(room) });
  });

  socket.on("room:join", (payload = {}) => {
    if (getRoomForSocket(socket)) {
      emitError(socket, "Você já está em uma sala. Saia dela antes de entrar em outra.");
      return;
    }
    const code = String(payload.code || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return emitError(socket, "Sala não encontrada.", "ROOM_NOT_FOUND");
    addPlayer(socket, room, payload.name);
  });

  socket.on("room:quick-join", (payload = {}) => {
    if (getRoomForSocket(socket)) {
      emitError(socket, "Você já está em uma sala.");
      return;
    }
    const room = [...rooms.values()].find((r) =>
      !r.isPrivate && r.status === "waiting" && r.players.length < MAX_PLAYERS
    );
    if (!room) {
      socket.emit("room:quick-join:none");
      return;
    }
    addPlayer(socket, room, payload.name);
  });

  socket.on("room:leave", () => removePlayer(socket));
  socket.on("room:start", () => {
    const room = getRoomForSocket(socket);
    if (!room) return emitError(socket, "Você não está em uma sala.");
    if (room.hostId !== socket.id) return emitError(socket, "Somente o anfitrião pode iniciar.");
    if (room.status !== "waiting") return emitError(socket, "A partida já foi iniciada.");
    if (room.players.length !== MAX_PLAYERS) {
      return emitError(socket, "São necessários 4 jogadores para iniciar a partida.");
    }

    room.status = "playing";
    room.game = createGame(room.players.map((p) => p.color));
    io.to(room.code).emit("game:started", {
      room: publicRoom(room),
      state: room.game
    });
    emitRoom(room);
  });

  socket.on("game:roll", () => {
    const room = getRoomForSocket(socket);
    if (!room || room.status !== "playing" || !room.game) {
      return emitError(socket, "Não existe uma partida ativa.");
    }
    const player = room.players.find((p) => p.id === socket.id);
    if (!player || player.color !== room.game.turn) return emitError(socket, "Não é sua vez.");
    if (room.game.phase !== "roll") return emitError(socket, "Você precisa mover uma peça primeiro.");

    const dice = crypto.randomInt(1, 7);
    room.game = rollDice(room.game, dice);
    io.to(room.code).emit("game:state", {
      state: room.game,
      event: { type: "dice", playerId: socket.id, value: dice }
    });
  });

  socket.on("game:move", (payload = {}) => {
    const room = getRoomForSocket(socket);
    if (!room || room.status !== "playing" || !room.game) {
      return emitError(socket, "Não existe uma partida ativa.");
    }
    const player = room.players.find((p) => p.id === socket.id);
    if (!player || player.color !== room.game.turn) return emitError(socket, "Não é sua vez.");

    const pieceIndex = Number(payload.pieceIndex);
    if (!Number.isInteger(pieceIndex) || pieceIndex < 0 || pieceIndex > 3) {
      return emitError(socket, "Peça inválida.");
    }
    const legal = getLegalMoves(room.game);
    if (!legal.includes(pieceIndex)) return emitError(socket, "Essa peça não pode ser movida.");

    room.game = movePiece(room.game, pieceIndex);
    io.to(room.code).emit("game:state", {
      state: room.game,
      event: { type: "move", playerId: socket.id, pieceIndex }
    });

    if (room.game.winner !== null) {
      room.status = "finished";
      io.to(room.code).emit("game:ended", {
        reason: "WINNER",
        winner: room.game.winner,
        message: `${room.players.find((p) => p.color === room.game.winner)?.name || "Um jogador"} venceu!`
      });
      emitRoom(room);
    }
  });

  socket.on("disconnect", () => removePlayer(socket, { disconnect: true }));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Ludo server listening on port ${PORT}`);
});

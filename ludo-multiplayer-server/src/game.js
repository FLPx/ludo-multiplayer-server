const PLAYER_COUNT = 4;
const START = [0, 13, 26, 39];
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createGame(players = [0, 1, 2, 3]) {
  if (!Array.isArray(players) || players.length !== PLAYER_COUNT) {
    throw new Error("A partida precisa de exatamente 4 jogadores.");
  }
  return {
    players: [...players],
    pieces: Array.from({ length: PLAYER_COUNT }, () => [-1, -1, -1, -1]),
    turn: players[0],
    dice: null,
    phase: "roll",
    sixes: 0,
    winner: null,
    log: "Vez do jogador 1. Jogue o dado."
  };
}

function getLegalMoves(state) {
  if (!state || state.phase !== "move" || state.winner !== null) return [];
  return [0, 1, 2, 3].filter((i) => {
    const position = state.pieces[state.turn][i];
    return position === -1 ? state.dice === 6 : position + state.dice <= 56;
  });
}

function nextTurn(state) {
  const currentIndex = state.players.indexOf(state.turn);
  state.turn = state.players[(currentIndex + 1) % state.players.length];
  state.dice = null;
  state.phase = "roll";
  state.sixes = 0;
}

function rollDice(previous, value) {
  if (!Number.isInteger(value) || value < 1 || value > 6) {
    throw new Error("O dado precisa ser um número entre 1 e 6.");
  }
  const state = clone(previous);
  if (state.phase !== "roll" || state.winner !== null) return state;

  state.dice = value;
  state.sixes = value === 6 ? state.sixes + 1 : 0;

  if (state.sixes === 3) {
    state.log = "O jogador tirou três 6 seguidos e perdeu a vez.";
    nextTurn(state);
    return state;
  }

  state.phase = "move";
  if (getLegalMoves(state).length === 0) {
    state.log = "O jogador não tem jogada possível.";
    nextTurn(state);
    state.dice = value;
    return state;
  }

  state.log = value === 6
    ? "Tirou 6! Saia com uma peça da base ou mova uma peça."
    : `Tirou ${value}. Escolha uma peça.`;
  return state;
}

function movePiece(previous, pieceIndex) {
  const state = clone(previous);
  if (!getLegalMoves(state).includes(pieceIndex)) {
    throw new Error("Movimento inválido.");
  }

  const player = state.turn;
  const dice = state.dice;
  const oldPosition = state.pieces[player][pieceIndex];
  const newPosition = oldPosition === -1 ? 0 : oldPosition + dice;
  state.pieces[player][pieceIndex] = newPosition;

  let captures = 0;
  if (newPosition <= 50) {
    const trackPosition = (START[player] + newPosition) % 52;
    if (!SAFE.has(trackPosition)) {
      for (const opponent of state.players) {
        if (opponent === player) continue;
        state.pieces[opponent].forEach((position, index) => {
          if (
            position >= 0 &&
            position <= 50 &&
            (START[opponent] + position) % 52 === trackPosition
          ) {
            state.pieces[opponent][index] = -1;
            captures++;
          }
        });
      }
    }
  }

  const reachedHome = newPosition === 56;
  if (state.pieces[player].every((position) => position === 56)) {
    state.winner = player;
    state.phase = "over";
    state.log = "Um jogador venceu a partida!";
    return state;
  }

  const extraTurn = dice === 6 || captures > 0 || reachedHome;
  let message = "Peça movida.";
  if (captures) message = `Capturou ${captures} peça(s)!`;
  if (reachedHome) message = "Uma peça chegou ao destino!";

  if (extraTurn) {
    state.dice = null;
    state.phase = "roll";
    state.log = `${message} Jogue novamente.`;
  } else {
    nextTurn(state);
    state.log = `${message} Próximo jogador.`;
  }
  return state;
}

module.exports = {
  createGame,
  getLegalMoves,
  rollDice,
  movePiece
};

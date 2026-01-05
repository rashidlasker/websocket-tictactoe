import { Board, Game, GameState, Marker, PosList } from "../../shared/game";

// Matches Prisma Game model shape
interface SerializedGame {
  id: number;
  room: string;
  playerX: string;
  playerO: string;
  board: string;
  nextPlayer: string;
  gameState: string;
}

export const serializeGame = (game: Game): SerializedGame => {
  return {
    id: game.id,
    room: game.room,
    playerX: game.playerX,
    playerO: game.playerO,
    board: JSON.stringify(game.board),
    nextPlayer: game.nextPlayer,
    gameState: game.gameState,
  };
};

const isValidGameState = (state: string): state is GameState => {
  return Object.values(GameState).includes(state as GameState);
};

const isValidNextPlayer = (player: string): player is Marker.X | Marker.O => {
  return player === Marker.X || player === Marker.O;
};

const isValidBoard = (board: unknown): board is Board => {
  if (typeof board !== "object" || board === null) {
    return false;
  }
  const boardObj = board as Record<string, unknown>;
  for (const row of PosList) {
    for (const col of PosList) {
      const key = `${row}-${col}`;
      const value = boardObj[key];
      if (value !== Marker.Empty && value !== Marker.X && value !== Marker.O) {
        return false;
      }
    }
  }
  return true;
};

export const deserializeGame = (s: SerializedGame): Game => {
  let board: unknown;
  try {
    board = JSON.parse(s.board);
  } catch {
    throw new Error(`Failed to parse board JSON for game ${s.id}`);
  }

  if (!isValidBoard(board)) {
    throw new Error(`Invalid board data for game ${s.id}`);
  }

  if (!isValidNextPlayer(s.nextPlayer)) {
    throw new Error(`Invalid nextPlayer value for game ${s.id}: ${s.nextPlayer}`);
  }

  if (!isValidGameState(s.gameState)) {
    throw new Error(`Invalid gameState value for game ${s.id}: ${s.gameState}`);
  }

  return {
    id: s.id,
    room: s.room,
    playerX: s.playerX,
    playerO: s.playerO,
    board,
    nextPlayer: s.nextPlayer,
    gameState: s.gameState,
  } as Game;
};

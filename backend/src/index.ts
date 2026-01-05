import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import {
  Marker,
  Game,
  GameState,
  Pos,
  Board,
  PosList,
} from "../../shared/game";
import { produce } from "immer";
import {
  ClientToServerEvents,
  ServerToClientEvents,
} from "../../shared/socket";
import { PrismaClient } from "@prisma/client";

type TransactionClient = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;
import { deserializeGame } from "./models";

const PORT = process.env.PORT || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";

const prisma = new PrismaClient();
const app = express();
const server = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: {
    origin: FRONTEND_URL,
  },
});

io.on("connection", (socket) => {
  socket.on("joinLobby", async () => {
    const playerId = socket.id;

    try {
      // Use upsert to create or update player in a single operation
      await prisma.user.upsert({
        where: { id: playerId },
        update: { activeGameId: null },
        create: { id: playerId, activeGameId: null },
      });

      // Use transaction to prevent race condition when matching players
      const result = await prisma.$transaction(async (tx: TransactionClient) => {
        const availablePlayer = await tx.user.findFirst({
          where: { activeGameId: null, id: { not: playerId } },
        });

        if (!availablePlayer) {
          return null;
        }

        const playerX = Math.random() > 0.5 ? socket.id : availablePlayer.id;
        const playerO = playerX === socket.id ? availablePlayer.id : socket.id;
        const emptyBoard: Board = PosList.reduce((acc, row) => {
          PosList.forEach((col) => {
            acc[`${row}-${col}`] = Marker.Empty;
          });
          return acc;
        }, {} as Board);

        const newGame = await tx.game.create({
          data: {
            room: availablePlayer.id,
            playerX,
            playerO,
            board: JSON.stringify(emptyBoard),
            nextPlayer: Marker.X,
            gameState: GameState.InProgress,
          },
        });

        // Update both players atomically
        await tx.user.updateMany({
          where: { id: { in: [playerX, playerO] } },
          data: { activeGameId: newGame.id },
        });

        return { newGame, availablePlayer };
      });

      if (result) {
        socket.join(result.availablePlayer.id);
        io.to(result.availablePlayer.id).emit(
          "updateGame",
          deserializeGame(result.newGame)
        );
      } else {
        socket.join(playerId);
      }
    } catch (error) {
      console.error("Error in joinLobby:", error);
      socket.emit("error", "Failed to join lobby. Please try again.");
    }
  });

  socket.on("makeMove", async ({ row, col, gameId }) => {
    try {
      // Input validation
      if (!PosList.includes(row) || !PosList.includes(col)) {
        socket.emit("error", "Invalid move position");
        return;
      }

      if (typeof gameId !== "number" || gameId < 0) {
        socket.emit("error", "Invalid game ID");
        return;
      }

      const rawGame = await prisma.game.findUnique({
        where: { id: gameId },
      });

      if (!rawGame) {
        socket.emit("error", "Game not found");
        return;
      }

      const game = deserializeGame(rawGame);
      const playerID = socket.id;

      // Validate player is part of the game
      if (game.playerX !== playerID && game.playerO !== playerID) {
        socket.emit("error", "You are not a player in this game");
        return;
      }

      // Validate game is in progress
      if (game.gameState !== GameState.InProgress) {
        socket.emit("error", "Game is not in progress");
        return;
      }

      // Validate it's the player's turn
      if (
        (game.nextPlayer === Marker.X && game.playerX !== playerID) ||
        (game.nextPlayer === Marker.O && game.playerO !== playerID)
      ) {
        socket.emit("error", "It's not your turn");
        return;
      }

      // Validate move is valid
      if (!isValidMove(row, col, game)) {
        socket.emit("error", "That space is already taken");
        return;
      }

      const nextGameState = produce(game, (draft: Game) => {
        draft.board[`${row}-${col}`] = draft.nextPlayer;
        if (isGameWon(draft)) {
          draft.gameState =
            draft.nextPlayer === Marker.X
              ? GameState.PlayerXWon
              : GameState.PlayerOWon;
        } else if (
          Object.values(draft.board).filter((cell) => cell === Marker.Empty)
            .length === 0
        ) {
          draft.gameState = GameState.Draw;
        }
        draft.nextPlayer = draft.nextPlayer === Marker.X ? Marker.O : Marker.X;
      });

      await prisma.game.update({
        where: { id: gameId },
        data: {
          board: JSON.stringify(nextGameState.board),
          nextPlayer: nextGameState.nextPlayer,
          gameState: nextGameState.gameState,
        },
      });
      io.to(nextGameState.room).emit("updateGame", nextGameState);
    } catch (error) {
      console.error("Error in makeMove:", error);
      socket.emit("error", "Failed to make move. Please try again.");
    }
  });

  socket.on("disconnect", async () => {
    try {
      const player = await prisma.user.findUnique({
        where: { id: socket.id },
      });
      if (player && player.activeGameId) {
        const game = await prisma.game.findUnique({
          where: { id: player.activeGameId },
        });
        if (game && game.gameState === GameState.InProgress) {
          const updatedGame = await prisma.game.update({
            where: { id: game.id },
            data: { gameState: GameState.Quit },
          });
          io.to(game.room).emit("updateGame", deserializeGame(updatedGame));
        }
      }
    } catch (error) {
      console.error("Error in disconnect handler:", error);
    }
  });
});

server.listen(PORT, () => console.log(`Server is running on port ${PORT}`));

function isValidMove(row: Pos, col: Pos, game: Game) {
  return game.board[`${row}-${col}`] === Marker.Empty;
}

function isGameWon(game: Game) {
  const { board } = game;
  for (let i of PosList) {
    // check rows and columns
    if (
      board[`${i}-${0}`] !== Marker.Empty &&
      PosList.every((j) => board[`${i}-${j}`] === board[`${i}-${0}`])
    ) {
      return true;
    }
    if (
      board[`0-${i}`] !== Marker.Empty &&
      PosList.every((j) => board[`${j}-${i}`] === board[`0-${i}`])
    ) {
      return true;
    }
  }
  // check diagonals
  if (
    board[`${Pos.Zero}-${Pos.Zero}`] !== Marker.Empty &&
    PosList.every(
      (i) => board[`${i}-${i}`] === board[`${Pos.Zero}-${Pos.Zero}`]
    )
  ) {
    return true;
  }
  if (
    board[`${Pos.Zero}-${PosList[PosList.length - 1]}`] !== Marker.Empty &&
    PosList.every(
      (i) =>
        board[`${i}-${PosList[PosList.length - 1 - i]}`] ===
        board[`${Pos.Zero}-${PosList[PosList.length - 1]}`]
    )
  ) {
    return true;
  }
  return false;
}

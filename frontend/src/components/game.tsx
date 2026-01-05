"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  Marker,
  Game,
  GameState,
  Board,
  Pos,
  PosList,
} from "../../../shared/game";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "./ui/button";
import { twMerge } from "tailwind-merge";
import { useSocket } from "@/hooks/useSocket";

const TicTacToeGame: React.FC = () => {
  const { socketId, emit, on, off, isConnected } = useSocket();
  const { toast } = useToast();
  const [game, setGame] = useState<Game | null>(null);

  const handleUpdateGame = useCallback((game: Game) => {
    setGame(game);
  }, []);

  const handleError = useCallback(
    (message: string) => {
      toast({
        variant: "destructive",
        title: "Error",
        description: message,
        duration: 2000,
      });
    },
    [toast]
  );

  useEffect(() => {
    if (!isConnected) return;

    emit("joinLobby");
    on("updateGame", handleUpdateGame);
    on("error", handleError);

    return () => {
      off("updateGame", handleUpdateGame);
      off("error", handleError);
    };
  }, [isConnected, emit, on, off, handleUpdateGame, handleError]);

  const isMyTurn = useMemo(() => {
    return (
      game &&
      ((game.nextPlayer === Marker.X && socketId === game.playerX) ||
        (game.nextPlayer === Marker.O && socketId === game.playerO))
    );
  }, [game, socketId]);

  const isSpaceSelectable = (row: Pos, col: Pos) => {
    return (
      game &&
      game.board[`${row}-${col}`] === Marker.Empty &&
      game.gameState === GameState.InProgress &&
      isMyTurn
    );
  };

  const makeMove = (row: Pos, col: Pos) => {
    if (game) {
      if (!isMyTurn) {
        toast({
          variant: "destructive",
          title: "Not your turn.",
          duration: 1000,
        });
        return;
      }
      if (!isSpaceSelectable(row, col)) return;
      emit("makeMove", { row, col, gameId: game.id });
    }
  };

  const startNewGame = () => {
    if (game && game.gameState !== GameState.InProgress) {
      setGame(null);
      emit("joinLobby");
    }
  };

  const message = useMemo(() => {
    if (!isConnected) return "Connecting...";
    if (!game) return "Waiting for another player...";
    if (game.gameState === GameState.InProgress) {
      return (game.nextPlayer === Marker.X && game.playerX === socketId) ||
        (game.nextPlayer === Marker.O && game.playerO === socketId)
        ? "Your turn"
        : "Opponent's turn";
    } else if (game.gameState === GameState.Quit) {
      return "Opponent left the game";
    } else if (game.gameState === GameState.PlayerXWon) {
      return socketId === game.playerX ? "You won!" : "Player X won";
    } else if (game.gameState === GameState.PlayerOWon) {
      return socketId === game.playerO ? "You won!" : "Player O won";
    } else if (game.gameState === GameState.Draw) {
      return "Draw";
    }
  }, [game, socketId, isConnected]);

  const transformBoard = (board: Board): Marker[][] => {
    const transformedBoard: Marker[][] = [];
    for (let i of PosList) {
      transformedBoard.push([]);
      for (let j of PosList) {
        transformedBoard[i].push(board[`${i}-${j}`]);
      }
    }
    return transformedBoard;
  };

  return (
    <div className="flex flex-col justify-center gap-4">
      <h1 className="scroll-m-20 text-4xl font-extrabold tracking-tight lg:text-5xl">
        Tic Tac Toe
      </h1>
      {message && <div>{message}</div>}
      {!!game && (
        <>
          <div>
            <div className="flex flex-col">
              {transformBoard(game.board).map((row, i) => (
                <div key={i} className="flex flex-row justify-center">
                  {row.map((cell, j) => (
                    <div
                      key={j}
                      className={twMerge(
                        "w-16 h-16 flex items-center justify-center border border-gray-300",
                        isSpaceSelectable(i, j)
                          ? "hover:bg-gray-100 cursor-pointer"
                          : ""
                      )}
                      onClick={() => makeMove(i, j)}
                    >
                      {cell}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          {game.gameState !== GameState.InProgress && (
            <Button onClick={startNewGame}>Play again?</Button>
          )}
        </>
      )}
    </div>
  );
};

export default TicTacToeGame;

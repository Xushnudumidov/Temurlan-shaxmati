/**
 * Amir Temur Shaxmati (Tamerlane Chess / Shatranj al-Kabir) Game Engine
 * Board: 11 files (a..k, c=0..10) x 10 ranks (1..10, r=0..9) + 2 Citadels:
 *   - cB (r=8, c=-1): Left of a9 — White's King target citadel
 *   - cW (r=1, c=11): Right of k2 — Black's King target citadel
 */

(function (global) {
  const FILES = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];

  const PIECE_VALUES = {
    K: 20000,
    R: 520,
    G: 480,
    T: 390,
    N: 320,
    C: 290,
    Z: 340, // Shahzoda (promoted King's pawn)
    D: 210,
    E: 190,
    V: 170,
    F: 160,
    P: 100,
  };

  // Pawn promotion targets by starting file (a..k)
  const PAWN_PROMOTIONS = ["F", "D", "C", "E", "F", "Z", "V", "G", "T", "N", "R"];

  function sqKey(r, c) {
    return `${r},${c}`;
  }

  function parseKey(key) {
    const [r, c] = key.split(",").map(Number);
    return { r, c };
  }

  function isMainBoard(r, c) {
    return r >= 0 && r <= 9 && c >= 0 && c <= 10;
  }

  function isCitadel(r, c) {
    return (r === 8 && c === -1) || (r === 1 && c === 11);
  }

  function isValidSquare(r, c) {
    return isMainBoard(r, c) || isCitadel(r, c);
  }

  function coordLabel(r, c) {
    if (r === 8 && c === -1) return "Hisn-B";
    if (r === 1 && c === 11) return "Hisn-W";
    return `${FILES[c]}${r + 1}`;
  }

  function createInitialState() {
    const board = {};

    const put = (r, c, color, type, promo = null) => {
      board[sqKey(r, c)] = promo ? { color, type, promo } : { color, type };
    };

    // White Rank 1 (r=0)
    put(0, 0, "w", "E");
    put(0, 2, "w", "C");
    put(0, 4, "w", "D");
    put(0, 6, "w", "D");
    put(0, 8, "w", "C");
    put(0, 10, "w", "E");

    // White Rank 2 (r=1)
    put(1, 0, "w", "R");
    put(1, 1, "w", "N");
    put(1, 2, "w", "T");
    put(1, 3, "w", "G");
    put(1, 4, "w", "F");
    put(1, 5, "w", "K");
    put(1, 6, "w", "V");
    put(1, 7, "w", "G");
    put(1, 8, "w", "T");
    put(1, 9, "w", "N");
    put(1, 10, "w", "R");

    // White Rank 3 (r=2) - 11 Pawns
    for (let c = 0; c <= 10; c++) {
      put(2, c, "w", "P", PAWN_PROMOTIONS[c]);
    }

    // Black Rank 10 (r=9)
    put(9, 0, "b", "E");
    put(9, 2, "b", "C");
    put(9, 4, "b", "D");
    put(9, 6, "b", "D");
    put(9, 8, "b", "C");
    put(9, 10, "b", "E");

    // Black Rank 9 (r=8)
    put(8, 0, "b", "R");
    put(8, 1, "b", "N");
    put(8, 2, "b", "T");
    put(8, 3, "b", "G");
    put(8, 4, "b", "F");
    put(8, 5, "b", "K");
    put(8, 6, "b", "V");
    put(8, 7, "b", "G");
    put(8, 8, "b", "T");
    put(8, 9, "b", "N");
    put(8, 10, "b", "R");

    // Black Rank 8 (r=7) - 11 Pawns
    for (let c = 0; c <= 10; c++) {
      put(7, c, "b", "P", PAWN_PROMOTIONS[c]);
    }

    return {
      board,
      turn: "w",
      moveNumber: 1,
      halfMoveClock: 0,
      captured: { w: [], b: [] },
      lastMove: null,
      status: "playing", // 'playing', 'checkmate', 'stalemate', 'citadel_draw', 'draw_50'
      winner: null, // 'w', 'b', 'draw'
    };
  }

  function cloneState(state) {
    const board = {};
    for (const k in state.board) {
      board[k] = { ...state.board[k] };
    }
    return {
      board,
      turn: state.turn,
      moveNumber: state.moveNumber,
      halfMoveClock: state.halfMoveClock,
      captured: {
        w: [...state.captured.w],
        b: [...state.captured.b],
      },
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      status: state.status,
      winner: state.winner,
    };
  }

  function canLand(board, r, c, myColor, isKing = false) {
    if (!isValidSquare(r, c)) return false;
    // Only King can enter opponent's citadel; nobody enters own citadel
    if (r === 8 && c === -1) {
      if (!isKing || myColor !== "w") return false;
    }
    if (r === 1 && c === 11) {
      if (!isKing || myColor !== "b") return false;
    }
    const target = board[sqKey(r, c)];
    return !target || target.color !== myColor;
  }

  function generatePseudoMovesForSquare(board, r, c) {
    const piece = board[sqKey(r, c)];
    if (!piece) return [];
    const { color, type } = piece;
    const moves = [];

    const addIfValid = (tr, tc, isKing = false) => {
      if (canLand(board, tr, tc, color, isKing)) {
        moves.push({ fromR: r, fromC: c, toR: tr, toC: tc });
      }
    };

    if (type === "K" || type === "Z") {
      const isKing = type === "K";
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          addIfValid(r + dr, c + dc, isKing);
        }
      }
    } else if (type === "V") {
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dr, dc] of dirs) addIfValid(r + dr, c + dc);
    } else if (type === "F") {
      const dirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
      for (const [dr, dc] of dirs) addIfValid(r + dr, c + dc);
    } else if (type === "E") {
      const dirs = [[2, 2], [2, -2], [-2, 2], [-2, -2]];
      for (const [dr, dc] of dirs) addIfValid(r + dr, c + dc);
    } else if (type === "D") {
      const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
      for (const [dr, dc] of dirs) addIfValid(r + dr, c + dc);
    } else if (type === "N") {
      const leaps = [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];
      for (const [dr, dc] of leaps) addIfValid(r + dr, c + dc);
    } else if (type === "C") {
      const leaps = [[3, 1], [3, -1], [-3, 1], [-3, -1], [1, 3], [1, -3], [-1, 3], [-1, -3]];
      for (const [dr, dc] of leaps) addIfValid(r + dr, c + dc);
    } else if (type === "R") {
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (isMainBoard(nr, nc)) {
          const occ = board[sqKey(nr, nc)];
          if (!occ) {
            moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
          } else {
            if (occ.color !== color) {
              moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (type === "T") {
      // Picket: slides diagonally, minimum distance 2
      const dirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
      for (const [dr, dc] of dirs) {
        let step = 1;
        let nr = r + dr;
        let nc = c + dc;
        while (isMainBoard(nr, nc)) {
          const occ = board[sqKey(nr, nc)];
          if (step >= 2) {
            if (!occ) {
              moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
            } else {
              if (occ.color !== color) {
                moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
              }
              break;
            }
          } else if (occ) {
            // Blocked on step 1
            break;
          }
          step++;
          nr += dr;
          nc += dc;
        }
      }
    } else if (type === "G") {
      // Giraffe: 1 step diagonally (must be empty), then >=3 steps outward orthogonally
      const diagDirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
      for (const [dr, dc] of diagDirs) {
        const mr = r + dr;
        const mc = c + dc;
        if (!isMainBoard(mr, mc)) continue;
        if (board[sqKey(mr, mc)]) continue; // must pass through empty diagonal square

        const orthoRays = [[dr, 0], [0, dc]];
        for (const [orr, occDir] of orthoRays) {
          let dist = 1;
          let nr = mr + orr;
          let nc = mc + occDir;
          while (isMainBoard(nr, nc)) {
            const occ = board[sqKey(nr, nc)];
            if (dist >= 3) {
              if (!occ) {
                moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
              } else {
                if (occ.color !== color) {
                  moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
                }
                break;
              }
            } else if (occ) {
              break;
            }
            dist++;
            nr += orr;
            nc += occDir;
          }
        }
      }
    } else if (type === "P") {
      const fwd = color === "w" ? 1 : -1;
      const nr = r + fwd;
      if (isMainBoard(nr, c) && !board[sqKey(nr, c)]) {
        moves.push({ fromR: r, fromC: c, toR: nr, toC: c });
      }
      for (const dc of [-1, 1]) {
        const nc = c + dc;
        if (isMainBoard(nr, nc)) {
          const occ = board[sqKey(nr, nc)];
          if (occ && occ.color !== color) {
            moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
          }
        }
      }
    }

    return moves;
  }

  function findKing(board, color) {
    for (const key in board) {
      const p = board[key];
      if (p.color === color && p.type === "K") {
        return parseKey(key);
      }
    }
    return null;
  }

  function isSquareAttacked(board, targetR, targetC, byColor) {
    for (const key in board) {
      const p = board[key];
      if (p.color !== byColor) continue;
      const { r, c } = parseKey(key);
      const pseudo = generatePseudoMovesForSquare(board, r, c);
      for (const m of pseudo) {
        if (m.toR === targetR && m.toC === targetC) return true;
      }
    }
    return false;
  }

  function isInCheck(board, color) {
    const king = findKing(board, color);
    if (!king) return false;
    const enemy = color === "w" ? "b" : "w";
    return isSquareAttacked(board, king.r, king.c, enemy);
  }

  function applyMoveOnBoard(board, move) {
    const nextBoard = {};
    for (const k in board) nextBoard[k] = { ...board[k] };
    const fromKey = sqKey(move.fromR, move.fromC);
    const toKey = sqKey(move.toR, move.toC);
    const piece = nextBoard[fromKey];
    const captured = nextBoard[toKey] || null;
    delete nextBoard[fromKey];

    let promotedTo = null;
    if (piece.type === "P") {
      if ((piece.color === "w" && move.toR === 9) || (piece.color === "b" && move.toR === 0)) {
        promotedTo = piece.promo || "F";
        piece.type = promotedTo;
        delete piece.promo;
      }
    }
    nextBoard[toKey] = piece;
    return { nextBoard, captured, movedPiece: piece, promotedTo };
  }

  function getLegalMovesForSquare(state, r, c) {
    const piece = state.board[sqKey(r, c)];
    if (!piece || piece.color !== state.turn || state.status !== "playing") return [];
    const pseudo = generatePseudoMovesForSquare(state.board, r, c);
    return pseudo.filter((m) => {
      const { nextBoard } = applyMoveOnBoard(state.board, m);
      return !isInCheck(nextBoard, piece.color);
    });
  }

  function getAllLegalMoves(state, color = state.turn) {
    if (state.status !== "playing") return [];
    const all = [];
    for (const key in state.board) {
      const p = state.board[key];
      if (p.color !== color) continue;
      const { r, c } = parseKey(key);
      const pseudo = generatePseudoMovesForSquare(state.board, r, c);
      for (const m of pseudo) {
        const { nextBoard } = applyMoveOnBoard(state.board, m);
        if (!isInCheck(nextBoard, color)) {
          all.push(m);
        }
      }
    }
    return all;
  }

  function formatNotation(pieceType, move, captured, promotedTo, isCheck, isMate) {
    const prefix = pieceType === "P" ? "" : pieceType;
    const from = coordLabel(move.fromR, move.fromC);
    const sep = captured ? "x" : "-";
    const to = coordLabel(move.toR, move.toC);
    const promo = promotedTo ? `=${promotedTo}` : "";
    const suffix = isMate ? "#" : isCheck ? "+" : "";
    return `${prefix}${from}${sep}${to}${promo}${suffix}`;
  }

  function makeMove(state, move) {
    const next = cloneState(state);
    const movingPiece = next.board[sqKey(move.fromR, move.fromC)];
    if (!movingPiece) return null;

    const origType = movingPiece.type;
    const { nextBoard, captured, promotedTo } = applyMoveOnBoard(next.board, move);
    next.board = nextBoard;

    if (captured) {
      next.captured[movingPiece.color].push(captured.type);
    }

    if (origType === "P" || captured) {
      next.halfMoveClock = 0;
    } else {
      next.halfMoveClock += 1;
    }

    const oppColor = next.turn === "w" ? "b" : "w";
    next.turn = oppColor;
    if (oppColor === "w") next.moveNumber += 1;

    // Check Citadel safe-haven entry
    const enteredCitadel =
      origType === "K" &&
      ((movingPiece.color === "w" && move.toR === 8 && move.toC === -1) ||
        (movingPiece.color === "b" && move.toR === 1 && move.toC === 11));

    const inCheck = isInCheck(next.board, oppColor);
    const oppMoves = enteredCitadel ? [] : getAllLegalMoves(next, oppColor);

    if (enteredCitadel) {
      next.status = "citadel_draw";
      next.winner = "draw";
    } else if (oppMoves.length === 0) {
      if (inCheck) {
        next.status = "checkmate";
        next.winner = movingPiece.color;
      } else {
        // In Tamerlane Chess, Stalemate is a WIN for the delivering side!
        next.status = "stalemate";
        next.winner = movingPiece.color;
      }
    } else if (next.halfMoveClock >= 100) {
      next.status = "draw_50";
      next.winner = "draw";
    }

    const notation = formatNotation(
      origType,
      move,
      captured,
      promotedTo,
      inCheck,
      next.status === "checkmate" || next.status === "stalemate"
    );

    next.lastMove = {
      ...move,
      notation,
      captured: captured ? captured.type : null,
      promotedTo,
    };

    return next;
  }

  global.TamerlaneEngine = {
    FILES,
    PIECE_VALUES,
    PAWN_PROMOTIONS,
    sqKey,
    parseKey,
    isMainBoard,
    isCitadel,
    isValidSquare,
    coordLabel,
    createInitialState,
    cloneState,
    getLegalMovesForSquare,
    getAllLegalMoves,
    isInCheck,
    makeMove,
  };
})(window);

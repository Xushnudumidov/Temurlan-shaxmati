/**
 * Timurid Multi-Level AI Bot Engine for Tamerlane Chess
 * 5 distinct bots from Elo 650 (Beginner) to Elo 2250 (Grandmaster)
 */

(function (global) {
  const E = global.TamerlaneEngine;

  const BOTS = [
    {
      id: "bobur",
      name: "Shogird Bobur",
      elo: 650,
      country: "UZ",
      depth: 1,
      blunderChance: 0.32,
      avatar: "🧒",
      badge: "Beginner",
    },
    {
      id: "alisher",
      name: "Sipohiy Alisher",
      elo: 1050,
      country: "KZ",
      depth: 1,
      blunderChance: 0.1,
      avatar: "🛡️",
      badge: "Intermediate",
    },
    {
      id: "qosim",
      name: "Lashkarboshi Qosim",
      elo: 1450,
      country: "TR",
      depth: 2,
      blunderChance: 0.03,
      avatar: "⚔️",
      badge: "Tactical",
    },
    {
      id: "navoiy",
      name: "Vazir Navoiy",
      elo: 1850,
      country: "AZ",
      depth: 2,
      blunderChance: 0.0,
      topK: 1,
      avatar: "📜",
      badge: "Master",
    },
    {
      id: "temur",
      name: "Sohibqiron Temur",
      elo: 2250,
      country: "UZ",
      depth: 3,
      blunderChance: 0.0,
      topK: 1,
      avatar: "👑",
      badge: "Grandmaster",
    },
  ];

  function evaluateState(state, perspectiveColor) {
    if (state.status === "checkmate" || state.status === "stalemate") {
      return state.winner === perspectiveColor ? 100000 : -100000;
    }
    if (state.status === "citadel_draw" || state.status === "draw_50") {
      return 0;
    }

    let score = 0;
    for (const key in state.board) {
      const p = state.board[key];
      const { r, c } = E.parseKey(key);
      let val = E.PIECE_VALUES[p.type] || 100;

      // Center control bonus (files c..i, ranks 4..7)
      const centerDist = Math.abs(c - 5) + Math.abs(r - 4.5);
      if (p.type !== "K") {
        val += Math.max(0, Math.round((7 - centerDist) * 4));
      }

      // Pawn advancement bonus
      if (p.type === "P") {
        const progress = p.color === "w" ? r - 2 : 7 - r;
        val += Math.max(0, progress * 12);
      }

      // King safety / avoid central exposure unless late
      if (p.type === "K") {
        val -= Math.max(0, Math.round((5 - centerDist) * 5));
      }

      if (p.color === perspectiveColor) score += val;
      else score -= val;
    }

    return score;
  }

  function orderMoves(state, moves) {
    return moves
      .map((m) => {
        let score = 0;
        const target = state.board[E.sqKey(m.toR, m.toC)];
        const mover = state.board[E.sqKey(m.fromR, m.fromC)];
        if (target) {
          score += (E.PIECE_VALUES[target.type] || 100) * 10 - (E.PIECE_VALUES[mover.type] || 100);
        }
        // Center advancement preference
        score += 10 - Math.abs(m.toC - 5);
        return { m, score };
      })
      .sort((a, b) => b.score - a.score)
      .map((x) => x.m);
  }

  function alphabeta(state, depth, alpha, beta, maximizing, rootColor, nodeLimit) {
    nodeLimit.count++;
    if (
      depth === 0 ||
      state.status !== "playing" ||
      nodeLimit.count > nodeLimit.max ||
      (nodeLimit.count % 32 === 0 && Date.now() > nodeLimit.deadline)
    ) {
      return evaluateState(state, rootColor);
    }

    const moves = orderMoves(state, E.getAllLegalMoves(state, state.turn));
    if (moves.length === 0) {
      return evaluateState(state, rootColor);
    }

    // Beam limit on wide 11x10 branching factor for snappy response
    const maxBranches = depth >= 3 ? 16 : 24;
    const candidates = moves.slice(0, maxBranches);

    if (maximizing) {
      let best = -Infinity;
      for (const m of candidates) {
        const next = E.makeMove(state, m);
        const val = alphabeta(next, depth - 1, alpha, beta, false, rootColor, nodeLimit);
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha || Date.now() > nodeLimit.deadline) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const m of candidates) {
        const next = E.makeMove(state, m);
        const val = alphabeta(next, depth - 1, alpha, beta, true, rootColor, nodeLimit);
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (beta <= alpha || Date.now() > nodeLimit.deadline) break;
      }
      return best;
    }
  }

  function chooseBestMove(state, botOrElo) {
    const bot =
      typeof botOrElo === "object"
        ? botOrElo
        : BOTS.reduce((prev, curr) =>
            Math.abs(curr.elo - botOrElo) < Math.abs(prev.elo - botOrElo) ? curr : prev
          );

    const legal = E.getAllLegalMoves(state, state.turn);
    if (legal.length === 0) return null;

    if (bot.blunderChance && Math.random() < bot.blunderChance) {
      return legal[Math.floor(Math.random() * legal.length)];
    }

    const rootColor = state.turn;
    const ordered = orderMoves(state, legal);
    const depth = bot.depth || 2;
    const maxThinkMs = depth >= 3 ? 260 : 160;
    const nodeLimit = {
      count: 0,
      max: depth >= 3 ? 1500 : 900,
      deadline: Date.now() + maxThinkMs,
    };
    const scored = [];

    const branchCap = Math.min(ordered.length, depth >= 3 ? 20 : 28);
    for (let i = 0; i < branchCap; i++) {
      const m = ordered[i];
      const next = E.makeMove(state, m);
      // Immediate mate check!
      if (next.status === "checkmate" || next.status === "stalemate") {
        if (next.winner === rootColor) return m;
      }
      const val = alphabeta(next, depth - 1, -Infinity, Infinity, false, rootColor, nodeLimit);
      scored.push({ m, val });
      if (Date.now() > nodeLimit.deadline && scored.length >= 4) break;
    }

    scored.sort((a, b) => b.val - a.val);
    if (bot.elo <= 1100 && scored.length > 3) {
      const pool = scored.slice(0, 3);
      return pool[Math.floor(Math.random() * pool.length)].m;
    }
    return scored[0].m;
  }

  global.TamerlaneAI = {
    BOTS,
    chooseBestMove,
  };
})(window);

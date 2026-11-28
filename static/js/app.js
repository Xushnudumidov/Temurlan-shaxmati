/**
 * Main Application Controller — Amir Temur Shaxmati
 */
(function () {
  const E = window.TamerlaneEngine;
  const AI = window.TamerlaneAI;
  const P = window.TamerlanePieces;
  const I18n = window.TamerlaneI18n;
  const Academy = window.TamerlaneAcademy;

  const state = {
    token: localStorage.getItem("at_token") || null,
    user: null,
    lang: localStorage.getItem("at_lang") || "uz",
    trainerId: localStorage.getItem("at_trainer") || null,
    countries: [],
    quests: null,
    friends: [],
    ws: null,
    selectedTimeControl: 300,
    searching: false,
    searchSeconds: 0,
    searchInterval: null,
    pendingChallenge: null,

    // Active game state
    game: E.createInitialState(),
    mode: "bot", // 'bot', 'online', 'friend', 'arena'
    roomId: null,
    myColor: "w",
    flipped: false,
    selectedSq: null,
    legalMoves: [],
    hintMove: null,
    movesHistory: [],
    opponent: {
      nickname: "Sipohiy Alisher",
      player_id: "BOT-1050",
      country_code: "KZ",
      elo: 1050,
      avatar: "🛡️",
    },
    activeBot: AI.BOTS[1],
    clocks: { w: 300, b: 300 },
    turnStartedAt: Date.now(),
    botTurnTimer: null,
    clockTimer: null,
    gameRecorded: false,

    // Academy state
    activeLessonIndex: 0,
    lessonState: null,
    lessonSelected: null,
    lessonLegal: [],
  };

  // ---------------- HELPERS ----------------

  function t() {
    return I18n.getLangPack(state.lang);
  }

  function getCountry(code) {
    return (
      state.countries.find((c) => c.code === code) || {
        code: code || "UZ",
        name: code || "Uzbekistan",
        flag: "🇺🇿",
      }
    );
  }

  function toast(msg) {
    const box = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function playMoveSound(isCapture = false) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isCapture ? "triangle" : "sine";
      osc.frequency.setValueAtTime(isCapture ? 240 : 420, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(isCapture ? 110 : 180, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.09);
    } catch (_) {}
  }

  async function api(path, opts = {}) {
    const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
    const res = await fetch(path, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "request_failed");
      err.data = data;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function applyTranslations() {
    const pack = t();
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (pack[key]) el.textContent = pack[key];
    });
    document.getElementById("brand-title").textContent = pack.appTitle;
    document.getElementById("brand-sub").textContent = pack.subtitle;
    document.getElementById("tg-title").textContent = pack.selectTrainerTitle;
    document.getElementById("tg-desc").textContent = pack.selectTrainerDesc;
    document.getElementById("confirm-trainer-btn").textContent = pack.confirmTrainerBtn;
    document.getElementById("ag-title").textContent = pack.authTitle;
    document.getElementById("ag-desc").textContent = pack.authDesc;
    document.getElementById("tab-register").textContent = pack.tabRegister;
    document.getElementById("tab-login").textContent = pack.tabLogin;
    document.getElementById("lbl-gmail").textContent = pack.gmailLabel;
    document.getElementById("lbl-nickname").textContent = pack.nicknameLabel;
    document.getElementById("lbl-password").textContent = pack.passwordLabel;
    document.getElementById("lbl-country").textContent = pack.countryLabel;
    document.getElementById("friend-query-input").placeholder = pack.addFriendPlaceholder;
    document.getElementById("join-room-input").placeholder = pack.joinRoomPlaceholder;
    document.getElementById("chat-input").placeholder = pack.chatPlaceholder;
    updateAuthSubmitLabel();

    const trainer = I18n.getTrainer(state.trainerId);
    document.getElementById("tip-trainer-avatar").textContent = trainer.avatar;
    document.getElementById("tip-trainer-name").textContent = trainer.name;
    document.getElementById("tip-text").textContent = trainer.greeting;
  }

  // ---------------- MANDATORY TRAINER GATE ----------------

  function showTrainerGate(mandatory = true) {
    const gate = document.getElementById("trainer-gate");
    const grid = document.getElementById("trainer-cards");
    const preview = document.getElementById("trainer-preview");
    const confirmBtn = document.getElementById("confirm-trainer-btn");
    let chosen = state.trainerId ? I18n.getTrainer(state.trainerId) : null;

    const renderGrid = () => {
      grid.innerHTML = "";
      I18n.TRAINERS.forEach((tr) => {
        const card = document.createElement("div");
        card.className = `trainer-card ${chosen && chosen.id === tr.id ? "selected" : ""}`;
        card.innerHTML = `
          <div class="trainer-top">
            <span class="trainer-avatar">${tr.avatar}</span>
            <span class="trainer-lang-pill">${tr.flag} ${tr.langName}</span>
          </div>
          <div class="trainer-name">${tr.name}</div>
          <div class="trainer-role">${tr.title}</div>
          <div class="trainer-role">${tr.style}</div>
        `;
        card.onclick = () => {
          chosen = tr;
          state.lang = tr.lang;
          state.trainerId = tr.id;
          applyTranslations();
          preview.classList.remove("hidden");
          preview.innerHTML = `<strong>${tr.avatar} ${tr.name} (${tr.langName}):</strong> "${tr.greeting}"`;
          confirmBtn.disabled = false;
          renderGrid();
        };
        grid.appendChild(card);
      });
    };

    if (chosen) {
      preview.classList.remove("hidden");
      preview.innerHTML = `<strong>${chosen.avatar} ${chosen.name} (${chosen.langName}):</strong> "${chosen.greeting}"`;
      confirmBtn.disabled = false;
    } else {
      preview.classList.add("hidden");
      confirmBtn.disabled = true;
    }

    renderGrid();
    gate.classList.remove("hidden");

    confirmBtn.onclick = async () => {
      if (!chosen) return;
      localStorage.setItem("at_trainer", chosen.id);
      localStorage.setItem("at_lang", chosen.lang);
      state.trainerId = chosen.id;
      state.lang = chosen.lang;
      if (state.token && state.user) {
        try {
          const res = await api("/api/trainer", {
            method: "POST",
            body: JSON.stringify({ trainer_id: chosen.id, language: chosen.lang }),
          });
          state.user = res.user;
        } catch (_) {}
      }
      gate.classList.add("hidden");
      applyTranslations();
      if (!state.user) {
        showAuthGate();
      } else {
        renderAllUI();
      }
    };

    if (!mandatory) {
      // Even when switching later, choosing one updates and closes cleanly
    }
  }

  // ---------------- MANDATORY AUTH GATE ----------------

  let authMode = "register";

  function updateAuthSubmitLabel() {
    const pack = t();
    document.getElementById("auth-submit-btn").textContent =
      authMode === "register" ? pack.registerBtn : pack.loginBtn;
  }

  function showAuthGate() {
    document.getElementById("auth-gate").classList.remove("hidden");
    document.getElementById("app-shell").classList.add("hidden");
  }

  function initAuthGate() {
    const tabReg = document.getElementById("tab-register");
    const tabLogin = document.getElementById("tab-login");
    const groupNick = document.getElementById("group-nickname");
    const groupCountry = document.getElementById("group-country");
    const nickInput = document.getElementById("auth-nickname");
    const errBox = document.getElementById("auth-error");

    const setMode = (mode) => {
      authMode = mode;
      tabReg.classList.toggle("active", mode === "register");
      tabLogin.classList.toggle("active", mode === "login");
      groupCountry.classList.toggle("hidden", mode === "login");
      // Keep nickname visible or required on register; optional on login
      nickInput.required = mode === "register";
      groupNick.querySelector("label").textContent =
        mode === "register" ? t().nicknameLabel : `${t().nicknameLabel} (ixtiyoriy)`;
      errBox.classList.add("hidden");
      updateAuthSubmitLabel();
    };

    tabReg.onclick = () => setMode("register");
    tabLogin.onclick = () => setMode("login");

    document.getElementById("auth-change-trainer").onclick = () => {
      document.getElementById("auth-gate").classList.add("hidden");
      showTrainerGate(true);
    };

    document.getElementById("auth-form").onsubmit = async (e) => {
      e.preventDefault();
      errBox.classList.add("hidden");
      const gmail = document.getElementById("auth-gmail").value.trim();
      const password = document.getElementById("auth-password").value;
      const nickname = document.getElementById("auth-nickname").value.trim();
      const country_code = document.getElementById("auth-country").value;

      try {
        const endpoint = authMode === "register" ? "/api/register" : "/api/login";
        const res = await api(endpoint, {
          method: "POST",
          body: JSON.stringify({
            gmail,
            password,
            nickname,
            country_code,
            trainer_id: state.trainerId,
            language: state.lang,
          }),
        });
        state.token = res.token;
        state.user = res.user;
        state.quests = res.quests;
        localStorage.setItem("at_token", res.token);
        document.getElementById("auth-gate").classList.add("hidden");
        enterApp();
      } catch (err) {
        const errMap = {
          invalid_gmail: "Faqat haqiqiy @gmail.com manzil kiriting!",
          weak_password: "Parol kamida 6 belgidan iborat bo'lishi kerak!",
          invalid_nickname: "Nikneym 2–24 belgi bo'lishi kerak!",
          gmail_exists: "Bu Gmail allaqachon ro'yxatdan o'tgan. Kirish (Login) bo'limidan foydalaning.",
          invalid_credentials: "Gmail yoki parol noto'g'ri!",
        };
        errBox.textContent = errMap[err.message] || err.message;
        errBox.classList.remove("hidden");
      }
    };
  }

  // ---------------- APP ENTRY & WEBSOCKET ----------------

  async function enterApp() {
    if (!state.user.trainer_id && !state.trainerId) {
      showTrainerGate(true);
      return;
    }
    if (state.user.trainer_id) {
      state.trainerId = state.user.trainer_id;
      state.lang = state.user.language || state.lang;
      localStorage.setItem("at_trainer", state.trainerId);
      localStorage.setItem("at_lang", state.lang);
    }
    document.getElementById("app-shell").classList.remove("hidden");
    applyTranslations();
    connectWebSocket();
    await Promise.all([refreshFriends(), refreshLeaderboard(), refreshQuests()]);
    renderAllUI();
    startLocalBotGame(AI.BOTS[1], false);
  }

  function connectWebSocket() {
    if (state.ws && state.ws.readyState <= 1) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(state.token)}`);
    state.ws = ws;

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === "match_found") {
        stopSearchingUI();
        startOnlineMatch(msg);
      } else if (msg.type === "opponent_move") {
        if (msg.room_id !== state.roomId) return;
        if (typeof msg.white_time === "number") state.clocks.w = msg.white_time;
        if (typeof msg.black_time === "number") state.clocks.b = msg.black_time;
        executeMove(msg.move, true);
      } else if (msg.type === "chat_message") {
        appendChat(msg.from, msg.text);
      } else if (msg.type === "game_ended") {
        handleRemoteGameEnded(msg);
      } else if (msg.type === "invite_room_created") {
        const box = document.getElementById("invite-code-display");
        box.textContent = msg.code;
        box.classList.remove("hidden");
        toast(`Taklif kodi yaratildi: ${msg.code}`);
      } else if (msg.type === "incoming_challenge") {
        state.pendingChallenge = msg;
        const c = getCountry(msg.from.country_code);
        document.getElementById("ch-desc").textContent =
          `${c.flag} ${msg.from.nickname} (${msg.from.elo} Elo) sizni ${Math.floor(msg.time_control / 60)}+0 o'yinga chaqirdi!`;
        document.getElementById("challenge-modal").classList.remove("hidden");
      } else if (msg.type === "draw_offered") {
        if (confirm("Raqib durang taklif qildi. Qabul qilasizmi?")) {
          ws.send(JSON.stringify({ type: "game_over", room_id: state.roomId, result: "draw", reason: "mutual_draw" }));
        }
      } else if (msg.type === "friend_added") {
        toast(`👥 ${msg.friend.nickname} sizni do'stlarga qo'shdi!`);
        refreshFriends();
      } else if (msg.type === "error_toast") {
        toast(`⚠️ ${msg.message}`);
      }
    };

    ws.onclose = () => {
      if (state.token && state.user) {
        setTimeout(connectWebSocket, 3000);
      }
    };
  }

  // ---------------- BOARD RENDERING ----------------

  function renderBoard(containerId, boardState, selectedSq, legalMoves, options = {}) {
    const container = document.getElementById(containerId);
    const flipped = !!options.flipped;
    const hintMove = options.hintMove || null;
    const onSquareClick = options.onSquareClick;
    const canDrag = options.canDrag;
    const onDropMove = options.onDropMove;

    const grid = document.createElement("div");
    grid.className = "tamerlane-grid";

    const legalSet = new Map();
    for (const m of legalMoves || []) {
      legalSet.set(E.sqKey(m.toR, m.toC), m);
    }

    const inCheckColor = E.isInCheck(boardState.board, boardState.turn) ? boardState.turn : null;

    // 10 visual rows, 13 visual columns (c = -1 .. 11)
    for (let vr = 0; vr < 10; vr++) {
      const r = flipped ? vr : 9 - vr;
      for (let vc = 0; vc < 13; vc++) {
        const c = flipped ? 11 - vc : vc - 1;
        const sq = document.createElement("div");

        if (!E.isValidSquare(r, c)) {
          sq.className = "sq sq-void";
          grid.appendChild(sq);
          continue;
        }

        const isCit = E.isCitadel(r, c);
        const isLight = (r + c) % 2 === 1;
        sq.className = `sq ${isCit ? "sq-citadel" : isLight ? "sq-light" : "sq-dark"}`;
        sq.dataset.r = String(r);
        sq.dataset.c = String(c);

        if (selectedSq && selectedSq.r === r && selectedSq.c === c) {
          sq.classList.add("selected");
        }
        if (
          boardState.lastMove &&
          ((boardState.lastMove.fromR === r && boardState.lastMove.fromC === c) ||
            (boardState.lastMove.toR === r && boardState.lastMove.toC === c))
        ) {
          sq.classList.add("last-move");
        }
        if (
          hintMove &&
          ((hintMove.fromR === r && hintMove.fromC === c) ||
            (hintMove.toR === r && hintMove.toC === c))
        ) {
          sq.classList.add("hint-highlight");
        }

        const key = E.sqKey(r, c);
        const piece = boardState.board[key];
        if (piece && piece.type === "K" && piece.color === inCheckColor) {
          sq.classList.add("in-check");
        }

        // Subtle coordinate labels on edges
        if (isCit || r === (flipped ? 9 : 0) || c === (flipped ? 10 : 0)) {
          const lbl = document.createElement("span");
          lbl.className = "sq-coord";
          lbl.textContent = isCit ? "Hisn" : E.coordLabel(r, c);
          sq.appendChild(lbl);
        }

        if (piece) {
          sq.insertAdjacentHTML("beforeend", P.renderPieceSVG(piece.type, piece.color));
          if (canDrag && canDrag(r, c, piece)) {
            sq.classList.add("draggable-piece");
          }
        }

        if (legalSet.has(key)) {
          const marker = document.createElement("div");
          marker.className = piece ? "legal-ring" : "legal-dot";
          sq.appendChild(marker);
        }

        sq.onpointerdown = (ev) => {
          if (ev.button !== undefined && ev.button !== 0) return;
          if (!piece || !canDrag || !canDrag(r, c, piece) || !onDropMove) {
            // Normal click-only square (empty or opponent piece)
            if (onSquareClick) onSquareClick(r, c);
            return;
          }

          ev.preventDefault();
          const startX = ev.clientX;
          const startY = ev.clientY;
          const moves = E.getLegalMovesForSquare(boardState, r, c);
          const legalTargets = new Map(moves.map((m) => [E.sqKey(m.toR, m.toC), m]));
          let dragging = false;
          let ghost = null;
          let hoveredSq = null;

          const showDragLegalHints = () => {
            sq.classList.add("dragging-source");
            grid.querySelectorAll(".sq[data-r]").forEach((cell) => {
              const cr = Number(cell.dataset.r);
              const cc = Number(cell.dataset.c);
              if (legalTargets.has(E.sqKey(cr, cc)) && !cell.querySelector(".legal-dot, .legal-ring")) {
                const occ = boardState.board[E.sqKey(cr, cc)];
                const m = document.createElement("div");
                m.className = occ ? "legal-ring" : "legal-dot";
                m.dataset.dragHint = "1";
                cell.appendChild(m);
              }
            });
          };

          const cleanup = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            if (ghost) ghost.remove();
            sq.classList.remove("dragging-source");
            if (hoveredSq) hoveredSq.classList.remove("drag-over");
            grid.querySelectorAll("[data-drag-hint='1']").forEach((el) => el.remove());
          };

          const onMove = (me) => {
            const dx = me.clientX - startX;
            const dy = me.clientY - startY;
            if (!dragging && Math.hypot(dx, dy) > 6) {
              dragging = true;
              showDragLegalHints();
              ghost = document.createElement("div");
              ghost.className = "drag-ghost";
              const rect = sq.getBoundingClientRect();
              ghost.style.width = `${rect.width}px`;
              ghost.style.height = `${rect.height}px`;
              ghost.innerHTML = P.renderPieceSVG(piece.type, piece.color);
              document.body.appendChild(ghost);
            }
            if (dragging && ghost) {
              ghost.style.left = `${me.clientX}px`;
              ghost.style.top = `${me.clientY}px`;
              const under = document.elementFromPoint(me.clientX, me.clientY)?.closest(".sq[data-r]");
              if (hoveredSq && hoveredSq !== under) hoveredSq.classList.remove("drag-over");
              hoveredSq = null;
              if (under) {
                const uk = E.sqKey(Number(under.dataset.r), Number(under.dataset.c));
                if (legalTargets.has(uk)) {
                  hoveredSq = under;
                  hoveredSq.classList.add("drag-over");
                }
              }
            }
          };

          const onUp = (ue) => {
            cleanup();
            if (!dragging) {
              if (onSquareClick) onSquareClick(r, c);
              return;
            }
            const targetEl = document.elementFromPoint(ue.clientX, ue.clientY)?.closest(".sq[data-r]");
            if (targetEl) {
              const tr = Number(targetEl.dataset.r);
              const tc = Number(targetEl.dataset.c);
              const matched = legalTargets.get(E.sqKey(tr, tc));
              if (matched) {
                onDropMove(matched);
              }
            }
          };

          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onUp);
        };

        grid.appendChild(sq);
      }
    }

    container.innerHTML = "";
    container.appendChild(grid);
  }

  // ---------------- GAME ARENA LOGIC ----------------

  function renderPlayerBars() {
    const myInfo = {
      nickname: state.user.nickname,
      player_id: state.user.player_id,
      country_code: state.user.country_code,
      elo: state.user.elo,
      avatar: I18n.getTrainer(state.trainerId).avatar,
    };
    const oppInfo = state.opponent;

    const topIsBlack = !state.flipped;
    const topColor = topIsBlack ? "b" : "w";
    const bottomColor = topIsBlack ? "w" : "b";

    const topPlayer = topColor === state.myColor ? myInfo : oppInfo;
    const bottomPlayer = bottomColor === state.myColor ? myInfo : oppInfo;

    const renderBar = (elId, player, color) => {
      const c = getCountry(player.country_code);
      const isActive = state.game.status === "playing" && state.game.turn === color;
      const capturedList = (state.game.captured[color] || [])
        .map((pt) => P.renderPieceSVG(pt, color === "w" ? "b" : "w"))
        .join("");

      document.getElementById(elId).innerHTML = `
        <div class="pb-left">
          <div class="pb-avatar">${player.avatar || c.flag}</div>
          <div>
            <div class="pb-name">${c.flag} ${player.nickname} <span class="elo-pill">${player.elo}</span></div>
            <div class="pb-sub"><span>${c.name}</span> • <code>${player.player_id}</code></div>
          </div>
        </div>
        <div class="pb-captured">${capturedList}</div>
        <div class="clock ${isActive ? "active-turn" : ""}">${formatClock(state.clocks[color])}</div>
      `;
    };

    renderBar("top-player-bar", topPlayer, topColor);
    renderBar("bottom-player-bar", bottomPlayer, bottomColor);
  }

  function renderArenaBoard() {
    renderBoard("board-wrapper", state.game, state.selectedSq, state.legalMoves, {
      flipped: state.flipped,
      hintMove: state.hintMove,
      onSquareClick: handleArenaSquareClick,
      canDrag: (_r, _c, piece) =>
        state.game.status === "playing" &&
        state.game.turn === state.myColor &&
        piece.color === state.myColor,
      onDropMove: (move) => executeMove(move, false),
    });
    renderPlayerBars();
    updateTurnBadge();
  }

  function updateTurnBadge() {
    const pack = t();
    const badge = document.getElementById("turn-badge");
    const check = E.isInCheck(state.game.board, state.game.turn) ? ` — ${pack.inCheck}` : "";
    badge.textContent = (state.game.turn === "w" ? pack.whiteTurn : pack.blackTurn) + check;
  }

  function handleArenaSquareClick(r, c) {
    if (state.game.status !== "playing") return;
    if (state.game.turn !== state.myColor) return;

    const clickedMove = state.legalMoves.find((m) => m.toR === r && m.toC === c);
    if (clickedMove) {
      executeMove(clickedMove, false);
      return;
    }

    const piece = state.game.board[E.sqKey(r, c)];
    if (piece && piece.color === state.myColor) {
      state.selectedSq = { r, c };
      state.legalMoves = E.getLegalMovesForSquare(state.game, r, c);
      state.hintMove = null;
      const pInfo = t().pieces[piece.type];
      const infoBox = document.getElementById("selected-piece-info");
      if (pInfo) {
        infoBox.classList.remove("hidden");
        infoBox.innerHTML = `<strong>${pInfo[0]}</strong>: ${pInfo[1]}`;
      }
    } else {
      state.selectedSq = null;
      state.legalMoves = [];
    }
    renderArenaBoard();
  }

  function deductElapsedClock() {
    if (state.game.status !== "playing") return;
    const now = Date.now();
    const elapsed = (now - state.turnStartedAt) / 1000;
    state.turnStartedAt = now;
    const turn = state.game.turn;
    state.clocks[turn] = Math.max(0, state.clocks[turn] - elapsed);
  }

  function executeMove(move, isRemote) {
    deductElapsedClock();
    const next = E.makeMove(state.game, move);
    if (!next) return;
    state.game = next;
    state.turnStartedAt = Date.now();
    state.selectedSq = null;
    state.legalMoves = [];
    state.hintMove = null;
    if (next.lastMove) {
      state.movesHistory.push(next.lastMove.notation);
      playMoveSound(!!next.lastMove.captured);
    }
    renderMoveList();
    renderArenaBoard();

    if (!isRemote && (state.mode === "online" || state.mode === "friend") && state.ws) {
      state.ws.send(
        JSON.stringify({
          type: "make_move",
          room_id: state.roomId,
          move,
          white_time: Math.round(state.clocks.w),
          black_time: Math.round(state.clocks.b),
        })
      );
    }

    if (state.game.status !== "playing") {
      finishGame(state.game.winner, state.game.status);
      return;
    }

    if ((state.mode === "bot" || state.mode === "arena") && state.game.turn !== state.myColor) {
      if (state.botTurnTimer) clearTimeout(state.botTurnTimer);
      const delayMs = 650 + Math.floor(Math.random() * 450);
      state.botTurnTimer = setTimeout(runBotTurn, delayMs);
    }
  }

  function runBotTurn() {
    if (state.game.status !== "playing" || state.game.turn === state.myColor) return;
    const eloOrBot = state.mode === "arena" ? state.opponent.elo : state.activeBot;
    const move = AI.chooseBestMove(state.game, eloOrBot);
    if (move) executeMove(move, true);
  }

  function renderMoveList() {
    const el = document.getElementById("move-list");
    el.innerHTML = "";
    for (let i = 0; i < state.movesHistory.length; i += 2) {
      const idx = document.createElement("div");
      idx.textContent = `${i / 2 + 1}.`;
      idx.style.color = "var(--text-muted)";
      const w = document.createElement("div");
      w.textContent = state.movesHistory[i] || "";
      const b = document.createElement("div");
      b.textContent = state.movesHistory[i + 1] || "";
      el.append(idx, w, b);
    }
    el.scrollTop = el.scrollHeight;
  }

  function startClockInterval() {
    if (state.clockTimer) clearInterval(state.clockTimer);
    state.turnStartedAt = Date.now();
    state.clockTimer = setInterval(() => {
      if (state.game.status !== "playing") return;
      deductElapsedClock();
      renderPlayerBars();
      const turn = state.game.turn;
      if (state.clocks[turn] <= 0) {
        const winner = turn === "w" ? "b" : "w";
        finishGame(winner, "timeout");
      }
    }, 250);
  }

  async function finishGame(winner, reason) {
    if (state.gameRecorded) return;
    state.gameRecorded = true;
    state.game.status = reason || "finished";
    state.game.winner = winner;
    if (state.clockTimer) clearInterval(state.clockTimer);

    if ((state.mode === "online" || state.mode === "friend") && state.ws && state.roomId) {
      state.ws.send(
        JSON.stringify({
          type: "game_over",
          room_id: state.roomId,
          result: winner,
          reason,
        })
      );
      return;
    }

    try {
      const captures = (state.game.captured[state.myColor] || []).length;
      const res = await api("/api/games/record", {
        method: "POST",
        body: JSON.stringify({
          mode: state.mode,
          player_color: state.myColor,
          result: winner,
          reason,
          opponent_elo: state.opponent.elo,
          captures,
          moves_count: state.movesHistory.length,
        }),
      });
      state.user = res.user;
      state.quests = res.quests;
      renderAllUI();
      showGameOverModal(winner, reason, res.elo_before, res.elo_after, res.elo_delta);
    } catch (_) {
      showGameOverModal(winner, reason, state.user.elo, state.user.elo, 0);
    }
  }

  function handleRemoteGameEnded(msg) {
    state.gameRecorded = true;
    state.game.status = msg.reason || "finished";
    state.game.winner = msg.result;
    if (state.clockTimer) clearInterval(state.clockTimer);
    if (msg.user) state.user = msg.user;
    if (msg.quests) state.quests = msg.quests;
    renderAllUI();
    showGameOverModal(msg.result, msg.reason, msg.elo_before, msg.elo_after, msg.elo_delta);
  }

  function showGameOverModal(winner, reason, eloBefore, eloAfter, eloDelta) {
    const modal = document.getElementById("gameover-modal");
    const icon = document.getElementById("go-icon");
    const title = document.getElementById("go-title");
    const reasonEl = document.getElementById("go-reason");
    const eloBox = document.getElementById("go-elo-box");

    if (winner === "draw") {
      icon.textContent = "🤝";
      title.textContent = "Durang! (Draw)";
    } else if (winner === state.myColor) {
      icon.textContent = "🏆";
      title.textContent = "G'alaba! (Victory)";
    } else {
      icon.textContent = "⚔️";
      title.textContent = "Mag'lubiyat (Defeat)";
    }

    reasonEl.textContent = `Sabab: ${reason}`;
    if (eloDelta !== 0 || state.mode === "online" || state.mode === "arena") {
      const sign = eloDelta >= 0 ? "+" : "";
      eloBox.classList.remove("hidden");
      eloBox.innerHTML = `Elo: ${eloBefore} → <span style="color:${
        eloDelta >= 0 ? "#81b64c" : "#e05246"
      }">${eloAfter} (${sign}${eloDelta})</span>`;
    } else {
      eloBox.classList.add("hidden");
    }
    modal.classList.remove("hidden");
  }

  // ---------------- GAME STARTERS ----------------

  function resetArena(mode, myColor, timeControl, opponentInfo) {
    if (state.botTurnTimer) clearTimeout(state.botTurnTimer);
    state.mode = mode;
    state.myColor = myColor;
    state.flipped = myColor === "b";
    state.game = E.createInitialState();
    state.selectedSq = null;
    state.legalMoves = [];
    state.hintMove = null;
    state.movesHistory = [];
    state.opponent = opponentInfo;
    state.clocks = { w: timeControl, b: timeControl };
    state.turnStartedAt = Date.now();
    state.gameRecorded = false;
    document.getElementById("chat-log").innerHTML = "";
    document.getElementById("selected-piece-info").classList.add("hidden");
    renderMoveList();
    renderArenaBoard();
    startClockInterval();
    switchView("online");
  }

  function startLocalBotGame(bot, navigate = true) {
    if (state.botTurnTimer) clearTimeout(state.botTurnTimer);
    state.activeBot = bot;
    state.roomId = null;
    const myColor = "w";
    const info = {
      nickname: bot.name,
      player_id: `BOT-${bot.elo}`,
      country_code: bot.country,
      elo: bot.elo,
      avatar: bot.avatar,
    };
    if (navigate) {
      resetArena("bot", myColor, 600, info);
    } else {
      state.mode = "bot";
      state.myColor = "w";
      state.opponent = info;
      state.clocks = { w: 600, b: 600 };
      state.turnStartedAt = Date.now();
      renderArenaBoard();
      startClockInterval();
    }
  }

  function startOnlineMatch(msg) {
    state.roomId = msg.room_id;
    const opp = msg.your_color === "w" ? msg.black : msg.white;
    resetArena(msg.mode || "online", msg.your_color, msg.time_control, opp);
    toast(`⚔️ Raqib topildi: ${opp.nickname} (${opp.elo} Elo)`);
  }

  async function startArenaFallbackMatch() {
    stopSearchingUI();
    if (state.ws && state.ws.readyState === 1) {
      state.ws.send(JSON.stringify({ type: "leave_queue" }));
    }
    const res = await api("/api/arena/opponent");
    const myColor = Math.random() < 0.5 ? "w" : "b";
    resetArena("arena", myColor, state.selectedTimeControl, res.opponent);
    toast(`🌐 Teng Elo-li Arena raqibi: ${res.opponent.nickname} (${res.opponent.elo} Elo)`);
    if (myColor === "b") {
      setTimeout(runBotTurn, 450);
    }
  }

  function stopSearchingUI() {
    state.searching = false;
    clearInterval(state.searchInterval);
    document.getElementById("searching-box").classList.add("hidden");
    document.getElementById("btn-arena-fallback").classList.add("hidden");
    document.getElementById("btn-find-match").classList.remove("hidden");
  }

  // ---------------- VIEWS RENDERING ----------------

  function renderSidebar() {
    if (!state.user) return;
    const c = getCountry(state.user.country_code);
    document.getElementById("sidebar-profile").innerHTML = `
      <div class="sp-row">
        <strong>${c.flag} ${state.user.nickname}</strong>
        <span class="sp-elo">${state.user.elo} Elo</span>
      </div>
      <div class="sp-meta">
        <span>ID: <code>${state.user.player_id}</code></span>
        <span>XP: ${state.user.xp}</span>
      </div>
    `;
    const tr = I18n.getTrainer(state.trainerId);
    document.getElementById("sidebar-trainer").innerHTML = `
      <div><strong>${tr.avatar} ${tr.name}</strong></div>
      <div class="muted-small">${tr.flag} ${tr.langName} • ${tr.title}</div>
    `;
    document.getElementById("my-player-id-big").textContent = state.user.player_id;
  }

  function renderBots() {
    const grid = document.getElementById("bots-grid");
    grid.innerHTML = "";
    const pack = t();
    AI.BOTS.forEach((bot) => {
      const c = getCountry(bot.country);
      const card = document.createElement("div");
      card.className = "bot-card";
      card.innerHTML = `
        <div class="bot-header">
          <div class="bot-avatar">${bot.avatar}</div>
          <div>
            <strong>${c.flag} ${bot.name}</strong>
            <div><span class="elo-pill">${bot.elo} Elo</span> <span class="muted-small">${bot.badge}</span></div>
          </div>
        </div>
        <button class="btn-gold">${pack.playBotBtn}</button>
      `;
      card.querySelector("button").onclick = () => startLocalBotGame(bot, true);
      grid.appendChild(card);
    });
  }

  async function refreshFriends() {
    try {
      const res = await api("/api/friends");
      state.friends = res.friends;
      renderFriends();
    } catch (_) {}
  }

  function renderFriends() {
    const list = document.getElementById("friends-list");
    const pack = t();
    if (!state.friends.length) {
      list.innerHTML = `<div class="panel-box muted-small">Hozircha do'stlar yo'q. Do'stingizning ID raqami (AT-...) orqali qo'shing!</div>`;
      return;
    }
    list.innerHTML = "";
    state.friends.forEach((f) => {
      const c = getCountry(f.country_code);
      const row = document.createElement("div");
      row.className = "friend-row";
      row.innerHTML = `
        <div>
          <strong><span class="status-dot ${f.online ? "online" : "offline"}"></span> ${c.flag} ${f.nickname}</strong>
          <div class="muted-small">ID: <code>${f.player_id}</code> • ${f.elo} Elo • ${
        f.online ? pack.onlineBadge : pack.offlineBadge
      }</div>
        </div>
        <button class="btn-secondary btn-sm" ${f.online ? "" : "disabled"}>${pack.challengeBtn}</button>
      `;
      row.querySelector("button").onclick = () => {
        if (state.ws && state.ws.readyState === 1) {
          state.ws.send(
            JSON.stringify({
              type: "challenge_friend",
              friend_id: f.id,
              time_control: state.selectedTimeControl,
            })
          );
          toast(`⚔️ ${f.nickname} ga chaqiruv yuborildi!`);
        }
      };
      list.appendChild(row);
    });
  }

  async function refreshQuests() {
    try {
      state.quests = await api("/api/quests");
      renderQuests();
    } catch (_) {}
  }

  function renderQuests() {
    if (!state.quests) return;
    const pack = t();
    const q = state.quests;
    document.getElementById("quest-pill").textContent = `${q.claimed_today}/${q.daily_limit}`;

    const hrs = Math.floor(q.seconds_until_reset / 3600);
    const mins = Math.floor((q.seconds_until_reset % 3600) / 60);
    const limitReached = q.claimed_today >= q.daily_limit;

    document.getElementById("quests-limit-bar").innerHTML = `
      <div>
        <strong>${
          limitReached ? pack.limitReachedBanner : `Kunlik limit: ${q.claimed_today} / ${q.daily_limit}`
        }</strong>
      </div>
      <div class="muted-small">${pack.resetIn}: ${hrs}h ${mins}m</div>
    `;

    const grid = document.getElementById("quests-grid");
    grid.innerHTML = "";
    q.quests.forEach((item) => {
      const info = pack.questNames[item.key] || { title: item.key, desc: "" };
      const pct = Math.min(100, Math.round((item.progress / item.target) * 100));
      const canClaim = !item.claimed && item.progress >= item.target && !limitReached;

      const card = document.createElement("div");
      card.className = "quest-card";
      card.innerHTML = `
        <div class="sp-row">
          <strong>${info.title}</strong>
          <span class="elo-pill">+${item.reward_xp} XP</span>
        </div>
        <p class="muted-small" style="margin-top:4px">${info.desc}</p>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="sp-row">
          <span class="muted-small">${item.progress} / ${item.target}</span>
          ${
            item.claimed
              ? `<span class="muted-small">✅ ${pack.claimedBadge}</span>`
              : `<button class="btn-gold btn-xs" ${canClaim ? "" : "disabled"}>${
                  limitReached ? "🔒 Limit 3/3" : pack.claimBtn
                }</button>`
          }
        </div>
      `;
      const btn = card.querySelector("button");
      if (btn) {
        btn.onclick = async () => {
          try {
            const res = await api("/api/quests/claim", {
              method: "POST",
              body: JSON.stringify({ quest_key: item.key }),
            });
            state.user = res.user;
            state.quests = res.quests;
            toast(`🎉 +${res.reward_xp} XP olindi!`);
            renderAllUI();
          } catch (err) {
            toast(`⚠️ ${err.message}`);
          }
        };
      }
      grid.appendChild(card);
    });
  }

  async function refreshLeaderboard() {
    try {
      const res = await api("/api/leaderboard");
      const tbody = document.getElementById("leaderboard-body");
      tbody.innerHTML = "";
      res.players.forEach((p, idx) => {
        const c = getCountry(p.country_code);
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>${idx + 1}</td>
          <td>${c.flag} <strong>${p.nickname}</strong> <span class="muted-small">${c.name}</span></td>
          <td><code>${p.player_id}</code></td>
          <td>${p.wins} / ${p.draws} / ${p.losses}</td>
          <td><span class="elo-pill">${p.elo}</span></td>
        `;
        tbody.appendChild(tr);
      });
    } catch (_) {}
  }

  // ---------------- ACADEMY (SELF-TEACHING) ----------------

  function loadLesson(index) {
    state.activeLessonIndex = index;
    const lesson = Academy.LESSONS[index];
    state.lessonState = lesson.buildState();
    state.lessonSelected = null;
    state.lessonLegal = [];
    document.getElementById("lesson-feedback").textContent = "";
    renderAcademy();
  }

  function renderAcademy() {
    const list = document.getElementById("lessons-list");
    const completed = (state.user && state.user.completed_lessons) || [];
    list.innerHTML = "";
    Academy.LESSONS.forEach((l, idx) => {
      const isDone = completed.includes(l.id);
      const btn = document.createElement("button");
      btn.className = `lesson-item ${idx === state.activeLessonIndex ? "active" : ""}`;
      btn.innerHTML = `
        <span style="font-size:1.3rem">${l.icon}</span>
        <div>
          <div style="font-weight:700">${l.titles[state.lang] || l.titles.uz}</div>
          <div class="muted-small">${isDone ? `✅ ${t().completedBadge}` : t().startLessonBtn}</div>
        </div>
      `;
      btn.onclick = () => loadLesson(idx);
      list.appendChild(btn);
    });

    const lesson = Academy.LESSONS[state.activeLessonIndex];
    if (!state.lessonState) state.lessonState = lesson.buildState();
    document.getElementById("lesson-prompt-box").innerHTML = `
      <strong>${lesson.icon} ${lesson.titles[state.lang] || lesson.titles.uz}</strong>
      <p style="margin-top:6px">${lesson.prompts[state.lang] || lesson.prompts.uz}</p>
    `;

    const handleLessonMove = async (move) => {
      if (lesson.validateMove(move)) {
        state.lessonState = E.makeMove(state.lessonState, move);
        state.lessonSelected = null;
        state.lessonLegal = [];
        playMoveSound(true);
        document.getElementById("lesson-feedback").innerHTML =
          `<span style="color:#81b64c">✅ To'g'ri! Barakalla! (+30 XP)</span>`;
        try {
          const res = await api("/api/lessons/complete", {
            method: "POST",
            body: JSON.stringify({ lesson_id: lesson.id }),
          });
          state.user = res.user;
          state.quests = res.quests;
          renderSidebar();
          renderQuests();
        } catch (_) {}
        renderAcademy();
      } else {
        document.getElementById("lesson-feedback").innerHTML =
          `<span style="color:#e05246">❌ Boshqa katakka harakat qilib ko'ring!</span>`;
      }
    };

    renderBoard("lesson-board-wrapper", state.lessonState, state.lessonSelected, state.lessonLegal, {
      flipped: false,
      canDrag: (_r, _c, piece) => piece.color === "w",
      onDropMove: handleLessonMove,
      onSquareClick: async (r, c) => {
        const move = state.lessonLegal.find((m) => m.toR === r && m.toC === c);
        if (move) {
          await handleLessonMove(move);
          return;
        }
        const piece = state.lessonState.board[E.sqKey(r, c)];
        if (piece && piece.color === "w") {
          state.lessonSelected = { r, c };
          state.lessonLegal = E.getLegalMovesForSquare(state.lessonState, r, c);
        } else {
          state.lessonSelected = null;
          state.lessonLegal = [];
        }
        renderAcademy();
      },
    });
  }

  // ---------------- NAVIGATION & EVENTS ----------------

  function switchView(viewName) {
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-view") === viewName);
    });
    document.querySelectorAll(".view").forEach((v) => {
      v.classList.toggle("active", v.id === `view-${viewName}`);
    });
    if (viewName === "friends") refreshFriends();
    if (viewName === "leaderboard") refreshLeaderboard();
    if (viewName === "quests") refreshQuests();
    if (viewName === "learn") renderAcademy();
  }

  function renderAllUI() {
    renderSidebar();
    renderBots();
    renderFriends();
    renderQuests();
    renderAcademy();
    renderArenaBoard();
  }

  function bindEvents() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.onclick = () => switchView(btn.getAttribute("data-view"));
    });

    document.querySelectorAll(".tc-btn").forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll(".tc-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.selectedTimeControl = Number(btn.getAttribute("data-tc"));
      };
    });

    document.getElementById("btn-find-match").onclick = () => {
      if (!state.ws || state.ws.readyState !== 1) return toast("WebSocket ulanmoqda...");
      state.ws.send(JSON.stringify({ type: "join_queue", time_control: state.selectedTimeControl }));
      state.searching = true;
      state.searchSeconds = 0;
      document.getElementById("btn-find-match").classList.add("hidden");
      document.getElementById("searching-box").classList.remove("hidden");
      document.getElementById("searching-timer").textContent = "0s";
      state.searchInterval = setInterval(() => {
        state.searchSeconds++;
        document.getElementById("searching-timer").textContent = `${state.searchSeconds}s`;
        if (state.searchSeconds >= 4) {
          document.getElementById("btn-arena-fallback").classList.remove("hidden");
        }
      }, 1000);
    };

    document.getElementById("btn-cancel-search").onclick = () => {
      stopSearchingUI();
      if (state.ws && state.ws.readyState === 1) {
        state.ws.send(JSON.stringify({ type: "leave_queue" }));
      }
    };

    document.getElementById("btn-arena-fallback").onclick = startArenaFallbackMatch;

    document.getElementById("btn-flip").onclick = () => {
      state.flipped = !state.flipped;
      renderArenaBoard();
    };

    document.getElementById("btn-resign").onclick = () => {
      if (state.game.status !== "playing") return;
      const winner = state.myColor === "w" ? "b" : "w";
      finishGame(winner, "resign");
    };

    document.getElementById("btn-draw").onclick = () => {
      if (state.game.status !== "playing") return;
      if ((state.mode === "online" || state.mode === "friend") && state.ws) {
        state.ws.send(JSON.stringify({ type: "offer_draw", room_id: state.roomId }));
        toast("Durang taklifi yuborildi.");
      } else {
        finishGame("draw", "mutual_draw");
      }
    };

    document.getElementById("btn-hint").onclick = () => {
      if (state.game.status !== "playing" || state.game.turn !== state.myColor) return;
      const best = AI.chooseBestMove(state.game, AI.BOTS[4]);
      if (best) {
        state.hintMove = best;
        const p = state.game.board[E.sqKey(best.fromR, best.fromC)];
        const tr = I18n.getTrainer(state.trainerId);
        document.getElementById("tip-text").textContent = `${tr.avatar} ${tr.name}: ${
          t().pieces[p.type][0]
        } (${E.coordLabel(best.fromR, best.fromC)} → ${E.coordLabel(best.toR, best.toC)})`;
        renderArenaBoard();
      }
    };

    document.getElementById("chat-form").onsubmit = (e) => {
      e.preventDefault();
      const input = document.getElementById("chat-input");
      const text = input.value.trim();
      if (!text) return;
      appendChat(state.user.nickname, text);
      input.value = "";
      if (state.ws && state.roomId) {
        state.ws.send(JSON.stringify({ type: "chat_message", room_id: state.roomId, text }));
      }
    };

    document.getElementById("btn-copy-id").onclick = () => {
      navigator.clipboard?.writeText(state.user.player_id);
      toast(`${t().copied} (${state.user.player_id})`);
    };

    document.getElementById("add-friend-form").onsubmit = async (e) => {
      e.preventDefault();
      const q = document.getElementById("friend-query-input").value.trim();
      try {
        await api("/api/friends/add", { method: "POST", body: JSON.stringify({ query: q }) });
        document.getElementById("friend-query-input").value = "";
        toast("✅ Do'st qo'shildi!");
        refreshFriends();
      } catch (err) {
        toast(`⚠️ ${err.message}`);
      }
    };

    document.getElementById("btn-create-room").onclick = () => {
      if (state.ws && state.ws.readyState === 1) {
        state.ws.send(JSON.stringify({ type: "create_invite_room", time_control: state.selectedTimeControl }));
      }
    };

    document.getElementById("join-room-form").onsubmit = (e) => {
      e.preventDefault();
      const code = document.getElementById("join-room-input").value.trim();
      if (state.ws && state.ws.readyState === 1) {
        state.ws.send(JSON.stringify({ type: "join_invite_room", code }));
      }
    };

    document.getElementById("btn-switch-trainer").onclick = () => showTrainerGate(false);

    document.getElementById("btn-logout").onclick = () => {
      localStorage.removeItem("at_token");
      state.token = null;
      state.user = null;
      if (state.ws) state.ws.close();
      showAuthGate();
    };

    document.getElementById("go-close").onclick = () => {
      document.getElementById("gameover-modal").classList.add("hidden");
    };
    document.getElementById("go-play-again").onclick = () => {
      document.getElementById("gameover-modal").classList.add("hidden");
      if (state.mode === "bot") startLocalBotGame(state.activeBot, true);
      else if (state.mode === "arena") startArenaFallbackMatch();
      else switchView("online");
    };

    document.getElementById("ch-accept").onclick = () => {
      document.getElementById("challenge-modal").classList.add("hidden");
      if (state.pendingChallenge && state.ws) {
        state.ws.send(
          JSON.stringify({
            type: "accept_challenge",
            challenger_id: state.pendingChallenge.from.id,
            time_control: state.pendingChallenge.time_control,
          })
        );
      }
    };
    document.getElementById("ch-decline").onclick = () => {
      document.getElementById("challenge-modal").classList.add("hidden");
    };
  }

  function appendChat(sender, text) {
    const log = document.getElementById("chat-log");
    const row = document.createElement("div");
    row.innerHTML = `<strong>${sender}:</strong> ${text.replace(/</g, "&lt;")}`;
    log.appendChild(row);
    log.scrollTop = log.scrollHeight;
  }

  // ---------------- BOOTSTRAP ----------------

  async function init() {
    try {
      const health = await api("/api/health");
      state.countries = health.countries || [];
      const select = document.getElementById("auth-country");
      select.innerHTML = state.countries
        .map((c) => `<option value="${c.code}">${c.flag} ${c.name}</option>`)
        .join("");
    } catch (_) {}

    initAuthGate();
    bindEvents();
    applyTranslations();

    // Check mandatory first-time trainer gate
    if (!state.trainerId) {
      showTrainerGate(true);
      return;
    }

    if (state.token) {
      try {
        const me = await api("/api/me");
        state.user = me.user;
        state.quests = me.quests;
        enterApp();
        return;
      } catch (_) {
        localStorage.removeItem("at_token");
        state.token = null;
      }
    }

    showAuthGate();
  }

  init();
})();

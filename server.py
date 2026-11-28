import asyncio
import contextlib
import hashlib
import json
import math
import os
import random
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

from aiohttp import WSMsgType, web

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "tamerlane.db"

DAILY_QUEST_LIMIT = 3

QUEST_TEMPLATES = [
    {"key": "play_any", "target": 2, "reward_xp": 60},
    {"key": "win_game", "target": 1, "reward_xp": 100},
    {"key": "play_online", "target": 1, "reward_xp": 90},
    {"key": "complete_lesson", "target": 1, "reward_xp": 75},
    {"key": "capture_pieces", "target": 8, "reward_xp": 80},
]

COUNTRIES = [
    {"code": "UZ", "name": "Uzbekistan", "flag": "🇺🇿"},
    {"code": "TR", "name": "Turkey", "flag": "🇹🇷"},
    {"code": "KZ", "name": "Kazakhstan", "flag": "🇰🇿"},
    {"code": "KG", "name": "Kyrgyzstan", "flag": "🇰🇬"},
    {"code": "AZ", "name": "Azerbaijan", "flag": "🇦🇿"},
    {"code": "RU", "name": "Russia", "flag": "🇷🇺"},
    {"code": "US", "name": "United States", "flag": "🇺🇸"},
    {"code": "GB", "name": "United Kingdom", "flag": "🇬🇧"},
    {"code": "DE", "name": "Germany", "flag": "🇩🇪"},
    {"code": "IN", "name": "India", "flag": "🇮🇳"},
    {"code": "FR", "name": "France", "flag": "🇫🇷"},
    {"code": "JP", "name": "Japan", "flag": "🇯🇵"},
    {"code": "KR", "name": "South Korea", "flag": "🇰🇷"},
    {"code": "AE", "name": "UAE", "flag": "🇦🇪"},
]

ARENA_OPPONENTS = [
    {"nickname": "Samarqand_Shoh", "country": "UZ"},
    {"nickname": "Anatolia_Vazir", "country": "TR"},
    {"nickname": "Almaty_Knight", "country": "KZ"},
    {"nickname": "London_Gambit", "country": "GB"},
    {"nickname": "Baku_Tactician", "country": "AZ"},
    {"nickname": "Delhi_Shatranj", "country": "IN"},
    {"nickname": "Berlin_Citadel", "country": "DE"},
    {"nickname": "Tokyo_Giraffe", "country": "JP"},
    {"nickname": "NewYork_Camel", "country": "US"},
    {"nickname": "Moscow_Lashkar", "country": "RU"},
]


@contextlib.contextmanager
def get_db() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_id TEXT UNIQUE NOT NULL,
                gmail TEXT UNIQUE NOT NULL,
                nickname TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                country_code TEXT NOT NULL DEFAULT 'UZ',
                elo INTEGER NOT NULL DEFAULT 1200,
                wins INTEGER NOT NULL DEFAULT 0,
                losses INTEGER NOT NULL DEFAULT 0,
                draws INTEGER NOT NULL DEFAULT 0,
                xp INTEGER NOT NULL DEFAULT 0,
                trainer_id TEXT,
                language TEXT NOT NULL DEFAULT 'uz',
                avatar TEXT NOT NULL DEFAULT '',
                completed_lessons TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS friendships (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                friend_id INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'accepted',
                created_at TEXT NOT NULL,
                UNIQUE(user_id, friend_id),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (friend_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS daily_quests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                quest_date TEXT NOT NULL,
                quest_key TEXT NOT NULL,
                progress INTEGER NOT NULL DEFAULT 0,
                target INTEGER NOT NULL,
                reward_xp INTEGER NOT NULL,
                claimed INTEGER NOT NULL DEFAULT 0,
                UNIQUE(user_id, quest_date, quest_key),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS matches (
                id TEXT PRIMARY KEY,
                white_id INTEGER,
                black_id INTEGER,
                mode TEXT NOT NULL,
                result TEXT NOT NULL,
                reason TEXT NOT NULL DEFAULT '',
                white_elo_before INTEGER,
                white_elo_after INTEGER,
                black_elo_before INTEGER,
                black_elo_after INTEGER,
                moves_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            """
        )
        try:
            conn.execute("ALTER TABLE users ADD COLUMN avatar TEXT NOT NULL DEFAULT ''")
        except sqlite3.OperationalError:
            pass


def hash_password(password: str, salt: Optional[str] = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, hex_hash = stored.split("$", 1)
    except ValueError:
        return False
    return secrets.compare_digest(hash_password(password, salt), stored)


def generate_player_id(conn: sqlite3.Connection) -> str:
    while True:
        pid = f"AT-{random.randint(100000, 999999)}"
        row = conn.execute("SELECT 1 FROM users WHERE player_id = ?", (pid,)).fetchone()
        if not row:
            return pid


def today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def calculate_elo(rating_a: int, rating_b: int, score_a: float, k: int = 32) -> int:
    expected_a = 1.0 / (1.0 + math.pow(10.0, (rating_b - rating_a) / 400.0))
    return round(rating_a + k * (score_a - expected_a))


def serialize_user(row: sqlite3.Row, include_email: bool = False) -> Dict[str, Any]:
    data = {
        "id": row["id"],
        "player_id": row["player_id"],
        "nickname": row["nickname"],
        "country_code": row["country_code"],
        "elo": row["elo"],
        "wins": row["wins"],
        "losses": row["losses"],
        "draws": row["draws"],
        "xp": row["xp"],
        "trainer_id": row["trainer_id"],
        "language": row["language"],
        "avatar": row["avatar"] if "avatar" in row.keys() else "",
        "completed_lessons": json.loads(row["completed_lessons"] or "[]"),
    }
    if include_email:
        data["gmail"] = row["gmail"]
    return data


def ensure_daily_quests(conn: sqlite3.Connection, user_id: int) -> Dict[str, Any]:
    date_key = today_str()
    existing = conn.execute(
        "SELECT * FROM daily_quests WHERE user_id = ? AND quest_date = ? ORDER BY id",
        (user_id, date_key),
    ).fetchall()
    if not existing:
        for tpl in QUEST_TEMPLATES:
            conn.execute(
                """
                INSERT OR IGNORE INTO daily_quests (user_id, quest_date, quest_key, progress, target, reward_xp, claimed)
                VALUES (?, ?, ?, 0, ?, ?, 0)
                """,
                (user_id, date_key, tpl["key"], tpl["target"], tpl["reward_xp"]),
            )
        existing = conn.execute(
            "SELECT * FROM daily_quests WHERE user_id = ? AND quest_date = ? ORDER BY id",
            (user_id, date_key),
        ).fetchall()

    claimed_count = sum(1 for q in existing if q["claimed"] == 1)
    now = datetime.now(timezone.utc)
    tomorrow = now.replace(hour=0, minute=0, second=0, microsecond=0)
    seconds_until_reset = 86400 - int((now - tomorrow).total_seconds())

    return {
        "date": date_key,
        "daily_limit": DAILY_QUEST_LIMIT,
        "claimed_today": claimed_count,
        "remaining_today": max(0, DAILY_QUEST_LIMIT - claimed_count),
        "seconds_until_reset": max(0, seconds_until_reset),
        "quests": [
            {
                "key": q["quest_key"],
                "progress": q["progress"],
                "target": q["target"],
                "reward_xp": q["reward_xp"],
                "claimed": bool(q["claimed"]),
            }
            for q in existing
        ],
    }


def advance_quest_progress(conn: sqlite3.Connection, user_id: int, quest_key: str, amount: int = 1) -> None:
    date_key = today_str()
    ensure_daily_quests(conn, user_id)
    conn.execute(
        """
        UPDATE daily_quests
        SET progress = MIN(target, progress + ?)
        WHERE user_id = ? AND quest_date = ? AND quest_key = ? AND claimed = 0
        """,
        (amount, user_id, date_key, quest_key),
    )


def get_auth_user(request: web.Request) -> Optional[sqlite3.Row]:
    auth = request.headers.get("Authorization", "")
    token = auth.replace("Bearer ", "").strip() if auth.startswith("Bearer ") else request.query.get("token", "")
    if not token:
        return None
    with get_db() as conn:
        return conn.execute(
            """
            SELECT u.* FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()


class RealtimeHub:
    def __init__(self) -> None:
        self.user_sockets: Dict[int, set[web.WebSocketResponse]] = {}
        self.queue: List[Dict[str, Any]] = []
        self.rooms: Dict[str, Dict[str, Any]] = {}
        self.invite_codes: Dict[str, Dict[str, Any]] = {}

    def is_online(self, user_id: int) -> bool:
        return bool(self.user_sockets.get(user_id))

    async def send_to_user(self, user_id: int, payload: Dict[str, Any]) -> None:
        sockets = list(self.user_sockets.get(user_id, set()))
        dead = []
        for ws in sockets:
            if ws.closed:
                dead.append(ws)
                continue
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.user_sockets.get(user_id, set()).discard(ws)

    def remove_from_queue(self, user_id: int) -> None:
        self.queue = [item for item in self.queue if item["user_id"] != user_id]

    async def matchmaking_loop(self) -> None:
        while True:
            await asyncio.sleep(1.0)
            if len(self.queue) < 2:
                continue
            now = asyncio.get_event_loop().time()
            matched_indices = set()
            pairs = []
            for i in range(len(self.queue)):
                if i in matched_indices:
                    continue
                p1 = self.queue[i]
                wait1 = now - p1["joined_at"]
                for j in range(i + 1, len(self.queue)):
                    if j in matched_indices:
                        continue
                    p2 = self.queue[j]
                    if p1["user_id"] == p2["user_id"]:
                        continue
                    if p1["time_control"] != p2["time_control"]:
                        continue
                    wait2 = now - p2["joined_at"]
                    max_wait = max(wait1, wait2)
                    allowed_diff = 100 + int(max_wait * 30)
                    if abs(p1["elo"] - p2["elo"]) <= allowed_diff:
                        matched_indices.add(i)
                        matched_indices.add(j)
                        pairs.append((p1, p2))
                        break

            if pairs:
                self.queue = [item for idx, item in enumerate(self.queue) if idx not in matched_indices]
                for p1, p2 in pairs:
                    await self.create_match_room(p1["user_id"], p2["user_id"], p1["time_control"], mode="online")

    async def create_match_room(
        self,
        user_a_id: int,
        user_b_id: int,
        time_control: int = 600,
        mode: str = "online",
    ) -> Dict[str, Any]:
        with get_db() as conn:
            ua = conn.execute("SELECT * FROM users WHERE id = ?", (user_a_id,)).fetchone()
            ub = conn.execute("SELECT * FROM users WHERE id = ?", (user_b_id,)).fetchone()
        if not ua or not ub:
            return {}

        if random.random() < 0.5:
            white, black = ua, ub
        else:
            white, black = ub, ua

        room_id = f"room_{secrets.token_hex(6)}"
        room = {
            "id": room_id,
            "mode": mode,
            "rated": mode == "online",
            "time_control": time_control,
            "white_id": white["id"],
            "black_id": black["id"],
            "white_time": time_control,
            "black_time": time_control,
            "moves": [],
            "finished": False,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self.rooms[room_id] = room

        white_info = serialize_user(white)
        black_info = serialize_user(black)

        await self.send_to_user(
            white["id"],
            {
                "type": "match_found",
                "room_id": room_id,
                "mode": mode,
                "rated": room["rated"],
                "your_color": "w",
                "time_control": time_control,
                "white": white_info,
                "black": black_info,
            },
        )
        await self.send_to_user(
            black["id"],
            {
                "type": "match_found",
                "room_id": room_id,
                "mode": mode,
                "rated": room["rated"],
                "your_color": "b",
                "time_control": time_control,
                "white": white_info,
                "black": black_info,
            },
        )
        return room


hub = RealtimeHub()


# -------------------- REST API HANDLERS --------------------


async def api_health(request: web.Request) -> web.Response:
    return web.json_response({"ok": True, "countries": COUNTRIES})


async def api_register(request: web.Request) -> web.Response:
    body = await request.json()
    gmail = (body.get("gmail") or "").strip().lower()
    password = body.get("password") or ""
    nickname = (body.get("nickname") or "").strip()
    country_code = (body.get("country_code") or "UZ").strip().upper()
    trainer_id = body.get("trainer_id")
    language = (body.get("language") or "uz").strip().lower()

    if not gmail or "@" not in gmail or not gmail.endswith("@gmail.com"):
        return web.json_response({"error": "invalid_gmail"}, status=400)
    if len(password) < 6:
        return web.json_response({"error": "weak_password"}, status=400)
    if len(nickname) < 2 or len(nickname) > 24:
        return web.json_response({"error": "invalid_nickname"}, status=400)

    valid_codes = {c["code"] for c in COUNTRIES}
    if country_code not in valid_codes:
        country_code = "UZ"

    with get_db() as conn:
        existing = conn.execute("SELECT 1 FROM users WHERE gmail = ?", (gmail,)).fetchone()
        if existing:
            return web.json_response({"error": "gmail_exists"}, status=409)

        player_id = generate_player_id(conn)
        pw_hash = hash_password(password)
        now = datetime.now(timezone.utc).isoformat()
        cur = conn.execute(
            """
            INSERT INTO users (player_id, gmail, nickname, password_hash, country_code, elo, trainer_id, language, created_at)
            VALUES (?, ?, ?, ?, ?, 1200, ?, ?, ?)
            """,
            (player_id, gmail, nickname, pw_hash, country_code, trainer_id, language, now),
        )
        user_id = cur.lastrowid
        token = secrets.token_urlsafe(32)
        conn.execute("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)", (token, user_id, now))
        user = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        quests = ensure_daily_quests(conn, user_id)

    return web.json_response({"token": token, "user": serialize_user(user, include_email=True), "quests": quests})


async def api_login(request: web.Request) -> web.Response:
    body = await request.json()
    gmail = (body.get("gmail") or "").strip().lower()
    password = body.get("password") or ""
    nickname = (body.get("nickname") or "").strip()

    if not gmail or not password:
        return web.json_response({"error": "missing_credentials"}, status=400)

    with get_db() as conn:
        user = conn.execute("SELECT * FROM users WHERE gmail = ?", (gmail,)).fetchone()
        if not user or not verify_password(password, user["password_hash"]):
            return web.json_response({"error": "invalid_credentials"}, status=401)
        if nickname and len(nickname) >= 2 and nickname != user["nickname"]:
            conn.execute("UPDATE users SET nickname = ? WHERE id = ?", (nickname[:24], user["id"]))
            user = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()

        token = secrets.token_urlsafe(32)
        now = datetime.now(timezone.utc).isoformat()
        conn.execute("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)", (token, user["id"], now))
        quests = ensure_daily_quests(conn, user["id"])

    return web.json_response({"token": token, "user": serialize_user(user, include_email=True), "quests": quests})


async def api_me(request: web.Request) -> web.Response:
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    with get_db() as conn:
        quests = ensure_daily_quests(conn, user["id"])
    return web.json_response({"user": serialize_user(user, include_email=True), "quests": quests})


async def api_set_trainer(request: web.Request) -> web.Response:
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    body = await request.json()
    trainer_id = (body.get("trainer_id") or "").strip()
    language = (body.get("language") or "uz").strip().lower()
    if trainer_id not in {"ulugbek", "alexander", "timurbek", "selim"}:
        return web.json_response({"error": "invalid_trainer"}, status=400)
    if language not in {"uz", "en", "ru", "tr"}:
        language = "uz"
    with get_db() as conn:
        conn.execute("UPDATE users SET trainer_id = ?, language = ? WHERE id = ?", (trainer_id, language, user["id"]))
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return web.json_response({"user": serialize_user(updated, include_email=True)})


async def api_set_avatar(request: web.Request) -> web.Response:
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    body = await request.json()
    avatar = (body.get("avatar") or "").strip()
    if not avatar:
        return web.json_response({"error": "empty_avatar"}, status=400)
    if avatar.startswith("data:image/"):
        if len(avatar) > 180_000:
            return web.json_response({"error": "avatar_too_large"}, status=400)
    elif len(avatar) > 16:
        return web.json_response({"error": "invalid_avatar"}, status=400)

    with get_db() as conn:
        conn.execute("UPDATE users SET avatar = ? WHERE id = ?", (avatar, user["id"]))
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return web.json_response({"user": serialize_user(updated, include_email=True)})


async def api_friends_list(request: web.Request) -> web.Response:
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT u.* FROM friendships f
            JOIN users u ON u.id = f.friend_id
            WHERE f.user_id = ? AND f.status = 'accepted'
            ORDER BY u.elo DESC
            """,
            (user["id"],),
        ).fetchall()
    friends = []
    for r in rows:
        item = serialize_user(r)
        item["online"] = hub.is_online(r["id"])
        friends.append(item)
    return web.json_response({"friends": friends})


async def api_friends_add(request: web.Request) -> web.Response:
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    body = await request.json()
    query = (body.get("query") or "").strip()
    if not query:
        return web.json_response({"error": "empty_query"}, status=400)

    with get_db() as conn:
        target = conn.execute(
            "SELECT * FROM users WHERE UPPER(player_id) = UPPER(?) OR LOWER(nickname) = LOWER(?) LIMIT 1",
            (query, query),
        ).fetchone()
        if not target:
            return web.json_response({"error": "player_not_found"}, status=404)
        if target["id"] == user["id"]:
            return web.json_response({"error": "cannot_add_self"}, status=400)

        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            "INSERT OR IGNORE INTO friendships (user_id, friend_id, status, created_at) VALUES (?, ?, 'accepted', ?)",
            (user["id"], target["id"], now),
        )
        conn.execute(
            "INSERT OR IGNORE INTO friendships (user_id, friend_id, status, created_at) VALUES (?, ?, 'accepted', ?)",
            (target["id"], user["id"], now),
        )
    friend_data = serialize_user(target)
    friend_data["online"] = hub.is_online(target["id"])
    await hub.send_to_user(target["id"], {"type": "friend_added", "friend": serialize_user(user)})
    return web.json_response({"friend": friend_data})


async def api_leaderboard(request: web.Request) -> web.Response:
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM users ORDER BY elo DESC, wins DESC LIMIT 50"
        ).fetchall()
    players = []
    for r in rows:
        item = serialize_user(r)
        item["online"] = hub.is_online(r["id"])
        players.append(item)
    return web.json_response({"players": players})


async def api_quests_get(request: web.Request) -> web.Response:
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    with get_db() as conn:
        quests = ensure_daily_quests(conn, user["id"])
    return web.json_response(quests)


async def api_quests_claim(request: web.Request) -> web.Response:
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    body = await request.json()
    quest_key = (body.get("quest_key") or "").strip()
    date_key = today_str()

    with get_db() as conn:
        quests_info = ensure_daily_quests(conn, user["id"])
        if quests_info["claimed_today"] >= DAILY_QUEST_LIMIT:
            return web.json_response({"error": "daily_limit_reached", "quests": quests_info}, status=403)

        q = conn.execute(
            "SELECT * FROM daily_quests WHERE user_id = ? AND quest_date = ? AND quest_key = ?",
            (user["id"], date_key, quest_key),
        ).fetchone()
        if not q:
            return web.json_response({"error": "quest_not_found"}, status=404)
        if q["claimed"]:
            return web.json_response({"error": "already_claimed"}, status=400)
        if q["progress"] < q["target"]:
            return web.json_response({"error": "quest_incomplete"}, status=400)

        conn.execute("UPDATE daily_quests SET claimed = 1 WHERE id = ?", (q["id"],))
        conn.execute("UPDATE users SET xp = xp + ? WHERE id = ?", (q["reward_xp"], user["id"]))
        updated_user = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
        updated_quests = ensure_daily_quests(conn, user["id"])

    return web.json_response(
        {
            "user": serialize_user(updated_user, include_email=True),
            "quests": updated_quests,
            "reward_xp": q["reward_xp"],
        }
    )


async def api_record_game(request: web.Request) -> web.Response:
    """Records local bot / arena games and updates quests & arena Elo."""
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    body = await request.json()
    mode = body.get("mode", "bot")  # 'bot' or 'arena'
    player_color = body.get("player_color", "w")
    result = body.get("result", "draw")  # 'w', 'b', 'draw'
    reason = body.get("reason", "")
    opponent_elo = int(body.get("opponent_elo", user["elo"]))
    captures = int(body.get("captures", 0))
    moves_count = int(body.get("moves_count", 0))

    if result == "draw":
        score = 0.5
        outcome = "draw"
    elif result == player_color:
        score = 1.0
        outcome = "win"
    else:
        score = 0.0
        outcome = "loss"

    elo_before = user["elo"]
    elo_after = elo_before

    with get_db() as conn:
        if mode == "arena":
            elo_after = calculate_elo(elo_before, opponent_elo, score, k=32)
            xp_gain = 40 if outcome == "win" else (20 if outcome == "draw" else 10)
            conn.execute(
                """
                UPDATE users
                SET elo = ?,
                    wins = wins + ?,
                    losses = losses + ?,
                    draws = draws + ?,
                    xp = xp + ?
                WHERE id = ?
                """,
                (
                    elo_after,
                    1 if outcome == "win" else 0,
                    1 if outcome == "loss" else 0,
                    1 if outcome == "draw" else 0,
                    xp_gain,
                    user["id"],
                ),
            )
            advance_quest_progress(conn, user["id"], "play_online", 1)
        else:
            xp_gain = 25 if outcome == "win" else 10
            conn.execute("UPDATE users SET xp = xp + ? WHERE id = ?", (xp_gain, user["id"]))

        advance_quest_progress(conn, user["id"], "play_any", 1)
        if outcome == "win":
            advance_quest_progress(conn, user["id"], "win_game", 1)
        if captures > 0:
            advance_quest_progress(conn, user["id"], "capture_pieces", captures)

        match_id = f"m_{secrets.token_hex(6)}"
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO matches (id, white_id, black_id, mode, result, reason, white_elo_before, white_elo_after, moves_count, created_at)
            VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
            """,
            (match_id, user["id"], mode, result, reason, elo_before, elo_after, moves_count, now),
        )
        updated_user = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
        quests = ensure_daily_quests(conn, user["id"])

    return web.json_response(
        {
            "user": serialize_user(updated_user, include_email=True),
            "quests": quests,
            "elo_before": elo_before,
            "elo_after": elo_after,
            "elo_delta": elo_after - elo_before,
        }
    )


async def api_complete_lesson(request: web.Request) -> web.Response:
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    body = await request.json()
    lesson_id = (body.get("lesson_id") or "").strip()
    if not lesson_id:
        return web.json_response({"error": "missing_lesson_id"}, status=400)

    with get_db() as conn:
        lessons = json.loads(user["completed_lessons"] or "[]")
        newly_completed = False
        if lesson_id not in lessons:
            lessons.append(lesson_id)
            newly_completed = True
            conn.execute(
                "UPDATE users SET completed_lessons = ?, xp = xp + 30 WHERE id = ?",
                (json.dumps(lessons), user["id"]),
            )
        advance_quest_progress(conn, user["id"], "complete_lesson", 1)
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
        quests = ensure_daily_quests(conn, user["id"])

    return web.json_response(
        {
            "user": serialize_user(updated, include_email=True),
            "quests": quests,
            "newly_completed": newly_completed,
        }
    )


async def api_arena_opponent(request: web.Request) -> web.Response:
    user = get_auth_user(request)
    if not user:
        return web.json_response({"error": "unauthorized"}, status=401)
    opp = random.choice(ARENA_OPPONENTS)
    delta = random.randint(-45, 45)
    opp_elo = max(500, user["elo"] + delta)
    return web.json_response(
        {
            "opponent": {
                "player_id": f"AT-{random.randint(100000, 999999)}",
                "nickname": opp["nickname"],
                "country_code": opp["country"],
                "elo": opp_elo,
            }
        }
    )


# -------------------- WEBSOCKET HANDLER --------------------


async def ws_handler(request: web.Request) -> web.WebSocketResponse:
    user = get_auth_user(request)
    if not user:
        return web.Response(status=401, text="Unauthorized")

    user_id = user["id"]
    ws = web.WebSocketResponse(heartbeat=25)
    await ws.prepare(request)

    hub.user_sockets.setdefault(user_id, set()).add(ws)
    await ws.send_json({"type": "connected", "user_id": user_id, "player_id": user["player_id"]})

    try:
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                continue
            try:
                data = json.loads(msg.data)
            except json.JSONDecodeError:
                continue

            action = data.get("type")

            if action == "join_queue":
                hub.remove_from_queue(user_id)
                with get_db() as conn:
                    fresh = conn.execute("SELECT elo FROM users WHERE id = ?", (user_id,)).fetchone()
                elo_val = fresh["elo"] if fresh else user["elo"]
                time_control = int(data.get("time_control", 600))
                hub.queue.append(
                    {
                        "user_id": user_id,
                        "elo": elo_val,
                        "time_control": time_control,
                        "joined_at": asyncio.get_event_loop().time(),
                    }
                )
                await ws.send_json({"type": "queue_joined", "elo": elo_val, "queue_size": len(hub.queue)})

            elif action == "leave_queue":
                hub.remove_from_queue(user_id)
                await ws.send_json({"type": "queue_left"})

            elif action == "create_invite_room":
                code = f"TEMUR-{random.randint(1000, 9999)}"
                time_control = int(data.get("time_control", 600))
                hub.invite_codes[code] = {"host_id": user_id, "time_control": time_control}
                await ws.send_json({"type": "invite_room_created", "code": code, "time_control": time_control})

            elif action == "join_invite_room":
                code = (data.get("code") or "").strip().upper()
                invite = hub.invite_codes.pop(code, None)
                if not invite:
                    await ws.send_json({"type": "error_toast", "message": "room_not_found"})
                elif invite["host_id"] == user_id:
                    hub.invite_codes[code] = invite
                    await ws.send_json({"type": "error_toast", "message": "cannot_join_own_room"})
                else:
                    await hub.create_match_room(invite["host_id"], user_id, invite["time_control"], mode="friend")

            elif action == "challenge_friend":
                friend_id = int(data.get("friend_id", 0))
                time_control = int(data.get("time_control", 600))
                if not hub.is_online(friend_id):
                    await ws.send_json({"type": "error_toast", "message": "friend_offline"})
                else:
                    with get_db() as conn:
                        challenger = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
                    await hub.send_to_user(
                        friend_id,
                        {
                            "type": "incoming_challenge",
                            "from": serialize_user(challenger),
                            "time_control": time_control,
                        },
                    )
                    await ws.send_json({"type": "challenge_sent", "friend_id": friend_id})

            elif action == "accept_challenge":
                challenger_id = int(data.get("challenger_id", 0))
                time_control = int(data.get("time_control", 600))
                await hub.create_match_room(challenger_id, user_id, time_control, mode="friend")

            elif action == "make_move":
                room_id = data.get("room_id")
                room = hub.rooms.get(room_id)
                if not room or room["finished"]:
                    continue
                if user_id not in (room["white_id"], room["black_id"]):
                    continue
                room["moves"].append(data.get("move"))
                opp_id = room["black_id"] if user_id == room["white_id"] else room["white_id"]
                await hub.send_to_user(
                    opp_id,
                    {
                        "type": "opponent_move",
                        "room_id": room_id,
                        "move": data.get("move"),
                        "white_time": data.get("white_time"),
                        "black_time": data.get("black_time"),
                    },
                )

            elif action == "chat_message":
                room_id = data.get("room_id")
                room = hub.rooms.get(room_id)
                if not room or user_id not in (room["white_id"], room["black_id"]):
                    continue
                text = (data.get("text") or "").strip()[:200]
                if not text:
                    continue
                opp_id = room["black_id"] if user_id == room["white_id"] else room["white_id"]
                await hub.send_to_user(
                    opp_id,
                    {
                        "type": "chat_message",
                        "room_id": room_id,
                        "from": user["nickname"],
                        "text": text,
                    },
                )

            elif action == "offer_draw":
                room_id = data.get("room_id")
                room = hub.rooms.get(room_id)
                if not room or room["finished"] or user_id not in (room["white_id"], room["black_id"]):
                    continue
                opp_id = room["black_id"] if user_id == room["white_id"] else room["white_id"]
                await hub.send_to_user(opp_id, {"type": "draw_offered", "room_id": room_id})

            elif action == "game_over":
                room_id = data.get("room_id")
                room = hub.rooms.get(room_id)
                if not room or room["finished"]:
                    continue
                if user_id not in (room["white_id"], room["black_id"]):
                    continue

                result = data.get("result", "draw")  # 'w', 'b', 'draw'
                reason = data.get("reason", "")
                room["finished"] = True

                with get_db() as conn:
                    w_user = conn.execute("SELECT * FROM users WHERE id = ?", (room["white_id"],)).fetchone()
                    b_user = conn.execute("SELECT * FROM users WHERE id = ?", (room["black_id"],)).fetchone()
                    w_before, b_before = w_user["elo"], b_user["elo"]
                    w_after, b_after = w_before, b_before

                    w_score = 1.0 if result == "w" else (0.5 if result == "draw" else 0.0)
                    b_score = 1.0 - w_score

                    if room["rated"]:
                        w_after = calculate_elo(w_before, b_before, w_score, k=32)
                        b_after = calculate_elo(b_before, w_before, b_score, k=32)

                    for uid, score, new_elo in [
                        (w_user["id"], w_score, w_after),
                        (b_user["id"], b_score, b_after),
                    ]:
                        xp_gain = 45 if score == 1.0 else (20 if score == 0.5 else 10)
                        conn.execute(
                            """
                            UPDATE users
                            SET elo = ?,
                                wins = wins + ?,
                                losses = losses + ?,
                                draws = draws + ?,
                                xp = xp + ?
                            WHERE id = ?
                            """,
                            (
                                new_elo,
                                1 if score == 1.0 else 0,
                                1 if score == 0.0 else 0,
                                1 if score == 0.5 else 0,
                                xp_gain,
                                uid,
                            ),
                        )
                        advance_quest_progress(conn, uid, "play_any", 1)
                        advance_quest_progress(conn, uid, "play_online", 1)
                        if score == 1.0:
                            advance_quest_progress(conn, uid, "win_game", 1)

                    now = datetime.now(timezone.utc).isoformat()
                    conn.execute(
                        """
                        INSERT INTO matches (id, white_id, black_id, mode, result, reason, white_elo_before, white_elo_after, black_elo_before, black_elo_after, moves_count, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            room_id,
                            w_user["id"],
                            b_user["id"],
                            room["mode"],
                            result,
                            reason,
                            w_before,
                            w_after,
                            b_before,
                            b_after,
                            len(room["moves"]),
                            now,
                        ),
                    )
                    w_fresh = conn.execute("SELECT * FROM users WHERE id = ?", (w_user["id"],)).fetchone()
                    b_fresh = conn.execute("SELECT * FROM users WHERE id = ?", (b_user["id"],)).fetchone()
                    w_quests = ensure_daily_quests(conn, w_user["id"])
                    b_quests = ensure_daily_quests(conn, b_user["id"])

                await hub.send_to_user(
                    w_user["id"],
                    {
                        "type": "game_ended",
                        "room_id": room_id,
                        "result": result,
                        "reason": reason,
                        "elo_before": w_before,
                        "elo_after": w_after,
                        "elo_delta": w_after - w_before,
                        "user": serialize_user(w_fresh, include_email=True),
                        "quests": w_quests,
                    },
                )
                await hub.send_to_user(
                    b_user["id"],
                    {
                        "type": "game_ended",
                        "room_id": room_id,
                        "result": result,
                        "reason": reason,
                        "elo_before": b_before,
                        "elo_after": b_after,
                        "elo_delta": b_after - b_before,
                        "user": serialize_user(b_fresh, include_email=True),
                        "quests": b_quests,
                    },
                )

    finally:
        hub.user_sockets.get(user_id, set()).discard(ws)
        hub.remove_from_queue(user_id)

    return ws


async def index_handler(request: web.Request) -> web.FileResponse:
    return web.FileResponse(STATIC_DIR / "index.html")


MATCHMAKING_TASK_KEY = web.AppKey("matchmaking_task", asyncio.Task)


async def on_startup(app: web.Application) -> None:
    init_db()
    app[MATCHMAKING_TASK_KEY] = asyncio.create_task(hub.matchmaking_loop())


async def on_cleanup(app: web.Application) -> None:
    task = app.get(MATCHMAKING_TASK_KEY)
    if task:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


def create_app() -> web.Application:
    app = web.Application()
    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)

    app.router.add_get("/api/health", api_health)
    app.router.add_post("/api/register", api_register)
    app.router.add_post("/api/login", api_login)
    app.router.add_get("/api/me", api_me)
    app.router.add_post("/api/trainer", api_set_trainer)
    app.router.add_post("/api/profile/avatar", api_set_avatar)
    app.router.add_get("/api/friends", api_friends_list)
    app.router.add_post("/api/friends/add", api_friends_add)
    app.router.add_get("/api/leaderboard", api_leaderboard)
    app.router.add_get("/api/quests", api_quests_get)
    app.router.add_post("/api/quests/claim", api_quests_claim)
    app.router.add_post("/api/games/record", api_record_game)
    app.router.add_post("/api/lessons/complete", api_complete_lesson)
    app.router.add_get("/api/arena/opponent", api_arena_opponent)
    app.router.add_get("/ws", ws_handler)

    app.router.add_get("/", index_handler)
    app.router.add_static("/static", STATIC_DIR)
    return app


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8080"))
    print(f"Amir Temur Shaxmati server running at http://127.0.0.1:{port}")
    web.run_app(create_app(), host="127.0.0.1", port=port)

import asyncio
import sys
import tempfile
from pathlib import Path

from aiohttp.test_utils import AioHTTPTestCase

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server


class TamerlaneServerTest(AioHTTPTestCase):
    async def get_application(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        server.DB_PATH = Path(self.tmp_dir.name) / "test_tamerlane.db"
        server.hub = server.RealtimeHub()
        return server.create_app()

    async def tearDownAsync(self):
        await super().tearDownAsync()
        self.tmp_dir.cleanup()

    async def test_auth_friends_quests_limit_and_ws_elo_matchmaking(self):
        # 1. Invalid Gmail rejected
        bad = await self.client.post(
            "/api/register",
            json={"gmail": "user@yahoo.com", "password": "secret123", "nickname": "Test"},
        )
        assert bad.status == 400

        # 2. Register Player 1 and Player 2
        r1 = await self.client.post(
            "/api/register",
            json={
                "gmail": "temur1@gmail.com",
                "password": "password123",
                "nickname": "Samarqand",
                "country_code": "UZ",
                "trainer_id": "ulugbek",
                "language": "uz",
            },
        )
        assert r1.status == 200
        d1 = await r1.json()
        tok1 = d1["token"]
        pid1 = d1["user"]["player_id"]
        assert pid1.startswith("AT-")
        assert d1["user"]["elo"] == 1200

        r2 = await self.client.post(
            "/api/register",
            json={
                "gmail": "buxoro2@gmail.com",
                "password": "password123",
                "nickname": "Buxoro",
                "country_code": "TR",
                "trainer_id": "selim",
                "language": "tr",
            },
        )
        assert r2.status == 200
        d2 = await r2.json()
        tok2 = d2["token"]

        # 3. Add friend by Player ID
        f_res = await self.client.post(
            "/api/friends/add",
            headers={"Authorization": f"Bearer {tok2}"},
            json={"query": pid1},
        )
        assert f_res.status == 200
        friends = await (
            await self.client.get("/api/friends", headers={"Authorization": f"Bearer {tok1}"})
        ).json()
        assert len(friends["friends"]) == 1
        assert friends["friends"][0]["nickname"] == "Buxoro"

        # 4. Daily Quest Limit (max 3 per day)
        # Complete 1 lesson -> completes 'complete_lesson'
        await self.client.post(
            "/api/lessons/complete",
            headers={"Authorization": f"Bearer {tok1}"},
            json={"lesson_id": "camel_leap"},
        )
        # Play 2 arena games (winning with captures) -> completes play_any, win_game, play_online, capture_pieces
        for _ in range(2):
            await self.client.post(
                "/api/games/record",
                headers={"Authorization": f"Bearer {tok1}"},
                json={
                    "mode": "arena",
                    "player_color": "w",
                    "result": "w",
                    "opponent_elo": 1200,
                    "captures": 5,
                    "moves_count": 12,
                },
            )

        # Claim 3 quests -> succeeds
        for qk in ["play_any", "win_game", "play_online"]:
            c_res = await self.client.post(
                "/api/quests/claim",
                headers={"Authorization": f"Bearer {tok1}"},
                json={"quest_key": qk},
            )
            assert c_res.status == 200, await c_res.text()

        # 4th quest claim on same day MUST fail with 403 daily_limit_reached
        c4 = await self.client.post(
            "/api/quests/claim",
            headers={"Authorization": f"Bearer {tok1}"},
            json={"quest_key": "complete_lesson"},
        )
        assert c4.status == 403
        assert (await c4.json())["error"] == "daily_limit_reached"

        # 5. Live WebSocket Elo Matchmaking between Player 1 and Player 2
        async with self.client.ws_connect(f"/ws?token={tok1}") as ws1, self.client.ws_connect(
            f"/ws?token={tok2}"
        ) as ws2:
            m1 = await ws1.receive_json()
            m2 = await ws2.receive_json()
            assert m1["type"] == "connected"
            assert m2["type"] == "connected"

            await ws1.send_json({"type": "join_queue", "time_control": 300})
            await ws2.send_json({"type": "join_queue", "time_control": 300})

            # Receive queue_joined then match_found
            async def wait_match(ws):
                for _ in range(10):
                    msg = await asyncio.wait_for(ws.receive_json(), timeout=3.0)
                    if msg["type"] == "match_found":
                        return msg
                raise AssertionError("match_found not received")

            mf1, mf2 = await asyncio.gather(wait_match(ws1), wait_match(ws2))
            assert mf1["room_id"] == mf2["room_id"]
            room_id = mf1["room_id"]

            # White wins -> White Elo must increase!
            white_ws = ws1 if mf1["your_color"] == "w" else ws2
            black_ws = ws2 if mf1["your_color"] == "w" else ws1

            await white_ws.send_json(
                {"type": "game_over", "room_id": room_id, "result": "w", "reason": "checkmate"}
            )
            end_w = await asyncio.wait_for(white_ws.receive_json(), timeout=3.0)
            end_b = await asyncio.wait_for(black_ws.receive_json(), timeout=3.0)
            assert end_w["type"] == "game_ended"
            assert end_w["elo_after"] > end_w["elo_before"]
            assert end_b["elo_after"] < end_b["elo_before"]

"""Backend tests. Run with the gateway's Python (it ships aiohttp):

    /Applications/KiroCrew.app/Contents/Resources/backend-dist/kirocrew-backend/bin/python3 -m unittest discover -s tests -v
"""

from __future__ import annotations

import importlib.util
import json
import os
import stat
import sys
import tempfile
import types
import unittest
from pathlib import Path
from typing import Any

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

ROOT = Path(__file__).resolve().parents[1] / "backend"
KEY_A = "lin_api_TESTKEY_A_0123456789"
KEY_B = "lin_api_TESTKEY_B_0123456789"


def load_backend():
    pkg = types.ModuleType("lkb")
    pkg.__path__ = [str(ROOT)]
    sys.modules["lkb"] = pkg
    mods = {}
    for name in ("linear", "routes"):
        spec = importlib.util.spec_from_file_location(f"lkb.{name}", ROOT / f"{name}.py")
        mod = importlib.util.module_from_spec(spec)
        sys.modules[f"lkb.{name}"] = mod
        spec.loader.exec_module(mod)
        mods[name] = mod
    return mods["linear"], mods["routes"]


linear, routes = load_backend()


def issue_node(iid: str, ident: str, project: str, team: str, state: tuple[str, str, str] = ("s-todo-A", "Todo", "unstarted")) -> dict[str, Any]:
    return {
        "id": iid, "identifier": ident, "title": f"Title {ident}", "priority": 2, "sortOrder": 1.0,
        "url": f"https://linear.app/x/issue/{ident}", "createdAt": "2026-12-01T10:00:00.000Z",
        "updatedAt": "2026-12-18T10:00:00.000Z", "dueDate": None, "estimate": 3, "archivedAt": None,
        "state": {"id": state[0], "name": state[1], "type": state[2]},
        "team": {"id": team, "key": ident.split("-")[0]},
        "assignee": {"id": "u1", "name": "baki karadeniz", "displayName": "baki"},
        "labels": {"nodes": [{"id": "l1", "name": "Bug", "color": "#EB5757"}]},
        "project": {"id": project, "name": project, "color": "#5e6ad2"},
        "projectMilestone": None, "cycle": {"number": 12, "name": None},
        "children": {"nodes": [{"state": {"type": "completed"}}, {"state": {"type": "started"}}]},
    }


WORKSPACES = {
    KEY_A: {
        "org": {"id": "oA", "name": "Recipe", "urlKey": "mystartups"},
        "projects": [{"id": "pA", "name": "Reçete", "color": "#5e6ad2", "state": "started"},
                     {"id": "pOld", "name": "Old", "color": None, "state": "canceled"}],
        "team": "tA",
        "states": [
            {"id": "s-done-A", "name": "Done", "type": "completed", "position": 3, "team": {"id": "tA"}},
            {"id": "s-todo-A", "name": "Todo", "type": "unstarted", "position": 1, "team": {"id": "tA"}},
            {"id": "s-doing-A", "name": "Doing", "type": "started", "position": 2, "team": {"id": "tA"}},
        ],
        "issues": [issue_node("iA", "REE-1", "pA", "tA")],
    },
    KEY_B: {
        "org": {"id": "oB", "name": "agents-hq", "urlKey": "agents-hq"},
        "projects": [{"id": "pB", "name": "E21", "color": "#95a2b3", "state": "planned"}],
        "team": "tB",
        "states": [
            {"id": "s-todo-B", "name": "Todo", "type": "unstarted", "position": 1, "team": {"id": "tB"}},
            {"id": "s-review-B", "name": "Review", "type": "started", "position": 2, "team": {"id": "tB"}},
        ],
        "issues": [issue_node("iB", "HQ-9", "pB", "tB", ("s-todo-B", "Todo", "unstarted"))],
    },
}


class FakeLinear:
    """Stands in for linear.gql: answers by key (workspace) and the query's operation."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, dict[str, Any]]] = []
        self.fail: dict[str, linear.LinearError] = {}

    async def __call__(self, api_key: str, query: str, variables: dict[str, Any] | None = None) -> dict[str, Any]:
        ws = WORKSPACES[api_key]
        self.calls.append((api_key, query, variables or {}))
        if api_key in self.fail:
            raise self.fail[api_key]
        if "viewer" in query:
            return {"viewer": {"id": "u1", "name": "baki"}, "organization": ws["org"], "projects": {"nodes": ws["projects"]}}
        if "teams(first: 100)" in query:
            return {"teams": {"nodes": [{"id": ws["team"]}]}}
        if "query States" in query:
            return {"projects": {"nodes": [{"id": p, "teams": {"nodes": [{"id": ws["team"]}]}} for p in variables["projects"]]}}
        if "query TeamStates" in query:
            return {"workflowStates": {"nodes": ws["states"]}}
        if "customViews" in query:
            views = [{"name": "ALL", "viewPreferencesValues": {"layout": "board", "fieldId": True, "fieldEstimate": True}}] if api_key == KEY_A else []
            return {"customViews": {"nodes": views}}
        if "query Issues" in query:
            return {"issues": {"nodes": ws["issues"], "pageInfo": {"hasNextPage": False, "endCursor": None}}}
        if "query Changes" in query:
            return {"issues": {"nodes": [dict(ws["issues"][0], updatedAt="2026-12-18T11:00:00.000Z")], "pageInfo": {"hasNextPage": False}}}
        if "mutation Move" in query:
            return {"issueUpdate": {"success": True, "issue": dict(ws["issues"][0], state={"id": variables["state"], "name": "Doing", "type": "started"})}}
        if "query Issue(" in query:
            node = dict(ws["issues"][0], description="Hi", creator={"id": "u1", "name": "baki"}, children={"nodes": []},
                        attachments={"nodes": []},
                        comments={"nodes": [{"id": "c1", "body": "ok", "createdAt": "2026-12-18T10:30:00Z", "user": {"id": "u1", "name": "baki"}}]},
                        history={"nodes": [{"id": "h1", "createdAt": "2026-12-18T10:10:00Z", "actor": {"id": "u1", "name": "baki"},
                                            "fromState": {"name": "Todo"}, "toState": {"name": "Doing"}}]})
            return {"issue": node}
        raise AssertionError(f"unexpected query: {query[:60]}")


class BackendTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.owner_calls: list[str] = []
        self.owner = True

        async def require_owner(request, operation):
            self.owner_calls.append(operation)
            return None if self.owner else web.json_response({"code": "owner_only"}, status=403)

        self.ctx = types.SimpleNamespace(data_dir=Path(self.tmp.name) / "data", require_owner=require_owner)
        self.fake = FakeLinear()
        self._real_gql = linear.gql
        linear.gql = self.fake  # routes calls linear.gql through the module
        app = web.Application()
        for r in routes.register_routes(self.ctx):
            async def handler(request, _h=r.handler):
                return await _h(request, self.ctx)
            app.router.add_route(r.method, r.path, handler)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.bodies: list[str] = []

    async def asyncTearDown(self) -> None:
        linear.gql = self._real_gql
        await self.client.close()
        for body in self.bodies:
            self.assertNotIn(KEY_A, body, "an API key must never reach the page")
            self.assertNotIn(KEY_B, body, "an API key must never reach the page")
        self.tmp.cleanup()

    async def call(self, method: str, path: str, **kw) -> tuple[int, Any]:
        resp = await self.client.request(method, path, **kw)
        text = await resp.text()
        self.bodies.append(text)
        try:
            return resp.status, json.loads(text)
        except ValueError:
            return resp.status, text

    async def connect(self, key: str = KEY_A, projects: list[str] | None = None) -> str:
        status, body = await self.call("POST", "/connect", json={"api_key": key})
        self.assertEqual(status, 200, body)
        cid = body["connection"]["id"]
        if projects:
            status, body = await self.call("POST", f"/connections/{cid}/projects", json={"projects": [{"id": p, "name": p} for p in projects]})
            self.assertEqual(status, 200, body)
        return cid

    @property
    def key_file(self) -> Path:
        return self.ctx.data_dir / "secrets" / "linear.json"

    async def test_status_before_connect(self):
        status, body = await self.call("GET", "/status")
        self.assertEqual((status, body["connections"]), (200, []))

    async def test_connect_stores_key_by_workspace_owner_only(self):
        cid = await self.connect()
        self.assertEqual(cid, "oA")
        self.assertEqual(json.loads(self.key_file.read_text())["connections"], {"oA": KEY_A})
        self.assertEqual(stat.S_IMODE(os.stat(self.key_file).st_mode), 0o600)
        status, body = await self.call("GET", "/status")
        self.assertEqual(body["connections"][0]["organization"]["urlKey"], "mystartups")

    async def test_two_workspaces(self):
        await self.connect(KEY_A, ["pA"])
        await self.connect(KEY_B, ["pB"])
        status, body = await self.call("GET", "/status")
        self.assertEqual([c["id"] for c in body["connections"]], ["oA", "oB"])
        status, body = await self.call("GET", "/board")
        self.assertEqual(status, 200, body)
        self.assertEqual({i["identifier"]: i["connection"] for i in body["issues"]}, {"REE-1": "oA", "HQ-9": "oB"})
        todo = next(c for c in body["columns"] if c["name"] == "Todo")
        self.assertEqual(todo["states"], {"tA": "s-todo-A", "tB": "s-todo-B"})
        self.assertEqual(todo["connections"], ["oA", "oB"])
        self.assertEqual([c["name"] for c in body["columns"]], ["Todo", "Doing", "Review", "Done"])
        self.assertEqual(set(body["cursors"]), {"oA", "oB"})
        self.assertEqual(body["fieldsFrom"], "ALL")
        self.assertEqual([p["id"] for p in body["projects"]], ["pA", "pB"])
        # each workspace is queried with its own key and its own projects
        issue_calls = {k: v["projects"] for k, q, v in self.fake.calls if "query Issues" in q}
        self.assertEqual(issue_calls, {KEY_A: ["pA"], KEY_B: ["pB"]})

    async def test_cached_board(self):
        await self.connect(KEY_A, ["pA"])
        status, body = await self.call("GET", "/board/cached")
        self.assertEqual((status, body["board"]), (200, None))
        await self.connect(KEY_B, ["pB"])
        await self.call("GET", "/board")
        calls = len(self.fake.calls)
        status, body = await self.call("GET", "/board/cached")
        self.assertEqual({i["identifier"] for i in body["board"]["issues"]}, {"REE-1", "HQ-9"})
        self.assertEqual(body["board"]["cursors"], {})
        self.assertEqual(len(self.fake.calls), calls)  # served from disk, Linear not asked
        # a disconnected workspace drops out of the snapshot at once
        await self.call("DELETE", "/connections/oB")
        status, body = await self.call("GET", "/board/cached")
        self.assertEqual({i["identifier"] for i in body["board"]["issues"]}, {"REE-1"})
        self.assertEqual([c["id"] for c in body["board"]["connections"]], ["oA"])

    async def test_reconnecting_a_workspace_keeps_its_projects(self):
        await self.connect(KEY_A, ["pA"])
        status, body = await self.call("POST", "/connect", json={"api_key": KEY_A})
        self.assertEqual(body["selected"][0]["id"], "pA")
        self.assertEqual(len(json.loads(self.key_file.read_text())["connections"]), 1)

    async def test_one_rejected_key_keeps_the_others(self):
        await self.connect(KEY_A, ["pA"])
        await self.connect(KEY_B, ["pB"])
        self.fake.fail[KEY_B] = linear.LinearError("invalid_key", "Linear did not accept this key", 401)
        status, body = await self.call("GET", "/board")
        self.assertEqual(status, 200, body)
        self.assertEqual([i["identifier"] for i in body["issues"]], ["REE-1"])
        self.assertEqual([(e["connection"], e["code"]) for e in body["errors"]], [("oB", "invalid_key")])
        self.assertEqual(body["errors"][0]["organization"]["urlKey"], "agents-hq")

    async def test_all_rejected(self):
        await self.connect(KEY_A, ["pA"])
        self.fake.fail[KEY_A] = linear.LinearError("invalid_key", "Linear did not accept this key", 401)
        status, body = await self.call("GET", "/board")
        self.assertEqual((status, body["code"]), (401, "invalid_key"))

    async def test_connect_lists_open_projects_only(self):
        status, body = await self.call("POST", "/connect", json={"api_key": KEY_A})
        self.assertEqual([p["name"] for p in body["available"]], ["Reçete"])

    async def test_connect_rejected_key_writes_nothing(self):
        self.fake.fail[KEY_A] = linear.LinearError("invalid_key", "Linear did not accept this key", 401)
        status, body = await self.call("POST", "/connect", json={"api_key": KEY_A})
        self.assertEqual((status, body["code"]), (401, "invalid_key"))
        self.assertFalse(self.key_file.exists())

    async def test_connect_needs_a_key(self):
        status, body = await self.call("POST", "/connect", json={"api_key": "  "})
        self.assertEqual((status, body["code"]), (400, "invalid_key"))

    async def test_board_without_projects(self):
        await self.connect()
        status, body = await self.call("GET", "/board")
        self.assertEqual((status, body["code"]), (409, "no_projects"))

    async def test_no_project_option(self):
        cid = await self.connect(KEY_A)
        # no project chosen, "No project" on: the board loads and asks for project-less issues too
        status, body = await self.call("POST", f"/connections/{cid}/projects", json={"projects": [], "noProject": True})
        self.assertEqual(status, 200, body)
        self.assertTrue(body["connection"]["noProject"])
        status, body = await self.call("GET", "/board")
        self.assertEqual(status, 200, body)
        issues_q = [q for k, q, v in self.fake.calls if "query Issues" in q][-1]
        self.assertIn("null: true", issues_q)
        self.assertTrue(body["columns"])
        # the cached board keeps project-less issues only while the option is on
        snap = json.loads((self.ctx.data_dir / "board-cache.json").read_text())
        snap["issues"].append({"id": "loose", "connection": cid, "project": None})
        (self.ctx.data_dir / "board-cache.json").write_text(json.dumps(snap))
        _, cached = await self.call("GET", "/board/cached")
        self.assertIn("loose", [i["id"] for i in cached["board"]["issues"]])
        await self.call("POST", f"/connections/{cid}/projects", json={"projects": [{"id": "pA", "name": "pA"}]})
        _, cached = await self.call("GET", "/board/cached")
        self.assertNotIn("loose", [i["id"] for i in cached["board"]["issues"]])
        status, body = await self.call("GET", "/board")
        self.assertNotIn("null: true", [q for k, q, v in self.fake.calls if "query Issues" in q][-1])

    async def test_changes_per_workspace(self):
        await self.connect(KEY_A, ["pA"])
        status, body = await self.call("GET", "/connections/oA/changes")
        self.assertEqual((status, body["code"]), (400, "bad_since"))
        status, body = await self.call("GET", "/connections/oA/changes", params={"since": "2026-12-18T10:00:00.000Z"})
        self.assertEqual(status, 200)
        self.assertEqual(body["cursor"], "2026-12-18T11:00:00.000Z")
        self.assertEqual(body["issues"][0]["connection"], "oA")
        status, body = await self.call("GET", "/connections/nope/changes", params={"since": "x"})
        self.assertEqual((status, body["code"]), (404, "not_connected"))

    async def test_move_uses_the_issue_workspace_key(self):
        await self.connect(KEY_A, ["pA"])
        await self.connect(KEY_B, ["pB"])
        status, body = await self.call("POST", "/issue/iB/move", json={"state_id": "s-review-B", "connection": "oB"})
        self.assertEqual(status, 200, body)
        self.assertEqual(body["issue"]["connection"], "oB")
        self.assertEqual([k for k, q, _ in self.fake.calls if "mutation Move" in q], [KEY_B])
        status, body = await self.call("POST", "/issue/iB/move", json={"state_id": "s"})
        self.assertEqual((status, body["code"]), (404, "not_connected"))
        status, body = await self.call("POST", "/issue/iB/move", json={"connection": "oB"})
        self.assertEqual((status, body["code"]), (400, "bad_state"))

    async def test_move_failure_is_reported(self):
        await self.connect()
        self.fake.fail[KEY_A] = linear.LinearError("network", "Could not reach Linear", 502)
        status, body = await self.call("POST", "/issue/iA/move", json={"state_id": "s-doing-A", "connection": "oA"})
        self.assertEqual((status, body["code"]), (502, "network"))

    async def test_issue_detail(self):
        await self.connect()
        status, body = await self.call("GET", "/issue/REE-1", params={"connection": "oA"})
        self.assertEqual(status, 200, body)
        issue = body["issue"]
        self.assertEqual([a["text"] for a in issue["activity"]], ["created the issue", "moved the issue from Todo to Doing"])
        self.assertEqual(issue["connection"], "oA")

    async def test_image_proxy_only_for_linear_uploads(self):
        await self.connect()
        for url in ("https://evil.example/oA/x.png", "http://uploads.linear.app/oA/x", "https://uploads.linear.app.evil.com/oA/x", "file:///etc/passwd"):
            status, body = await self.call("GET", "/image", params={"url": url})
            self.assertEqual((status, body["code"]), (400, "bad_url"), url)
        status, body = await self.call("GET", "/image", params={"url": "https://uploads.linear.app/oZ/x"})
        self.assertEqual((status, body["code"]), (404, "not_connected"))

    async def test_image_proxy_refuses_dot_segments(self):
        await self.connect()
        for url in ("https://uploads.linear.app/oA/../oB/x.png", "https://uploads.linear.app/oA/%2e%2e/oB/x.png", "https://uploads.linear.app/./oA/x.png", "https://uploads.linear.app//oA/x.png"):
            status, body = await self.call("GET", "/image", params={"url": url})
            self.assertEqual((status, body["code"]), (400, "bad_url"), url)

    async def test_writes_need_the_dashboard_owner(self):
        await self.connect(KEY_A, ["pA"])
        self.assertEqual(self.owner_calls, ["connect", "save_projects"])
        self.owner = False
        for method, path, kw in (
            ("POST", "/connect", {"json": {"api_key": KEY_B}}),
            ("POST", "/connections/oA/projects", {"json": {"projects": []}}),
            ("DELETE", "/connections/oA", {}),
            ("POST", "/issue/i1/move", {"json": {"state_id": "s2", "connection": "oA"}}),
        ):
            status, body = await self.call(method, path, **kw)
            self.assertEqual((status, body["code"]), (403, "owner_only"), path)
        self.assertEqual(json.loads(self.key_file.read_text())["connections"], {"oA": KEY_A})
        status, _ = await self.call("GET", "/board")
        self.assertEqual(status, 200, "reads stay open")

    async def test_writes_fail_closed_without_the_gate(self):
        del self.ctx.require_owner
        status, body = await self.call("POST", "/connect", json={"api_key": KEY_A})
        self.assertEqual((status, body["code"]), (403, "owner_only"))
        self.assertFalse(self.key_file.exists())

    def make_vault(self) -> Path:
        vault = Path(self.tmp.name) / "vault"
        (vault / "jobhunt" / "Specs" / "JOB-57").mkdir(parents=True)
        (vault / "jobhunt" / "Specs" / "JOB-57" / "JOB-57 PRD.md").write_text("# PRD\nBody")
        (vault / "Other.md").write_text("other")
        (Path(self.tmp.name) / "secret.md").write_text("outside")
        (vault / "link.md").symlink_to(Path(self.tmp.name) / "secret.md")
        return vault

    async def test_notes_need_a_folder_first(self):
        status, body = await self.call("GET", "/note", params={"link": "x"})
        self.assertEqual((status, body["code"]), (409, "no_notes_folder"))
        status, body = await self.call("POST", "/notes", json={"folder": "relative/path"})
        self.assertEqual((status, body["code"]), (400, "bad_folder"))

    async def test_reads_wiki_links_inside_the_folder_only(self):
        vault = self.make_vault()
        status, body = await self.call("POST", "/notes", json={"folder": str(vault)})
        self.assertEqual(status, 200, body)
        self.assertIn("save_notes_folder", self.owner_calls)
        for link in ("jobhunt/Specs/JOB-57/JOB-57 PRD", "jobhunt/Specs/JOB-57/JOB-57 PRD|PRD", "JOB-57 PRD#Scope", str(vault / "jobhunt/Specs/JOB-57/JOB-57 PRD.md")):
            status, body = await self.call("GET", "/note", params={"link": link})
            self.assertEqual((status, body["note"]["title"], body["note"]["content"]), (200, "JOB-57 PRD", "# PRD\nBody"), link)
        for link in ("../secret", str(Path(self.tmp.name) / "secret.md"), "link", "missing", "/etc/passwd"):
            status, body = await self.call("GET", "/note", params={"link": link})
            self.assertEqual(status, 404, link)
        self.owner = False
        status, body = await self.call("GET", "/note", params={"link": "Other"})
        self.assertEqual((status, body["code"]), (403, "owner_only"))

    async def test_not_connected(self):
        status, body = await self.call("GET", "/board")
        self.assertEqual((status, body["code"]), (409, "not_connected"))

    async def test_disconnect_one_workspace(self):
        await self.connect(KEY_A, ["pA"])
        await self.connect(KEY_B, ["pB"])
        status, _ = await self.call("DELETE", "/connections/oA")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(self.key_file.read_text())["connections"], {"oB": KEY_B})
        status, body = await self.call("GET", "/status")
        self.assertEqual([c["id"] for c in body["connections"]], ["oB"])

    async def test_migrates_the_single_key_layout(self):
        self.key_file.parent.mkdir(parents=True)
        self.key_file.write_text(json.dumps({"api_key": KEY_A}))
        (self.ctx.data_dir / "settings.json").write_text(json.dumps({"organization": {"name": "Recipe"}, "projects": [{"id": "pA", "name": "Reçete"}]}))
        status, body = await self.call("GET", "/status")
        self.assertEqual([(c["id"], [p["id"] for p in c["projects"]]) for c in body["connections"]], [("oA", ["pA"])])
        self.assertEqual(json.loads(self.key_file.read_text()), {"connections": {"oA": KEY_A}})


class GqlErrorMappingTest(unittest.IsolatedAsyncioTestCase):
    """linear.gql against a local stand-in for api.linear.app."""

    async def asyncSetUp(self) -> None:
        self.answer: tuple[int, dict[str, Any], dict[str, str]] = (200, {"data": {"ok": True}}, {})
        self.seen_auth: list[str] = []

        async def handler(request):
            self.seen_auth.append(request.headers.get("Authorization", ""))
            status, body, headers = self.answer
            return web.json_response(body, status=status, headers=headers)

        app = web.Application()
        app.router.add_post("/graphql", handler)
        self.server = TestServer(app)
        await self.server.start_server()
        self._url = linear.API_URL
        linear.API_URL = str(self.server.make_url("/graphql"))

    async def asyncTearDown(self) -> None:
        linear.API_URL = self._url
        await self.server.close()

    async def test_sends_key_without_bearer(self):
        self.assertEqual(await linear.gql(KEY_A, "{ ok }"), {"ok": True})
        self.assertEqual(self.seen_auth, [KEY_A])

    async def test_auth_error(self):
        self.answer = (401, {"errors": [{"message": "Authentication required", "extensions": {"code": "AUTHENTICATION_ERROR"}}]}, {})
        with self.assertRaises(linear.LinearError) as cm:
            await linear.gql(KEY_A, "{ ok }")
        self.assertEqual(cm.exception.code, "invalid_key")
        self.assertNotIn(KEY_A, cm.exception.message)

    async def test_rate_limit(self):
        self.answer = (429, {"errors": []}, {"X-RateLimit-Requests-Reset": "1797600000000"})
        with self.assertRaises(linear.LinearError) as cm:
            await linear.gql(KEY_A, "{ ok }")
        self.assertEqual((cm.exception.code, cm.exception.reset_at), ("rate_limited", 1797600000000))

    async def test_user_error_message(self):
        self.answer = (200, {"errors": [{"message": "Entity not found: Issue", "extensions": {"userPresentableMessage": "Could not find referenced Issue."}}]}, {})
        with self.assertRaises(linear.LinearError) as cm:
            await linear.gql(KEY_A, "{ ok }")
        self.assertEqual((cm.exception.code, cm.exception.message), ("linear", "Could not find referenced Issue."))


class FetchImageTest(unittest.IsolatedAsyncioTestCase):
    """linear.fetch_image reads the whole body, so the size limit holds."""

    async def asyncSetUp(self) -> None:
        self.size = 0

        async def handler(request):
            resp = web.StreamResponse(headers={"Content-Type": "image/png"})
            await resp.prepare(request)
            sent = 0
            while sent < self.size:
                n = min(64 * 1024, self.size - sent)
                await resp.write(b"x" * n)
                sent += n
            await resp.write_eof()
            return resp

        app = web.Application()
        app.router.add_get("/img", handler)
        self.server = TestServer(app)
        await self.server.start_server()
        self.url = str(self.server.make_url("/img"))

    async def asyncTearDown(self) -> None:
        await self.server.close()

    async def test_reads_the_whole_image(self):
        self.size = 3 * 1024 * 1024 + 7
        body, ctype = await linear.fetch_image(KEY_A, self.url)
        self.assertEqual((len(body), ctype), (self.size, "image/png"))

    async def test_missing_upload_is_404(self):
        with self.assertRaises(linear.LinearError) as cm:
            await linear.fetch_image(KEY_A, str(self.server.make_url("/nope")))
        self.assertEqual(cm.exception.status, 404)

    async def test_refuses_images_over_10_mb(self):
        self.size = 11 * 1024 * 1024
        with self.assertRaises(linear.LinearError) as cm:
            await linear.fetch_image(KEY_A, self.url)
        self.assertEqual(cm.exception.status, 413)


if __name__ == "__main__":
    unittest.main()

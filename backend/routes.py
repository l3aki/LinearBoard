"""Linear Kanban's in-gateway routes, under ``/api/apps/linear-kanban/``.

One personal API key belongs to one Linear workspace, so the app keeps one
*connection* per workspace, keyed by the workspace (organization) id.

State on disk (``ctx.data_dir``):

- ``secrets/linear.json``: ``{"connections": {<org id>: <api key>}}``. ``secrets/`` is
  listed in the manifest's ``credentialMasks``, so agent shells and other apps cannot
  read it.
- ``settings.json``: ``{"connections": {<org id>: {"organization", "projects"}}}``.
- ``board-cache.json``: the last ``/board`` answer that loaded fully, shown while the
  next one loads.

The page polls ``/connections/{id}/changes`` every 15 seconds while it is visible;
nothing here runs in the background.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable
from urllib.parse import unquote, urlparse

from aiohttp import web

from . import linear, notes
from .linear import LinearError

logger = logging.getLogger("kirocrew.app.linear-kanban")

MAX_PAGES = 20  # 20 x 50 issues per workspace


@dataclass(frozen=True)
class Route:
    method: str
    path: str
    handler: Callable[..., Any]


# ---------------------------------------------------------------- storage

def _data_dir(ctx: Any) -> Path:
    path = Path(getattr(ctx, "data_dir"))
    path.mkdir(parents=True, exist_ok=True)
    return path


def _read_json(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text("utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = path.with_name(path.name + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(data, fh)
    os.replace(tmp, path)


class Store:
    """Keys and settings, with the 0.1.0 single-key layout migrated on first read."""

    def __init__(self, ctx: Any) -> None:
        self.ctx = ctx
        self.lock = asyncio.Lock()

    @property
    def key_path(self) -> Path:
        return _data_dir(self.ctx) / "secrets" / "linear.json"

    @property
    def settings_path(self) -> Path:
        return _data_dir(self.ctx) / "settings.json"

    @property
    def notes_path(self) -> Path:
        return _data_dir(self.ctx) / "notes.json"

    @property
    def cache_path(self) -> Path:
        return _data_dir(self.ctx) / "board-cache.json"

    async def load(self) -> tuple[dict[str, str], dict[str, dict[str, Any]]]:
        """``(keys, settings)``, both keyed by workspace id."""
        keys_doc = await asyncio.to_thread(_read_json, self.key_path)
        settings_doc = await asyncio.to_thread(_read_json, self.settings_path)
        legacy = keys_doc.get("api_key")
        if isinstance(legacy, str) and legacy and "connections" not in keys_doc:
            await self._migrate(legacy, settings_doc)
            keys_doc = await asyncio.to_thread(_read_json, self.key_path)
            settings_doc = await asyncio.to_thread(_read_json, self.settings_path)
        keys = {k: v for k, v in (keys_doc.get("connections") or {}).items() if isinstance(v, str) and v}
        settings = {k: v for k, v in (settings_doc.get("connections") or {}).items() if isinstance(v, dict)}
        return keys, settings

    async def _migrate(self, key: str, old: dict[str, Any]) -> None:
        try:
            data = await linear.gql(key, Q_ACCOUNT)
        except LinearError:
            return  # keep the old file; the page shows the key as not connected
        org = data.get("organization") or {}
        if not org.get("id"):
            return
        entry = {"organization": {"id": org["id"], "name": org.get("name"), "urlKey": org.get("urlKey")},
                 "projects": old.get("projects") or []}
        await asyncio.to_thread(_write_json, self.key_path, {"connections": {org["id"]: key}})
        await asyncio.to_thread(_write_json, self.settings_path, {"connections": {org["id"]: entry}})

    async def save(self, keys: dict[str, str], settings: dict[str, dict[str, Any]]) -> None:
        await asyncio.to_thread(_write_json, self.key_path, {"connections": keys})
        await asyncio.to_thread(_write_json, self.settings_path, {"connections": settings})


def _err(code: str, message: str, status: int = 400) -> web.Response:
    return web.json_response({"ok": False, "code": code, "error": message}, status=status)


def _linear_err(exc: LinearError) -> web.Response:
    return web.json_response(exc.body(), status=exc.status)


async def _json_body(request: web.Request) -> dict[str, Any]:
    try:
        body = await request.json()
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def _open_projects(data: dict[str, Any]) -> list[dict[str, Any]]:
    return [p for p in data["projects"]["nodes"] if p.get("state") not in ("canceled",)]


def _public(cid: str, entry: dict[str, Any]) -> dict[str, Any]:
    return {"id": cid, "organization": entry.get("organization"), "projects": entry.get("projects") or [],
            "noProject": bool(entry.get("noProject"))}


# ---------------------------------------------------------------- queries

Q_ACCOUNT = """{
  viewer { id name }
  organization { id name urlKey }
  projects(first: 250) { nodes { id name color state } }
}"""

Q_STATES = """query States($projects: [ID!]) {
  projects(first: 250, filter: { id: { in: $projects } }) { nodes { id teams(first: 50) { nodes { id } } } }
}"""

Q_TEAM_STATES = """query TeamStates($teams: [ID!]) {
  workflowStates(first: 250, filter: { team: { id: { in: $teams } } }) { nodes { id name type position team { id } } }
}"""

Q_ALL_TEAMS = """{ teams(first: 100) { nodes { id } } }"""

# Issues of the chosen projects, plus the ones that belong to no project when the person asked for them.
_PROJECT_ONLY = "{ project: { id: { in: $projects } } }"
_PROJECT_OR_NONE = "{ or: [ { project: { id: { in: $projects } } }, { project: { null: true } } ] }"


def q_issues(no_project: bool) -> str:
    return """query Issues($projects: [ID!], $after: String, $since: DateTimeOrDuration!) {
  issues(first: 50, after: $after, orderBy: updatedAt, filter: { and: [
    %s,
    { or: [ { state: { type: { nin: ["completed", "canceled", "duplicate"] } } }, { updatedAt: { gt: $since } } ] }
  ] }) { nodes { %s } pageInfo { hasNextPage endCursor } }
}""" % (_PROJECT_OR_NONE if no_project else _PROJECT_ONLY, linear.CARD_FIELDS)


def q_changes(no_project: bool) -> str:
    return """query Changes($projects: [ID!], $since: DateTimeOrDuration!) {
  issues(first: 100, orderBy: updatedAt, includeArchived: true, filter: { and: [
    %s,
    { updatedAt: { gt: $since } }
  ] }) { nodes { %s } pageInfo { hasNextPage } }
}""" % (_PROJECT_OR_NONE if no_project else _PROJECT_ONLY, linear.CARD_FIELDS)


Q_VIEWS = """{ customViews(first: 50) { nodes { name viewPreferencesValues {
  layout fieldId fieldStatus fieldPriority fieldAssignee fieldLabels fieldProject fieldMilestone
  fieldCycle fieldDueDate fieldEstimate fieldDateCreated fieldDateUpdated } } } }"""

Q_ISSUE = """query Issue($id: String!) { issue(id: $id) {
  %s
  description
  creator { id name displayName }
  children(first: 100) { nodes { id identifier title priority state { id name type } assignee { id name displayName } } }
  attachments(first: 50) { nodes { id title subtitle url sourceType createdAt } }
  comments(first: 100) { nodes { id body createdAt user { id name displayName } } }
  history(first: 50) { nodes { id createdAt actor { id name displayName } fromState { name } toState { name } } }
} }""" % linear.CARD_FIELDS.replace("children(first: 100) { nodes { state { type } } }", "")

M_MOVE = """mutation Move($id: String!, $state: String!) {
  issueUpdate(id: $id, input: { stateId: $state }) { success issue { %s } }
}""" % linear.CARD_FIELDS


def _cards(nodes: list[dict[str, Any]], cid: str) -> list[dict[str, Any]]:
    out = []
    for n in nodes:
        c = linear.card(n)
        c["connection"] = cid
        out.append(c)
    return out


async def _workspace_board(key: str, cid: str, project_ids: list[str], no_project: bool = False) -> dict[str, Any]:
    # Issues without a project can belong to any team, so then the columns come from every team.
    teams_data, views_data = await asyncio.gather(
        linear.gql(key, Q_ALL_TEAMS if no_project else Q_STATES, {} if no_project else {"projects": project_ids}),
        linear.gql(key, Q_VIEWS),
    )
    if no_project:
        team_ids = sorted(t["id"] for t in teams_data["teams"]["nodes"])
    else:
        team_ids = sorted({t["id"] for p in teams_data["projects"]["nodes"] for t in p["teams"]["nodes"]})
    states = (await linear.gql(key, Q_TEAM_STATES, {"teams": team_ids}))["workflowStates"]["nodes"] if team_ids else []
    cards: list[dict[str, Any]] = []
    after = None
    for _ in range(MAX_PAGES):
        page = (await linear.gql(key, q_issues(no_project), {"projects": project_ids, "after": after, "since": linear.CLOSED_WINDOW}))["issues"]
        cards.extend(_cards(page["nodes"], cid))
        if not page["pageInfo"]["hasNextPage"]:
            break
        after = page["pageInfo"]["endCursor"]
    newest = max((c["updatedAt"] for c in cards if c.get("updatedAt")), default=None)
    return {"states": states, "views": views_data["customViews"]["nodes"], "issues": cards, "cursor": newest}


# ---------------------------------------------------------------- handlers

def register_routes(ctx: Any) -> list[Route]:
    store = Store(ctx)

    async def status(request: web.Request) -> web.Response:
        keys, settings = await store.load()
        return web.json_response({"ok": True, "connections": [_public(cid, settings.get(cid) or {}) for cid in keys]})

    async def connect(request: web.Request) -> web.Response:
        body = await _json_body(request)
        key = body.get("api_key").strip() if isinstance(body.get("api_key"), str) else ""
        if not key:
            return _err("invalid_key", "Paste a personal API key from Linear")
        try:
            data = await linear.gql(key, Q_ACCOUNT)
        except LinearError as exc:
            return _linear_err(exc)
        org = data.get("organization") or {}
        cid = org.get("id")
        if not cid:
            return _err("linear", "Linear did not say which workspace this key belongs to", 502)
        async with store.lock:
            keys, settings = await store.load()
            keys[cid] = key
            entry = settings.get(cid) or {}
            entry["organization"] = {"id": cid, "name": org.get("name"), "urlKey": org.get("urlKey")}
            entry.setdefault("projects", [])
            settings[cid] = entry
            await store.save(keys, settings)
        return web.json_response({"ok": True, "connection": _public(cid, entry), "available": _open_projects(data),
                                  "selected": entry["projects"]})

    async def list_projects(request: web.Request) -> web.Response:
        cid = request.match_info["cid"]
        keys, settings = await store.load()
        if cid not in keys:
            return _err("not_connected", "This workspace is not connected", 404)
        try:
            data = await linear.gql(keys[cid], Q_ACCOUNT)
        except LinearError as exc:
            return _linear_err(exc)
        entry = settings.get(cid) or {}
        return web.json_response({"ok": True, "connection": _public(cid, entry), "available": _open_projects(data),
                                  "selected": entry.get("projects") or []})

    async def save_projects(request: web.Request) -> web.Response:
        cid = request.match_info["cid"]
        body = await _json_body(request)
        chosen = body.get("projects")
        no_project = body.get("noProject") is True
        cleaned = [{"id": str(p["id"]), "name": str(p.get("name") or ""), "color": p.get("color")}
                   for p in (chosen if isinstance(chosen, list) else []) if isinstance(p, dict) and p.get("id")][:250]
        async with store.lock:
            keys, settings = await store.load()
            if cid not in keys:
                return _err("not_connected", "This workspace is not connected", 404)
            entry = settings.get(cid) or {}
            entry["projects"] = cleaned
            entry["noProject"] = no_project
            settings[cid] = entry
            await store.save(keys, settings)
        return web.json_response({"ok": True, "connection": _public(cid, entry)})

    async def disconnect(request: web.Request) -> web.Response:
        cid = request.match_info["cid"]
        async with store.lock:
            keys, settings = await store.load()
            keys.pop(cid, None)
            settings.pop(cid, None)
            await store.save(keys, settings)
        return web.json_response({"ok": True})

    async def board(request: web.Request) -> web.Response:
        keys, settings = await store.load()
        if not keys:
            return _err("not_connected", "Linear is not connected", 409)
        wanted = [(cid, [p["id"] for p in (settings.get(cid) or {}).get("projects") or []]) for cid in keys]
        wanted = [(cid, pids) for cid, pids in wanted if pids or (settings.get(cid) or {}).get("noProject")]
        if not wanted:
            return _err("no_projects", "Choose at least one project", 409)
        results = await asyncio.gather(
            *(_workspace_board(keys[cid], cid, pids, bool((settings.get(cid) or {}).get("noProject"))) for cid, pids in wanted),
            return_exceptions=True)
        states: list[dict[str, Any]] = []
        views: list[dict[str, Any]] = []
        issues: list[dict[str, Any]] = []
        cursors: dict[str, str] = {}
        errors: list[dict[str, Any]] = []
        for (cid, _), res in zip(wanted, results):
            org = (settings.get(cid) or {}).get("organization") or {}
            if isinstance(res, LinearError):
                errors.append({**res.body(), "connection": cid, "organization": org})
                continue
            if isinstance(res, BaseException):
                logger.error("linear-kanban: board for %s failed", cid, exc_info=res)
                errors.append({"ok": False, "code": "internal", "error": "Could not load this workspace", "connection": cid, "organization": org})
                continue
            states.extend({**st, "connection": cid} for st in res["states"])
            views.extend(res["views"])
            issues.extend(res["issues"])
            cursors[cid] = res["cursor"] or ""
        if not cursors:
            first = errors[0]
            status_code = 401 if first.get("code") == "invalid_key" else 502
            return web.json_response({**first, "errors": errors}, status=status_code)
        fields, view_name = linear.card_fields(views)
        projects = [p for cid, _ in wanted if cid in cursors for p in (settings.get(cid) or {}).get("projects") or []]
        result = {
            "ok": True,
            "connections": [_public(cid, settings.get(cid) or {}) for cid in keys],
            "projects": projects,
            "columns": linear.columns(states),
            "issues": issues,
            "fields": fields,
            "fieldsFrom": view_name,
            "cursors": cursors,
            "errors": errors,
        }
        if not errors:
            await asyncio.to_thread(_write_json, store.cache_path, result)
        return web.json_response(result)

    async def cached_board(request: web.Request) -> web.Response:
        """The last board that loaded fully, trimmed to today's connections and projects.

        The page shows it at once and swaps in ``/board`` when that arrives.
        """
        keys, settings = await store.load()
        snap = await asyncio.to_thread(_read_json, store.cache_path)
        if not keys or not snap.get("ok"):
            return web.json_response({"ok": True, "board": None})
        chosen = {cid: {p["id"] for p in (settings.get(cid) or {}).get("projects") or []} for cid in keys}
        loose = {cid for cid in keys if (settings.get(cid) or {}).get("noProject")}
        issues = [i for i in snap.get("issues") or []
                  if (i.get("project") or {}).get("id") in chosen.get(i.get("connection"), set())
                  or (not i.get("project") and i.get("connection") in loose)]
        columns = [c for c in snap.get("columns") or [] if not c.get("connections") or any(x in keys for x in c["connections"])]
        return web.json_response({"ok": True, "board": {
            **snap,
            "connections": [_public(cid, settings.get(cid) or {}) for cid in keys],
            "projects": [p for cid in keys for p in (settings.get(cid) or {}).get("projects") or []],
            "columns": columns,
            "issues": issues,
            "cursors": {},
            "errors": [],
        }})

    async def changes(request: web.Request) -> web.Response:
        cid = request.match_info["cid"]
        since = request.query.get("since") or ""
        if not since:
            return _err("bad_since", "since is required")
        keys, settings = await store.load()
        if cid not in keys:
            return _err("not_connected", "This workspace is not connected", 404)
        project_ids = [p["id"] for p in (settings.get(cid) or {}).get("projects") or []]
        try:
            data = (await linear.gql(keys[cid], q_changes(bool((settings.get(cid) or {}).get("noProject"))),
                                    {"projects": project_ids, "since": since}))["issues"]
        except LinearError as exc:
            return _linear_err(exc)
        cards = _cards(data["nodes"], cid)
        newest = max((c["updatedAt"] for c in cards if c.get("updatedAt")), default=since)
        # More than one page of changes: the page reloads the whole board instead.
        return web.json_response({"ok": True, "issues": cards, "cursor": newest, "reload": data["pageInfo"]["hasNextPage"]})

    async def issue(request: web.Request) -> web.Response:
        cid = request.query.get("connection") or ""
        keys, _ = await store.load()
        if cid not in keys:
            return _err("not_connected", "This workspace is not connected", 404)
        try:
            data = await linear.gql(keys[cid], Q_ISSUE, {"id": request.match_info["id"]})
        except LinearError as exc:
            return _linear_err(exc)
        if not data.get("issue"):
            return _err("not_found", "Issue not found", 404)
        detail = linear.issue_detail(data["issue"])
        detail["connection"] = cid
        return web.json_response({"ok": True, "issue": detail})

    async def move(request: web.Request) -> web.Response:
        body = await _json_body(request)
        state_id, cid = body.get("state_id"), body.get("connection")
        if not isinstance(state_id, str) or not state_id:
            return _err("bad_state", "state_id is required")
        keys, _ = await store.load()
        if not isinstance(cid, str) or cid not in keys:
            return _err("not_connected", "This workspace is not connected", 404)
        try:
            data = await linear.gql(keys[cid], M_MOVE, {"id": request.match_info["id"], "state": state_id})
        except LinearError as exc:
            return _linear_err(exc)
        result = data.get("issueUpdate") or {}
        if not result.get("success") or not result.get("issue"):
            return _err("linear", "Linear did not move the issue", 502)
        card = linear.card(result["issue"])
        card["connection"] = cid
        return web.json_response({"ok": True, "issue": card})

    async def image(request: web.Request) -> web.Response:
        url = request.query.get("url") or ""
        parsed = urlparse(url)
        if parsed.scheme != "https" or parsed.hostname != linear.UPLOADS_HOST or parsed.port not in (None, 443):
            return _err("bad_url", "Only Linear uploads are proxied", 400)
        # Upload paths start with the workspace id, which picks the key. Refuse dot
        # segments so the id read here is the one Linear sees after normalising.
        parts = unquote(parsed.path).split("/")[1:]
        if not parts or any(p in ("", ".", "..") or "\\" in p for p in parts):
            return _err("bad_url", "Only Linear uploads are proxied", 400)
        cid = parts[0]
        keys, _ = await store.load()
        if cid not in keys:
            return _err("not_connected", "This workspace is not connected", 404)
        try:
            body, ctype = await linear.fetch_image(keys[cid], url)
        except LinearError as exc:
            return _linear_err(exc)
        return web.Response(body=body, content_type=ctype, headers={
            "Cache-Control": "private, max-age=3600",
            "Content-Security-Policy": "sandbox",
            "X-Content-Type-Options": "nosniff",
        })

    async def notes_settings(request: web.Request) -> web.Response:
        doc = await asyncio.to_thread(_read_json, store.notes_path)
        return web.json_response({"ok": True, "folder": doc.get("folder") or ""})

    async def save_notes_folder(request: web.Request) -> web.Response:
        body = await _json_body(request)
        try:
            folder = await asyncio.to_thread(notes.check_folder, str(body.get("folder") or ""))
        except notes.NoteError as exc:
            return _err(exc.code, exc.message, exc.status)
        await asyncio.to_thread(_write_json, store.notes_path, {"folder": folder})
        return web.json_response({"ok": True, "folder": folder})

    async def note(request: web.Request) -> web.Response:
        doc = await asyncio.to_thread(_read_json, store.notes_path)
        root = doc.get("folder") or ""
        if not root or not os.path.isdir(root):
            return _err("no_notes_folder", "Choose your notes folder first", 409)
        try:
            found = await asyncio.to_thread(notes.read, os.path.realpath(root), request.query.get("link") or "")
        except notes.NoteError as exc:
            return _err(exc.code, exc.message, exc.status)
        return web.json_response({"ok": True, "note": found})

    def wrap(handler: Callable[[web.Request], Any], owner_op: str | None = None) -> Callable[..., Any]:
        async def inner(request: web.Request, _ctx: Any = None) -> web.Response:
            try:
                # Routes that change Linear or the saved keys are for the dashboard owner.
                # An app token carries an `app` claim and is already confined by the host.
                if owner_op and not request.get("app"):
                    gate = getattr(ctx, "require_owner", None)
                    if gate is None:
                        return _err("owner_only", "owner authorization required", 403)
                    denied = await gate(request, owner_op)
                    if denied is not None:
                        return denied
                return await handler(request)
            except Exception:  # noqa: BLE001 - never leak a traceback (or a key) to the page
                logger.exception("linear-kanban: %s failed", handler.__name__)
                return _err("internal", "Something went wrong in the Linear app", 500)
        return inner

    return [
        Route("GET", "/status", wrap(status)),
        Route("POST", "/connect", wrap(connect, "connect")),
        Route("GET", "/connections/{cid}/projects", wrap(list_projects)),
        Route("POST", "/connections/{cid}/projects", wrap(save_projects, "save_projects")),
        Route("DELETE", "/connections/{cid}", wrap(disconnect, "disconnect")),
        Route("GET", "/connections/{cid}/changes", wrap(changes)),
        Route("GET", "/board", wrap(board)),
        Route("GET", "/board/cached", wrap(cached_board)),
        Route("GET", "/issue/{id}", wrap(issue)),
        Route("POST", "/issue/{id}/move", wrap(move, "move")),
        Route("GET", "/image", wrap(image)),
        Route("GET", "/notes", wrap(notes_settings)),
        Route("POST", "/notes", wrap(save_notes_folder, "save_notes_folder")),
        # Reads a local file, so it is the dashboard owner's alone too.
        Route("GET", "/note", wrap(note, "read_note")),
    ]

"""Linear GraphQL client and the shapes the board page reads.

Every call goes to https://api.linear.app/graphql with the user's personal API key in
the ``Authorization`` header (Linear's documented form for personal keys, no
``Bearer``). The key never leaves this module: errors carry a code and a short
message, never the key or the raw request.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import Any

import aiohttp

API_URL = "https://api.linear.app/graphql"
UPLOADS_HOST = "uploads.linear.app"
IMAGE_LIMIT = 10 * 1024 * 1024
TIMEOUT = aiohttp.ClientTimeout(total=20)

# Workflow-state types in Linear's own board order.
STATE_TYPE_ORDER = {"triage": 0, "backlog": 1, "unstarted": 2, "started": 3, "completed": 4, "canceled": 5, "duplicate": 6}

# Completed and canceled issues older than this stay off the board.
CLOSED_WINDOW = "-P2W"

CARD_FIELDS = """
  id identifier title priority sortOrder url createdAt updatedAt dueDate estimate archivedAt
  state { id name type }
  team { id key }
  assignee { id name displayName }
  labels(first: 20) { nodes { id name color } }
  project { id name color }
  projectMilestone { name }
  cycle { number name }
  children(first: 100) { nodes { state { type } } }
"""


@dataclass
class LinearError(Exception):
    code: str  # invalid_key | rate_limited | network | linear
    message: str
    status: int = 502
    reset_at: int | None = None

    def body(self) -> dict[str, Any]:
        out: dict[str, Any] = {"ok": False, "code": self.code, "error": self.message}
        if self.reset_at:
            out["reset_at"] = self.reset_at
        return out


async def gql(api_key: str, query: str, variables: dict[str, Any] | None = None) -> dict[str, Any]:
    """Run one GraphQL request and return ``data``; raise :class:`LinearError` otherwise."""
    headers = {"Authorization": api_key, "Content-Type": "application/json"}
    try:
        async with aiohttp.ClientSession(timeout=TIMEOUT) as session:
            async with session.post(API_URL, json={"query": query, "variables": variables or {}}, headers=headers) as resp:
                if resp.status == 429:
                    reset = resp.headers.get("X-RateLimit-Requests-Reset")
                    raise LinearError("rate_limited", "Linear rate limit reached", 429, int(reset) if reset and reset.isdigit() else None)
                payload = await resp.json(content_type=None)
    except LinearError:
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as exc:
        raise LinearError("network", f"Could not reach Linear ({type(exc).__name__})") from None

    errors = payload.get("errors") if isinstance(payload, dict) else None
    if errors:
        first = errors[0] if isinstance(errors[0], dict) else {}
        ext = first.get("extensions") or {}
        if ext.get("code") == "AUTHENTICATION_ERROR" or ext.get("type") == "authentication error":
            raise LinearError("invalid_key", "Linear did not accept this key", 401)
        if ext.get("code") == "RATELIMITED":
            raise LinearError("rate_limited", "Linear rate limit reached", 429)
        message = ext.get("userPresentableMessage") or first.get("message") or "Linear returned an error"
        raise LinearError("linear", str(message)[:300], 502)
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, dict):
        raise LinearError("linear", "Linear returned no data", 502)
    return data


async def fetch_image(api_key: str, url: str) -> tuple[bytes, str]:
    """Download one Linear upload with the key (uploads need it). Images only, 10 MB cap."""
    headers = {"Authorization": api_key}
    try:
        async with aiohttp.ClientSession(timeout=TIMEOUT) as session:
            async with session.get(url, headers=headers, allow_redirects=False) as resp:
                if resp.status == 404:
                    raise LinearError("not_found", "Image not found", 404)
                if resp.status != 200:
                    raise LinearError("linear", f"Image request returned {resp.status}", 502)
                ctype = resp.headers.get("Content-Type", "").split(";")[0].strip().lower()
                if not ctype.startswith("image/") or ctype == "image/svg+xml":
                    raise LinearError("linear", "Not an image", 415)
                body = bytearray()
                async for chunk in resp.content.iter_chunked(64 * 1024):
                    body += chunk
                    if len(body) > IMAGE_LIMIT:
                        raise LinearError("linear", "Image is larger than 10 MB", 413)
                return bytes(body), ctype
    except LinearError:
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError) as exc:
        raise LinearError("network", f"Could not reach Linear ({type(exc).__name__})") from None


# ---------------------------------------------------------------- shapes

def initials(name: str | None) -> str:
    parts = [p for p in (name or "").replace(".", " ").split() if p]
    if not parts:
        return "?"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[-1][0]).upper()


def person(node: dict[str, Any] | None) -> dict[str, Any] | None:
    if not node:
        return None
    name = node.get("name") or node.get("displayName") or ""
    return {"id": node.get("id"), "name": name, "initials": initials(name)}


def card(node: dict[str, Any]) -> dict[str, Any]:
    children = ((node.get("children") or {}).get("nodes")) or []
    done = sum(1 for c in children if ((c.get("state") or {}).get("type")) in ("completed", "canceled"))
    cycle = node.get("cycle")
    milestone = node.get("projectMilestone")
    project = node.get("project")
    state = node.get("state") or {}
    return {
        "id": node["id"],
        "identifier": node.get("identifier"),
        "title": node.get("title") or "",
        "url": node.get("url"),
        "priority": node.get("priority") or 0,
        "sortOrder": node.get("sortOrder") or 0,
        "state": {"id": state.get("id"), "name": state.get("name"), "type": state.get("type")},
        "team": node.get("team"),
        "assignee": person(node.get("assignee")),
        "labels": [{"name": l.get("name"), "color": l.get("color")} for l in ((node.get("labels") or {}).get("nodes") or [])],
        "project": {"id": project.get("id"), "name": project.get("name"), "color": project.get("color")} if project else None,
        "milestone": milestone.get("name") if milestone else None,
        "cycle": (cycle.get("name") or f"Cycle {cycle.get('number')}") if cycle else None,
        "dueDate": node.get("dueDate"),
        "estimate": node.get("estimate"),
        "subIssues": {"done": done, "total": len(children)} if children else None,
        "createdAt": node.get("createdAt"),
        "updatedAt": node.get("updatedAt"),
        "archived": bool(node.get("archivedAt")),
    }


def columns(states: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One column per state name; teams that share a name share the column."""
    by_name: dict[str, dict[str, Any]] = {}
    for s in states:
        col = by_name.setdefault(s["name"], {"name": s["name"], "type": s["type"], "position": s["position"], "states": {}, "connections": []})
        col["states"][s["team"]["id"]] = s["id"]
        if s.get("connection") and s["connection"] not in col["connections"]:
            col["connections"].append(s["connection"])
        col["position"] = min(col["position"], s["position"])
    ordered = sorted(by_name.values(), key=lambda c: (STATE_TYPE_ORDER.get(c["type"], 9), c["position"]))
    for c in ordered:
        c.pop("position", None)
    return ordered


DEFAULT_FIELDS = {
    "id": True, "status": True, "assignee": True, "priority": True, "project": True, "labels": True,
    "milestone": False, "cycle": False, "dueDate": False, "estimate": False, "subIssues": False,
    "created": True, "updated": False,
}

_VIEW_MAP = {
    "fieldId": "id", "fieldStatus": "status", "fieldAssignee": "assignee", "fieldPriority": "priority",
    "fieldProject": "project", "fieldLabels": "labels", "fieldMilestone": "milestone", "fieldCycle": "cycle",
    "fieldDueDate": "dueDate", "fieldEstimate": "estimate", "fieldDateCreated": "created", "fieldDateUpdated": "updated",
}


def card_fields(views: list[dict[str, Any]]) -> tuple[dict[str, bool], str | None]:
    """Card fields from the first saved Linear board view, else the PRD defaults."""
    for v in views:
        prefs = v.get("viewPreferencesValues") or {}
        if prefs.get("layout") == "board":
            out = dict(DEFAULT_FIELDS)
            for src, dst in _VIEW_MAP.items():
                if isinstance(prefs.get(src), bool):
                    out[dst] = prefs[src]
            return out, v.get("name")
    return dict(DEFAULT_FIELDS), None


def issue_detail(node: dict[str, Any]) -> dict[str, Any]:
    base = card(node)
    base["description"] = node.get("description") or ""
    base["children"] = [
        {
            "id": c["id"], "identifier": c.get("identifier"), "title": c.get("title"),
            "priority": c.get("priority") or 0, "state": c.get("state"), "assignee": person(c.get("assignee")),
        }
        for c in ((node.get("children") or {}).get("nodes") or [])
    ]
    base["attachments"] = [
        {"id": a["id"], "title": a.get("title") or a.get("url"), "subtitle": a.get("subtitle"), "url": a.get("url"),
         "source": a.get("sourceType"), "createdAt": a.get("createdAt")}
        for a in ((node.get("attachments") or {}).get("nodes") or [])
    ]
    base["comments"] = [
        {"id": c["id"], "body": c.get("body") or "", "createdAt": c.get("createdAt"), "user": person(c.get("user"))}
        for c in ((node.get("comments") or {}).get("nodes") or [])
    ]
    creator = person(node.get("creator"))
    activity = [{"id": f"{node['id']}:created", "actor": creator, "text": "created the issue", "createdAt": node.get("createdAt")}]
    for h in ((node.get("history") or {}).get("nodes") or []):
        frm, to = (h.get("fromState") or {}).get("name"), (h.get("toState") or {}).get("name")
        if frm and to:
            activity.append({"id": h["id"], "actor": person(h.get("actor")), "text": f"moved the issue from {frm} to {to}", "createdAt": h.get("createdAt")})
    base["activity"] = sorted(activity, key=lambda a: a["createdAt"] or "")
    base["creator"] = creator
    return base

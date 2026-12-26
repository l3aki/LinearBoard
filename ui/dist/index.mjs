import { useAppApi, useChatLauncher } from "@kirocrew/app-sdk";
import { Badge, Btn, EmptyState, ErrorNotice, Input, MarkdownRenderer, Modal, PageHeader, SegmentedControl, Select, Skeleton } from "@kirocrew/app-sdk/ui";
import { ArrowLeft, Box, Calendar, CircleSlash, Diamond, Ellipsis, ExternalLink, Eye, EyeOff, FileText, Hexagon, Inbox, Link, ListTree, RefreshCw, Settings, SignalHigh, SignalLow, SignalMedium, UserRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
// src/api.ts
var BASE = "/api/apps/linear-kanban";
/** Choice id of the "No project" row: issues that belong to no project. */
var NO_PROJECT = "__no_project__";
/** AppApiError carries the response body as text; the backend always answers JSON. */
function failureOf(err) {
	const e = err;
	if (typeof e?.body === "string") try {
		const parsed = JSON.parse(e.body);
		if (parsed && typeof parsed === "object") return {
			...parsed,
			status: e.status
		};
	} catch {}
	return {
		error: e?.message || "Request failed",
		status: e?.status
	};
}
var q = encodeURIComponent;
/** Takes a getter so the returned object stays the same across renders. */
var linearApi = (get) => ({
	status: () => get().get(`${BASE}/status`),
	connect: (apiKey) => get().post(`${BASE}/connect`, { api_key: apiKey }),
	projects: (cid) => get().get(`${BASE}/connections/${q(cid)}/projects`),
	saveProjects: (cid, projects, noProject = false) => get().post(`${BASE}/connections/${q(cid)}/projects`, {
		projects,
		noProject
	}),
	disconnect: (cid) => get().del(`${BASE}/connections/${q(cid)}`),
	board: () => get().get(`${BASE}/board`),
	/** One Linear upload through the app's /image route (uploads need the key). */
	image: (url) => get().raw(`${BASE}/image?url=${q(url)}`).then((r) => r.blob()),
	cachedBoard: () => get().get(`${BASE}/board/cached`),
	changes: (cid, since) => get().get(`${BASE}/connections/${q(cid)}/changes?since=${q(since)}`),
	issue: (id, cid) => get().get(`${BASE}/issue/${q(id)}?connection=${q(cid)}`),
	notesFolder: () => get().get(`${BASE}/notes`),
	saveNotesFolder: (folder) => get().post(`${BASE}/notes`, { folder }),
	note: (link) => get().get(`${BASE}/note?link=${q(link)}`),
	move: (id, cid, stateId) => get().post(`${BASE}/issue/${q(id)}/move`, {
		state_id: stateId,
		connection: cid
	})
});
var orgLabel = (c) => c?.organization?.name || c?.organization?.urlKey || "Linear";
var DAY = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric"
});
var shortDate = (iso) => iso ? DAY.format(new Date(iso)) : "";
function relativeTime(iso) {
	const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1e3);
	if (s < 60) return "just now";
	if (s < 3600) return `${Math.floor(s / 60)} min ago`;
	if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
	if (s < 2592e3) return `${Math.floor(s / 86400)} d ago`;
	return shortDate(iso);
}
// src/icons.tsx
/** Linear workflow-state mark (Figma "Status icon"): a 14 px ring, filled by state type. */
function StatusIcon({ type }) {
	if (type === "canceled" || type === "duplicate") return /* @__PURE__ */ jsx("span", {
		"aria-hidden": true,
		style: {
			display: "inline-flex",
			width: 16,
			height: 20,
			alignItems: "center",
			flex: "0 0 16px"
		},
		children: /* @__PURE__ */ jsx(CircleSlash, {
			size: 16,
			style: { color: "var(--muted)" }
		})
	});
	const color = type === "started" ? "var(--warn)" : type === "completed" ? "var(--accent)" : "var(--muted)";
	return /* @__PURE__ */ jsxs("svg", {
		"aria-hidden": true,
		width: 16,
		height: 20,
		viewBox: "0 0 16 20",
		style: { flex: "0 0 16px" },
		children: [
			/* @__PURE__ */ jsx("circle", {
				cx: 8,
				cy: 10,
				r: 6,
				fill: type === "completed" ? color : "none",
				stroke: color,
				strokeWidth: 2,
				strokeDasharray: type === "backlog" ? "2 2" : void 0
			}),
			type === "started" && /* @__PURE__ */ jsx("path", {
				d: "M8 6 A4 4 0 0 1 8 14 Z",
				fill: color
			}),
			type === "completed" && /* @__PURE__ */ jsx("path", {
				d: "M5.2 10.2 L7.2 12 L10.8 8.2",
				fill: "none",
				stroke: "var(--accent-fg)",
				strokeWidth: 1.6,
				strokeLinecap: "round",
				strokeLinejoin: "round"
			})
		]
	});
}
/** lucide square-exclamation-point (not in the host's lucide-react 1.7.0), drawn inline. */
function Urgent({ size = 16 }) {
	return /* @__PURE__ */ jsxs("svg", {
		width: size,
		height: size,
		viewBox: "0 0 24 24",
		fill: "none",
		stroke: "var(--danger)",
		strokeWidth: 2,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": true,
		children: [
			/* @__PURE__ */ jsx("rect", {
				width: 18,
				height: 18,
				x: 3,
				y: 3,
				rx: 2
			}),
			/* @__PURE__ */ jsx("line", {
				x1: 12,
				x2: 12,
				y1: 8,
				y2: 12
			}),
			/* @__PURE__ */ jsx("line", {
				x1: 12,
				x2: 12.01,
				y1: 16,
				y2: 16
			})
		]
	});
}
var PRIORITY_LABEL = [
	"No priority",
	"Urgent",
	"High",
	"Medium",
	"Low"
];
/** Linear priority: 0 none, 1 urgent, 2 high, 3 medium, 4 low. */
function PriorityIcon({ priority, size = 16 }) {
	const style = { color: "var(--muted)" };
	switch (priority) {
		case 1: return /* @__PURE__ */ jsx(Urgent, { size });
		case 2: return /* @__PURE__ */ jsx(SignalHigh, {
			size,
			style,
			"aria-hidden": true
		});
		case 3: return /* @__PURE__ */ jsx(SignalMedium, {
			size,
			style,
			"aria-hidden": true
		});
		case 4: return /* @__PURE__ */ jsx(SignalLow, {
			size,
			style,
			"aria-hidden": true
		});
		default: return /* @__PURE__ */ jsx(Ellipsis, {
			size,
			style,
			"aria-hidden": true
		});
	}
}
/** GitHub's own mark (octicon mark-github), for GitHub attachments. */
function GithubMark({ size = 16 }) {
	return /* @__PURE__ */ jsx("svg", {
		width: size,
		height: size,
		viewBox: "0 0 16 16",
		fill: "var(--text)",
		"aria-hidden": true,
		children: /* @__PURE__ */ jsx("path", { d: "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" })
	});
}
// src/Card.tsx
function Avatar({ person, small }) {
	if (!person) return /* @__PURE__ */ jsx("span", {
		className: `lk-avatar is-none${small ? " is-sm" : ""}`,
		title: "Unassigned",
		children: /* @__PURE__ */ jsx(UserRound, {
			size: 14,
			"aria-hidden": true
		})
	});
	return /* @__PURE__ */ jsx("span", {
		className: `lk-avatar${small ? " is-sm" : ""}`,
		title: person.name,
		children: person.initials
	});
}
function Chip({ icon, children, danger, title }) {
	return /* @__PURE__ */ jsxs("span", {
		className: `lk-chip${danger ? " is-danger" : ""}`,
		title,
		children: [icon, children]
	});
}
var PriorityChip = ({ priority }) => /* @__PURE__ */ jsx(Chip, {
	title: PRIORITY_LABEL[priority] ?? PRIORITY_LABEL[0],
	icon: /* @__PURE__ */ jsx(PriorityIcon, { priority })
});
var ProjectChip = ({ name, color }) => /* @__PURE__ */ jsx(Chip, {
	icon: /* @__PURE__ */ jsx(Box, {
		size: 14,
		style: { color: color || "var(--muted)" },
		"aria-hidden": true
	}),
	children: name
});
var LabelChip = ({ name, color }) => /* @__PURE__ */ jsx(Chip, {
	icon: /* @__PURE__ */ jsx("span", {
		className: "lk-dot",
		style: { background: color || "var(--muted)" }
	}),
	children: name
});
var muted$1 = { color: "var(--muted)" };
var isOverdue = (due) => !!due && /* @__PURE__ */ new Date(`${due}T23:59:59`) < /* @__PURE__ */ new Date();
/** Chips shown below the title, in Linear's order, each behind its display toggle. */
function CardProperties({ issue, fields }) {
	const chips = [];
	if (fields.priority) chips.push(/* @__PURE__ */ jsx(PriorityChip, { priority: issue.priority }, "p"));
	if (fields.project && issue.project) chips.push(/* @__PURE__ */ jsx(ProjectChip, {
		name: issue.project.name,
		color: issue.project.color
	}, "pr"));
	if (fields.labels) issue.labels.forEach((l) => chips.push(/* @__PURE__ */ jsx(LabelChip, {
		name: l.name,
		color: l.color
	}, `l-${l.name}`)));
	if (fields.milestone && issue.milestone) chips.push(/* @__PURE__ */ jsx(Chip, {
		icon: /* @__PURE__ */ jsx(Diamond, {
			size: 14,
			style: muted$1,
			"aria-hidden": true
		}),
		children: issue.milestone
	}, "m"));
	if (fields.cycle && issue.cycle) chips.push(/* @__PURE__ */ jsx(Chip, {
		icon: /* @__PURE__ */ jsx(RefreshCw, {
			size: 14,
			style: muted$1,
			"aria-hidden": true
		}),
		children: issue.cycle
	}, "c"));
	if (fields.dueDate && issue.dueDate) {
		const late = isOverdue(issue.dueDate) && issue.state.type !== "completed" && issue.state.type !== "canceled";
		chips.push(/* @__PURE__ */ jsx(Chip, {
			danger: late,
			icon: /* @__PURE__ */ jsx(Calendar, {
				size: 14,
				style: late ? { color: "var(--danger-text)" } : muted$1,
				"aria-hidden": true
			}),
			children: shortDate(`${issue.dueDate}T12:00:00`)
		}, "d"));
	}
	if (fields.estimate && issue.estimate != null) chips.push(/* @__PURE__ */ jsx(Chip, {
		icon: /* @__PURE__ */ jsx(Hexagon, {
			size: 14,
			style: muted$1,
			"aria-hidden": true
		}),
		children: issue.estimate
	}, "e"));
	if (fields.subIssues && issue.subIssues) chips.push(/* @__PURE__ */ jsxs(Chip, {
		icon: /* @__PURE__ */ jsx(ListTree, {
			size: 14,
			style: muted$1,
			"aria-hidden": true
		}),
		children: [
			issue.subIssues.done,
			"/",
			issue.subIssues.total
		]
	}, "s"));
	return chips.length ? /* @__PURE__ */ jsx("div", {
		className: "lk-props",
		children: chips
	}) : null;
}
function KanbanCard({ issue, fields, ghost, onOpen, onDragStart, onDragEnd }) {
	const dates = (fields.created || fields.updated) && /* @__PURE__ */ jsxs("div", {
		className: "lk-dates",
		children: [fields.created && /* @__PURE__ */ jsxs("span", { children: ["Created ", shortDate(issue.createdAt)] }), fields.updated && /* @__PURE__ */ jsxs("span", { children: ["Updated ", shortDate(issue.updatedAt)] })]
	});
	return /* @__PURE__ */ jsxs("div", {
		className: `lk-card${ghost ? " is-ghost" : ""}`,
		role: "button",
		tabIndex: 0,
		draggable: true,
		"aria-label": `${issue.identifier} ${issue.title}`,
		onClick: () => onOpen(issue),
		onKeyDown: (e) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				onOpen(issue);
			}
		},
		onDragStart: (e) => onDragStart(issue, e),
		onDragEnd,
		children: [
			(fields.id || fields.assignee) && /* @__PURE__ */ jsxs("div", {
				className: "lk-card-top",
				children: [/* @__PURE__ */ jsx("span", {
					className: "lk-id",
					children: fields.id ? issue.identifier : ""
				}), fields.assignee && /* @__PURE__ */ jsx(Avatar, { person: issue.assignee })]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "lk-title-row",
				children: [fields.status && /* @__PURE__ */ jsx(StatusIcon, { type: issue.state.type }), /* @__PURE__ */ jsx("span", {
					className: "lk-title",
					children: issue.title
				})]
			}),
			/* @__PURE__ */ jsx(CardProperties, {
				issue,
				fields
			}),
			dates
		]
	});
}
// src/Connect.tsx
var KEY_HELP = "Create one in Linear: Settings > Security & access > Personal API keys. One key connects one workspace. Kiro keeps it in its own storage, never in chat or logs.";
/** Linear's mark, the same asset Kiro Crew's Connections page ships (pages/connections/logos/linear.svg). */
function LinearMark({ size = 40 }) {
	return /* @__PURE__ */ jsx("svg", {
		width: size,
		height: size,
		viewBox: "0 0 24 24",
		fill: "#5E6AD2",
		"aria-hidden": true,
		children: /* @__PURE__ */ jsx("path", { d: "M2.886 4.18A11.982 11.982 0 0 1 11.99 0C18.624 0 24 5.376 24 12.009c0 3.64-1.62 6.903-4.18 9.105L2.887 4.18ZM1.817 5.626l16.556 16.556c-.524.33-1.075.62-1.65.866L.951 7.277c.247-.575.537-1.126.866-1.65ZM.322 9.163l14.515 14.515c-.71.172-1.443.282-2.195.322L0 11.358a12 12 0 0 1 .322-2.195Zm-.17 4.862 9.823 9.824a12.02 12.02 0 0 1-9.824-9.824Z" })
	});
}
function NotConnected({ onConnect }) {
	return /* @__PURE__ */ jsxs("div", {
		className: "lk-center",
		children: [
			/* @__PURE__ */ jsx(LinearMark, {}),
			/* @__PURE__ */ jsx(EmptyState, {
				icon: null,
				title: "Linear is not connected",
				subtitle: "Connect your Linear workspace to see and move issues here."
			}),
			/* @__PURE__ */ jsx(Btn, {
				primary: true,
				onClick: onConnect,
				children: "Connect Linear"
			})
		]
	});
}
/** Paste one workspace's key (Figma 07, 07.1, 07.2). Mounted only while open. */
function ConnectDialog({ api, title, onClose, onConnected }) {
	const [key, setKey] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const submit = async () => {
		if (!key.trim() || busy) return;
		setBusy(true);
		setError(null);
		try {
			onConnected(await api.connect(key.trim()));
		} catch (err) {
			const f = failureOf(err);
			setError(f.code === "invalid_key" ? "Linear did not accept this key. Check that it is a personal API key and has not been revoked." : f.error || "Could not reach Linear. Try again.");
			setBusy(false);
		}
	};
	return /* @__PURE__ */ jsx(Modal, {
		open: true,
		onClose,
		title,
		maxWidth: 512,
		dismissDisabled: busy,
		footer: /* @__PURE__ */ jsxs("div", {
			className: "lk-footer",
			children: [/* @__PURE__ */ jsx(Btn, {
				onClick: onClose,
				disabled: busy,
				children: "Cancel"
			}), /* @__PURE__ */ jsx(Btn, {
				primary: true,
				onClick: submit,
				disabled: !key.trim() || busy,
				busy,
				children: busy ? "Connecting..." : "Connect"
			})]
		}),
		children: /* @__PURE__ */ jsxs("form", {
			className: "lk-dialog-body",
			onSubmit: (e) => {
				e.preventDefault();
				submit();
			},
			children: [
				/* @__PURE__ */ jsx("p", {
					className: "lk-intro",
					children: "Paste a personal API key from Linear. Kiro uses it to read your issues and move them between states."
				}),
				/* @__PURE__ */ jsxs("label", {
					className: `lk-field${error ? " is-error" : ""}`,
					children: [
						/* @__PURE__ */ jsx("span", {
							className: "lk-field-label",
							children: "Personal API key"
						}),
						/* @__PURE__ */ jsx(Input, {
							type: "password",
							autoComplete: "off",
							spellCheck: false,
							value: key,
							onChange: (e) => setKey(e.target.value),
							placeholder: "lin_api_...",
							disabled: busy,
							"aria-invalid": !!error
						}),
						/* @__PURE__ */ jsx("span", {
							className: "lk-field-help",
							children: busy ? "Checking the key with Linear..." : error || KEY_HELP
						})
					]
				}),
				busy && /* @__PURE__ */ jsx("div", {
					className: "lk-progress",
					role: "progressbar",
					"aria-label": "Checking the key"
				})
			]
		})
	});
}
function ProjectList({ available, chosen, onToggle }) {
	return /* @__PURE__ */ jsxs("div", {
		className: "lk-projects",
		children: [available.map((p) => /* @__PURE__ */ jsxs("label", {
			className: "lk-check",
			children: [/* @__PURE__ */ jsx("input", {
				type: "checkbox",
				checked: chosen.has(p.id),
				onChange: () => onToggle(p.id)
			}), p.name]
		}, p.id)), /* @__PURE__ */ jsxs("label", {
			className: "lk-check",
			children: [/* @__PURE__ */ jsx("input", {
				type: "checkbox",
				checked: chosen.has(NO_PROJECT),
				onChange: () => onToggle(NO_PROJECT)
			}), "No project"]
		})]
	});
}
var toggled = (set, id) => {
	const next = new Set(set);
	if (next.has(id)) next.delete(id);
	else next.add(id);
	return next;
};
/** Projects first chosen for a workspace: the saved ones, else all of them. */
var initialChoice = (a) => {
	const first = !a.selected.length && !a.connection.noProject;
	const ids = (first ? a.available : a.selected).map((p) => p.id);
	if (first || a.connection.noProject) ids.push(NO_PROJECT);
	return new Set(ids);
};
var projectCount = (chosen) => chosen.size - (chosen.has("__no_project__") ? 1 : 0);
var ConnectedBadge = ({ connection }) => /* @__PURE__ */ jsx("span", { children: /* @__PURE__ */ jsx(Badge, {
	variant: "ok",
	children: `Connected to ${orgLabel(connection)}`
}) });
/** Project choice right after a key is connected (Figma 08 / 08.1). Mounted only while open. */
function ChooseProjectsDialog({ api, answer, onBack, onSaved }) {
	const [chosen, setChosen] = useState(() => initialChoice(answer));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const save = async () => {
		setBusy(true);
		setError(null);
		try {
			await api.saveProjects(answer.connection.id, answer.available.filter((p) => chosen.has(p.id)), chosen.has(NO_PROJECT));
			onSaved();
		} catch (err) {
			setError(failureOf(err).error || "Could not save the projects");
			setBusy(false);
		}
	};
	const n = projectCount(chosen);
	return /* @__PURE__ */ jsx(Modal, {
		open: true,
		onClose: onBack,
		title: "Choose projects",
		maxWidth: 512,
		footer: /* @__PURE__ */ jsxs("div", {
			className: "lk-footer",
			children: [/* @__PURE__ */ jsx(Btn, {
				onClick: onBack,
				disabled: busy,
				children: "Back"
			}), /* @__PURE__ */ jsx(Btn, {
				primary: true,
				onClick: save,
				disabled: !chosen.size || busy,
				busy,
				children: n ? `Show ${n} project${n === 1 ? "" : "s"}` : "Show projects"
			})]
		}),
		children: /* @__PURE__ */ jsxs("div", {
			className: "lk-dialog-body",
			children: [
				/* @__PURE__ */ jsx(ConnectedBadge, { connection: answer.connection }),
				/* @__PURE__ */ jsx("p", {
					className: "lk-intro",
					children: "Choose the projects to show on your board. You can change this later."
				}),
				/* @__PURE__ */ jsx(ProjectList, {
					available: answer.available,
					chosen,
					onToggle: (id) => setChosen((s) => toggled(s, id))
				}),
				!chosen.size && /* @__PURE__ */ jsx("p", {
					className: "lk-error-text",
					children: "Choose at least one project."
				}),
				error && /* @__PURE__ */ jsx("p", {
					className: "lk-error-text",
					children: error
				})
			]
		})
	});
}
/** Manage every connected workspace (Figma 11, 12). Mounted only while open. */
function ConnectionDialog({ api, connections, onClose, onSaved, onDisconnected }) {
	const [answers, setAnswers] = useState({});
	const [chosen, setChosen] = useState({});
	const [errors, setErrors] = useState({});
	const [busy, setBusy] = useState(false);
	const [confirm, setConfirm] = useState(null);
	useEffect(() => {
		let live = true;
		for (const c of connections) api.projects(c.id).then((a) => {
			if (!live) return;
			setAnswers((s) => ({
				...s,
				[c.id]: a
			}));
			setChosen((s) => ({
				...s,
				[c.id]: initialChoice(a)
			}));
		}, (err) => {
			if (live) setErrors((s) => ({
				...s,
				[c.id]: failureOf(err).error || "Could not load projects"
			}));
		});
		return () => {
			live = false;
		};
	}, [api, connections]);
	const total = Object.values(chosen).reduce((n, s) => n + s.size, 0);
	const save = async () => {
		setBusy(true);
		try {
			await Promise.all(Object.entries(answers).map(([cid, a]) => api.saveProjects(cid, a.available.filter((p) => chosen[cid]?.has(p.id)), !!chosen[cid]?.has(NO_PROJECT))));
			onSaved();
		} catch (err) {
			setErrors((s) => ({
				...s,
				save: failureOf(err).error || "Could not save the projects"
			}));
			setBusy(false);
		}
	};
	const disconnect = async (c) => {
		setBusy(true);
		try {
			await api.disconnect(c.id);
			onDisconnected();
		} finally {
			setBusy(false);
		}
	};
	if (confirm) return /* @__PURE__ */ jsx(Modal, {
		open: true,
		onClose: () => setConfirm(null),
		title: `Disconnect ${orgLabel(confirm)}?`,
		maxWidth: 448,
		footer: /* @__PURE__ */ jsxs("div", {
			className: "lk-footer",
			children: [/* @__PURE__ */ jsx(Btn, {
				onClick: () => setConfirm(null),
				disabled: busy,
				children: "Cancel"
			}), /* @__PURE__ */ jsx(Btn, {
				danger: true,
				onClick: () => void disconnect(confirm),
				busy,
				disabled: busy,
				children: "Disconnect"
			})]
		}),
		children: /* @__PURE__ */ jsxs("p", {
			className: "lk-intro",
			style: { color: "var(--text)" },
			children: [
				"Kiro stops showing issues from ",
				orgLabel(confirm),
				". Your issues in Linear are not changed. The key is removed from Kiro."
			]
		})
	});
	return /* @__PURE__ */ jsx(Modal, {
		open: true,
		onClose,
		title: "Linear connection",
		maxWidth: 512,
		footer: /* @__PURE__ */ jsxs("div", {
			className: "lk-footer",
			children: [/* @__PURE__ */ jsx(Btn, {
				onClick: onClose,
				disabled: busy,
				children: "Cancel"
			}), /* @__PURE__ */ jsx(Btn, {
				primary: true,
				onClick: save,
				disabled: !total || busy || !Object.keys(answers).length,
				busy,
				children: "Save"
			})]
		}),
		children: /* @__PURE__ */ jsxs("div", {
			className: "lk-dialog-body",
			children: [
				connections.map((c) => /* @__PURE__ */ jsxs("section", {
					className: "lk-workspace",
					children: [
						/* @__PURE__ */ jsxs("div", {
							className: "lk-workspace-head",
							children: [
								/* @__PURE__ */ jsx(ConnectedBadge, { connection: c }),
								/* @__PURE__ */ jsx("span", { className: "lk-spacer" }),
								/* @__PURE__ */ jsx(Btn, {
									danger: true,
									onClick: () => setConfirm(c),
									disabled: busy,
									children: "Disconnect"
								})
							]
						}),
						/* @__PURE__ */ jsx("p", {
							className: "lk-intro",
							children: "Projects shown on your board"
						}),
						answers[c.id] ? /* @__PURE__ */ jsx(ProjectList, {
							available: answers[c.id].available,
							chosen: chosen[c.id] ?? /* @__PURE__ */ new Set(),
							onToggle: (id) => setChosen((s) => ({
								...s,
								[c.id]: toggled(s[c.id] ?? /* @__PURE__ */ new Set(), id)
							}))
						}) : !errors[c.id] && /* @__PURE__ */ jsx("p", {
							className: "lk-intro",
							children: "Loading projects..."
						}),
						errors[c.id] && /* @__PURE__ */ jsx("p", {
							className: "lk-error-text",
							children: errors[c.id]
						})
					]
				}, c.id)),
				Object.keys(answers).length > 0 && !total && /* @__PURE__ */ jsx("p", {
					className: "lk-error-text",
					children: "Choose at least one project."
				}),
				errors.save && /* @__PURE__ */ jsx("p", {
					className: "lk-error-text",
					children: errors.save
				})
			]
		})
	});
}
// src/Markdown.tsx
var UPLOAD_IMAGE = /!\[([^\]]*)\]\((https:\/\/uploads\.linear\.app\/[^\s)]+)(?:\s+"[^"]*")?\)/g;
function splitUploadImages(md) {
	const parts = [];
	let last = 0;
	for (const m of md.matchAll(UPLOAD_IMAGE)) {
		const at = m.index ?? 0;
		if (at > last) parts.push({
			kind: "md",
			text: md.slice(last, at)
		});
		parts.push({
			kind: "img",
			url: m[2],
			alt: m[1]
		});
		last = at + m[0].length;
	}
	if (last < md.length) parts.push({
		kind: "md",
		text: md.slice(last)
	});
	return parts;
}
function UploadImage({ api, url, alt }) {
	const [src, setSrc] = useState(null);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let live = true;
		let objectUrl = null;
		setSrc(null);
		setFailed(false);
		api.image(url).then((blob) => {
			objectUrl = URL.createObjectURL(blob);
			if (live) setSrc(objectUrl);
			else URL.revokeObjectURL(objectUrl);
		}, () => {
			if (live) setFailed(true);
		});
		return () => {
			live = false;
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		};
	}, [api, url]);
	if (failed) return /* @__PURE__ */ jsxs("a", {
		className: "lk-img-link",
		href: url,
		target: "_blank",
		rel: "noopener noreferrer",
		children: [alt || "Image", " (open in Linear)"]
	});
	if (!src) return /* @__PURE__ */ jsx(Skeleton, { className: "lk-img-skel" });
	return /* @__PURE__ */ jsx("img", {
		className: "lk-img",
		src,
		alt
	});
}
var WIKI_LINK = /(?<!!)\[\[([^\]\n|]+?)(?:\|([^\]\n]+))?\]\]/g;
var NOTE_HREF = "#lk-note=";
function wikiLinksToMarkdown(md) {
	return md.replace(WIKI_LINK, (_m, target, label) => {
		return `[${(label?.trim() || target.split("#")[0].split("/").pop()?.trim() || target).replace(/[[\]]/g, "")}](${NOTE_HREF}${encodeURIComponent(target.trim())})`;
	});
}
function LinearMarkdown({ api, content, onNote }) {
	const parts = useMemo(() => splitUploadImages(onNote ? wikiLinksToMarkdown(content) : content), [content, onNote]);
	const onFileOpen = onNote ? (path) => {
		if (/\.md$/i.test(path)) onNote(path);
	} : void 0;
	const onClickCapture = (e) => {
		const href = e.target.closest("a")?.getAttribute("href") || "";
		if (!onNote || !href.startsWith(NOTE_HREF)) return;
		e.preventDefault();
		e.stopPropagation();
		onNote(decodeURIComponent(href.slice(9)));
	};
	return /* @__PURE__ */ jsx("div", {
		className: "lk-md",
		onClickCapture,
		children: parts.map((p, i) => p.kind === "img" ? /* @__PURE__ */ jsx(UploadImage, {
			api,
			url: p.url,
			alt: p.alt
		}, i) : p.text.trim() ? /* @__PURE__ */ jsx(MarkdownRenderer, {
			content: p.text,
			onFileOpen
		}, i) : null)
	});
}
// src/NoteView.tsx
/** A note linked from an issue (a PRD, a TRD), read from the owner's notes folder. */
function NoteView({ api, link, back, onBack, onNote }) {
	const [note, setNote] = useState(null);
	const [error, setError] = useState(null);
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		let live = true;
		setNote(null);
		setError(null);
		api.note(link).then((r) => {
			if (live) setNote(r.note);
		}, (err) => {
			if (live) setError(failureOf(err));
		});
		return () => {
			live = false;
		};
	}, [
		api,
		link,
		attempt
	]);
	return /* @__PURE__ */ jsxs("div", {
		className: "lk-root",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "lk-issue-bar",
				children: [/* @__PURE__ */ jsxs(Btn, {
					onClick: onBack,
					children: [
						/* @__PURE__ */ jsx(ArrowLeft, {
							size: 14,
							"aria-hidden": true
						}),
						" ",
						back
					]
				}), /* @__PURE__ */ jsx("span", {
					className: "lk-crumb",
					children: note?.relative ?? link
				})]
			}),
			/* @__PURE__ */ jsx("div", {
				className: "lk-issue",
				children: /* @__PURE__ */ jsxs("div", {
					className: "lk-issue-main",
					children: [
						error?.code !== "no_notes_folder" && /* @__PURE__ */ jsx("h1", {
							className: "lk-issue-title",
							children: note?.title ?? link.split("|")[0].split("#")[0].split("/").pop()
						}),
						!note && !error && /* @__PURE__ */ jsx(Skeleton, { style: { height: 120 } }),
						error && error.code !== "no_notes_folder" && /* @__PURE__ */ jsx(ErrorNotice, {
							impact: "partial",
							title: "Could not open the note",
							message: error.error || "Try again."
						}),
						note && /* @__PURE__ */ jsx(LinearMarkdown, {
							api,
							content: note.content,
							onNote
						})
					]
				})
			}),
			error?.code === "no_notes_folder" && /* @__PURE__ */ jsx(NotesFolderDialog, {
				api,
				onClose: onBack,
				onSaved: () => setAttempt((n) => n + 1)
			})
		]
	});
}
function NotesFolderDialog({ api, onClose, onSaved }) {
	const [folder, setFolder] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const save = async () => {
		setBusy(true);
		setError(null);
		try {
			await api.saveNotesFolder(folder.trim());
			onSaved();
		} catch (err) {
			setError(failureOf(err).error || "Could not save the folder");
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ jsx(Modal, {
		open: true,
		onClose,
		title: "Choose your notes folder",
		maxWidth: 512,
		dismissDisabled: busy,
		footer: /* @__PURE__ */ jsxs("div", {
			className: "lk-footer",
			children: [/* @__PURE__ */ jsx(Btn, {
				onClick: onClose,
				disabled: busy,
				children: "Cancel"
			}), /* @__PURE__ */ jsx(Btn, {
				primary: true,
				onClick: () => void save(),
				disabled: !folder.trim() || busy,
				busy,
				children: "Open note"
			})]
		}),
		children: /* @__PURE__ */ jsxs("div", {
			className: "lk-dialog-body",
			children: [/* @__PURE__ */ jsx("p", {
				className: "lk-intro",
				children: "Links like [[Specs/PRD]] in an issue point to Markdown notes, for example in an Obsidian vault. Enter the full path of that folder. Only .md files inside it are opened."
			}), /* @__PURE__ */ jsxs("div", {
				className: `lk-field${error ? " is-error" : ""}`,
				children: [
					/* @__PURE__ */ jsx("label", {
						className: "lk-field-label",
						htmlFor: "lk-notes-folder",
						children: "Notes folder"
					}),
					/* @__PURE__ */ jsx(Input, {
						id: "lk-notes-folder",
						value: folder,
						onChange: (e) => setFolder(e.target.value),
						placeholder: "/Users/you/Documents/Vault",
						onKeyDown: (e) => {
							if (e.key === "Enter" && folder.trim()) save();
						}
					}),
					error && /* @__PURE__ */ jsx("span", {
						className: "lk-field-help",
						children: error
					})
				]
			})]
		})
	});
}
// src/StartSession.tsx
var FOLDER_KEY = "linear-kanban:chat-folders";
var readMap = () => {
	try {
		return JSON.parse(window.localStorage.getItem(FOLDER_KEY) || "{}");
	} catch {
		return {};
	}
};
var remember = (projectId, folderId) => {
	try {
		window.localStorage.setItem(FOLDER_KEY, JSON.stringify({
			...readMap(),
			[projectId]: folderId
		}));
	} catch {}
};
var norm = (s) => (s || "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The folder this issue belongs to: the one chosen before for its project, else the
*  folder named like its project, else the one named like its workspace. */
function folderFor(folders, issue, workspace) {
	const saved = issue.project ? readMap()[issue.project.id] : void 0;
	const byId = folders.find((f) => f.id === saved);
	if (byId) return byId;
	for (const name of [issue.project?.name, workspace]) {
		const n = norm(name);
		const hit = n && folders.find((f) => norm(f.name) === n);
		if (hit) return hit;
	}
}
function sessionPrompt(issue, description) {
	const task = issue.state.type === "completed" || issue.state.type === "canceled" ? `This issue is ${issue.state.name}. Summarize it: what it was about, what was decided and what was done. Do not change any code.` : `This issue is in ${issue.state.name}. Start working on it: read it, find the code it touches, and do the work it describes.`;
	const lines = [`Linear issue ${issue.identifier}: ${issue.title}`, issue.url];
	if (issue.project?.name) lines.push(`Project: ${issue.project.name}`);
	lines.push("", task);
	if (description.trim()) lines.push("", "Description:", description.trim());
	return lines.join("\n");
}
function StartSessionButton({ issue, description, workspace }) {
	const app = useAppApi();
	const { openChat } = useChatLauncher();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const [choose, setChoose] = useState(null);
	const [picked, setPicked] = useState("");
	const start = async (folder) => {
		setBusy(true);
		setError(null);
		try {
			const slot = await app.post("/api/chat/slots", {
				folder_id: folder.id,
				title: `${issue.identifier} ${issue.title}`
			});
			if (issue.project) remember(issue.project.id, folder.id);
			setChoose(null);
			openChat({
				slotKey: slot.key,
				message: sessionPrompt(issue, description ?? ""),
				autoSend: false
			});
		} catch (err) {
			setError(failureOf(err).error || "Could not start the session");
		} finally {
			setBusy(false);
		}
	};
	const onClick = async () => {
		setBusy(true);
		setError(null);
		let folders;
		try {
			folders = await app.get("/api/chat/folders");
		} catch (err) {
			setBusy(false);
			setError(failureOf(err).error || "Could not read your chat folders");
			return;
		}
		setBusy(false);
		const folder = folderFor(folders, issue, workspace);
		if (folder) {
			start(folder);
			return;
		}
		setPicked(folders[0]?.id ?? "");
		setChoose(folders);
	};
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		/* @__PURE__ */ jsx(Btn, {
			onClick: () => void onClick(),
			disabled: description === null || busy,
			busy: busy && !choose,
			children: "Start session"
		}),
		error && !choose && /* @__PURE__ */ jsx("div", {
			className: "lk-toast",
			role: "status",
			children: /* @__PURE__ */ jsx(ErrorNotice, {
				impact: "partial",
				title: "Could not start the session",
				message: error,
				onDismiss: () => setError(null)
			})
		}),
		choose && /* @__PURE__ */ jsx(Modal, {
			open: true,
			onClose: () => setChoose(null),
			title: "Choose a folder",
			maxWidth: 448,
			dismissDisabled: busy,
			footer: /* @__PURE__ */ jsxs("div", {
				className: "lk-footer",
				children: [/* @__PURE__ */ jsx(Btn, {
					onClick: () => setChoose(null),
					disabled: busy,
					children: "Cancel"
				}), /* @__PURE__ */ jsx(Btn, {
					primary: true,
					disabled: !picked || busy,
					busy,
					onClick: () => {
						const f = choose.find((x) => x.id === picked);
						if (f) start(f);
					},
					children: "Start session"
				})]
			}),
			children: /* @__PURE__ */ jsxs("div", {
				className: "lk-dialog-body",
				children: [
					/* @__PURE__ */ jsx("p", {
						className: "lk-intro",
						children: `No chat folder matches ${issue.project?.name ?? workspace}. The session opens in the folder you choose and works in its project. Kiro remembers the choice for this project.`
					}),
					choose.length ? /* @__PURE__ */ jsx(Select, {
						"aria-label": "Folder",
						options: choose.map((f) => f.id),
						optionLabels: choose.map((f) => f.name),
						value: picked,
						onChange: setPicked
					}) : /* @__PURE__ */ jsx("p", {
						className: "lk-error-text",
						children: "You have no chat folders. Create one in the chat sidebar first."
					}),
					error && /* @__PURE__ */ jsx("p", {
						className: "lk-error-text",
						children: error
					})
				]
			})
		})
	] });
}
// src/IssueView.tsx
var muted = { color: "var(--muted)" };
function Prop({ label, children }) {
	return /* @__PURE__ */ jsxs("div", {
		className: "lk-prop",
		children: [/* @__PURE__ */ jsx("span", {
			className: "lk-prop-label",
			children: label
		}), /* @__PURE__ */ jsx("div", {
			className: "lk-prop-value",
			children
		})]
	});
}
function attachmentIcon(source, url) {
	if (source === "github" || /github\.com/.test(url)) return /* @__PURE__ */ jsx(GithubMark, {});
	if (/\.(png|jpe?g|gif|webp|pdf|zip)(\?|$)/i.test(url) || /uploads\.linear\.app/.test(url)) return /* @__PURE__ */ jsx(FileText, {
		size: 16,
		style: muted,
		"aria-hidden": true
	});
	return /* @__PURE__ */ jsx(Link, {
		size: 16,
		style: muted,
		"aria-hidden": true
	});
}
function IssueView({ api, card, workspace, onBack }) {
	const [issue, setIssue] = useState(null);
	const [error, setError] = useState(null);
	useEffect(() => {
		let live = true;
		setIssue(null);
		setError(null);
		api.issue(card.id, card.connection).then((r) => {
			if (live) setIssue(r.issue);
		}, (err) => {
			if (live) setError(failureOf(err).error || "Could not load the issue");
		});
		return () => {
			live = false;
		};
	}, [
		api,
		card.id,
		card.connection,
		card.updatedAt
	]);
	const shown = issue ?? card;
	const [notes, setNotes] = useState([]);
	const openNote = useCallback((link) => setNotes((n) => [...n, link]), []);
	useEffect(() => {
		setNotes([]);
	}, [card.id]);
	if (notes.length) {
		const back = notes.length > 1 ? "Back" : shown.identifier;
		return /* @__PURE__ */ jsx(NoteView, {
			api,
			link: notes[notes.length - 1],
			back,
			onBack: () => setNotes((n) => n.slice(0, -1)),
			onNote: openNote
		});
	}
	const done = issue?.children.filter((c) => c.state.type === "completed" || c.state.type === "canceled").length ?? 0;
	return /* @__PURE__ */ jsxs("div", {
		className: "lk-root",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "lk-issue-bar",
			children: [
				/* @__PURE__ */ jsxs(Btn, {
					onClick: onBack,
					children: [/* @__PURE__ */ jsx(ArrowLeft, {
						size: 14,
						"aria-hidden": true
					}), " Board"]
				}),
				/* @__PURE__ */ jsxs("span", {
					className: "lk-crumb",
					children: [shown.project?.name ? `${shown.project.name} / ` : "", shown.identifier]
				}),
				/* @__PURE__ */ jsx("span", { className: "lk-spacer" }),
				/* @__PURE__ */ jsx(StartSessionButton, {
					issue: shown,
					description: issue ? issue.description : null,
					workspace
				}),
				/* @__PURE__ */ jsxs(Btn, {
					primary: true,
					onClick: () => window.open(shown.url, "_blank", "noopener,noreferrer"),
					children: ["Open in Linear ", /* @__PURE__ */ jsx(ExternalLink, {
						size: 14,
						"aria-hidden": true
					})]
				})
			]
		}), /* @__PURE__ */ jsxs("div", {
			className: "lk-issue",
			children: [/* @__PURE__ */ jsxs("div", {
				className: "lk-issue-main",
				children: [
					/* @__PURE__ */ jsx("h1", {
						className: "lk-issue-title",
						children: shown.title
					}),
					error && /* @__PURE__ */ jsx(ErrorNotice, {
						title: "Could not load the issue",
						message: error,
						impact: "partial"
					}),
					!issue && !error && /* @__PURE__ */ jsx(Skeleton, { style: { height: 120 } }),
					issue?.description && /* @__PURE__ */ jsx("div", {
						className: "lk-section",
						children: /* @__PURE__ */ jsx(LinearMarkdown, {
							api,
							content: issue.description,
							onNote: openNote
						})
					}),
					issue && issue.children.length > 0 && /* @__PURE__ */ jsxs("section", {
						className: "lk-section",
						children: [/* @__PURE__ */ jsxs("div", {
							className: "lk-section-head",
							children: [/* @__PURE__ */ jsx("span", {
								className: "lk-section-title",
								children: "Sub-issues"
							}), /* @__PURE__ */ jsxs("span", {
								className: "lk-section-count",
								children: [
									done,
									"/",
									issue.children.length
								]
							})]
						}), /* @__PURE__ */ jsx("div", {
							className: "lk-list",
							children: issue.children.map((c) => /* @__PURE__ */ jsxs("div", {
								className: "lk-row",
								children: [
									/* @__PURE__ */ jsx(StatusIcon, { type: c.state.type }),
									/* @__PURE__ */ jsx("span", {
										className: "lk-id",
										children: c.identifier
									}),
									/* @__PURE__ */ jsx("span", {
										className: "lk-row-title",
										children: c.title
									}),
									/* @__PURE__ */ jsx(PriorityChip, { priority: c.priority }),
									/* @__PURE__ */ jsx(Avatar, { person: c.assignee })
								]
							}, c.id))
						})]
					}),
					issue && issue.attachments.length > 0 && /* @__PURE__ */ jsxs("section", {
						className: "lk-section",
						children: [/* @__PURE__ */ jsxs("div", {
							className: "lk-section-head",
							children: [/* @__PURE__ */ jsx("span", {
								className: "lk-section-title",
								children: "Attachments"
							}), /* @__PURE__ */ jsx("span", {
								className: "lk-section-count",
								children: issue.attachments.length
							})]
						}), /* @__PURE__ */ jsx("div", {
							className: "lk-list",
							children: issue.attachments.map((a) => /* @__PURE__ */ jsxs("a", {
								className: "lk-row is-att",
								href: /^https?:\/\//.test(a.url) ? a.url : void 0,
								target: "_blank",
								rel: "noopener noreferrer",
								children: [attachmentIcon(a.source, a.url), /* @__PURE__ */ jsxs("span", {
									className: "lk-texts",
									children: [/* @__PURE__ */ jsx("span", {
										className: "lk-row-title",
										children: a.title
									}), /* @__PURE__ */ jsx("span", {
										className: "lk-row-meta",
										children: [a.subtitle, relativeTime(a.createdAt)].filter(Boolean).join(" · ")
									})]
								})]
							}, a.id))
						})]
					}),
					issue && /* @__PURE__ */ jsxs(Fragment, { children: [
						/* @__PURE__ */ jsx("div", { className: "lk-sep" }),
						/* @__PURE__ */ jsx("span", {
							className: "lk-section-title",
							children: "Activity"
						}),
						/* @__PURE__ */ jsx("div", {
							className: "lk-activity",
							children: issue.activity.map((a) => /* @__PURE__ */ jsxs("div", {
								className: "lk-act",
								children: [
									/* @__PURE__ */ jsx(Avatar, {
										person: a.actor,
										small: true
									}),
									/* @__PURE__ */ jsxs("span", { children: [
										a.actor?.name ?? "Someone",
										" ",
										a.text
									] }),
									/* @__PURE__ */ jsx("span", { children: relativeTime(a.createdAt) })
								]
							}, a.id))
						}),
						issue.comments.map((c) => /* @__PURE__ */ jsxs("div", {
							className: "lk-comment",
							children: [/* @__PURE__ */ jsxs("div", {
								className: "lk-comment-head",
								children: [
									/* @__PURE__ */ jsx(Avatar, { person: c.user }),
									/* @__PURE__ */ jsx("span", {
										className: "lk-author",
										children: c.user?.name ?? "Someone"
									}),
									/* @__PURE__ */ jsx("span", {
										className: "lk-time",
										children: relativeTime(c.createdAt)
									})
								]
							}), /* @__PURE__ */ jsx(LinearMarkdown, {
								api,
								content: c.body,
								onNote: openNote
							})]
						}, c.id))
					] })
				]
			}), /* @__PURE__ */ jsxs("aside", {
				className: "lk-side",
				"aria-label": "Properties",
				children: [
					/* @__PURE__ */ jsx("span", {
						className: "lk-side-head",
						children: "Properties"
					}),
					/* @__PURE__ */ jsxs(Prop, {
						label: "Status",
						children: [/* @__PURE__ */ jsx(StatusIcon, { type: shown.state.type }), shown.state.name]
					}),
					/* @__PURE__ */ jsxs(Prop, {
						label: "Priority",
						children: [/* @__PURE__ */ jsx(PriorityIcon, { priority: shown.priority }), PRIORITY_LABEL[shown.priority] ?? PRIORITY_LABEL[0]]
					}),
					/* @__PURE__ */ jsxs(Prop, {
						label: "Assignee",
						children: [/* @__PURE__ */ jsx(Avatar, { person: shown.assignee }), shown.assignee?.name ?? "Unassigned"]
					}),
					shown.labels.length > 0 && /* @__PURE__ */ jsx(Prop, {
						label: "Labels",
						children: shown.labels.map((l) => /* @__PURE__ */ jsx(LabelChip, {
							name: l.name,
							color: l.color
						}, l.name))
					}),
					shown.project && /* @__PURE__ */ jsx(Prop, {
						label: "Project",
						children: /* @__PURE__ */ jsx(ProjectChip, {
							name: shown.project.name,
							color: shown.project.color
						})
					}),
					shown.milestone && /* @__PURE__ */ jsx(Prop, {
						label: "Milestone",
						children: /* @__PURE__ */ jsx(Chip, {
							icon: /* @__PURE__ */ jsx(Diamond, {
								size: 14,
								style: muted,
								"aria-hidden": true
							}),
							children: shown.milestone
						})
					}),
					shown.cycle && /* @__PURE__ */ jsx(Prop, {
						label: "Cycle",
						children: /* @__PURE__ */ jsx(Chip, {
							icon: /* @__PURE__ */ jsx(RefreshCw, {
								size: 14,
								style: muted,
								"aria-hidden": true
							}),
							children: shown.cycle
						})
					}),
					shown.dueDate && /* @__PURE__ */ jsx(Prop, {
						label: "Due date",
						children: /* @__PURE__ */ jsx(Chip, {
							icon: /* @__PURE__ */ jsx(Calendar, {
								size: 14,
								style: muted,
								"aria-hidden": true
							}),
							children: shortDate(`${shown.dueDate}T12:00:00`)
						})
					}),
					shown.estimate != null && /* @__PURE__ */ jsx(Prop, {
						label: "Estimate",
						children: /* @__PURE__ */ jsx(Chip, {
							icon: /* @__PURE__ */ jsx(Hexagon, {
								size: 14,
								style: muted,
								"aria-hidden": true
							}),
							children: shown.estimate
						})
					}),
					issue && issue.children.length > 0 && /* @__PURE__ */ jsx(Prop, {
						label: "Sub-issues",
						children: /* @__PURE__ */ jsxs(Chip, {
							icon: /* @__PURE__ */ jsx(ListTree, {
								size: 14,
								style: muted,
								"aria-hidden": true
							}),
							children: [
								done,
								"/",
								issue.children.length
							]
						})
					}),
					/* @__PURE__ */ jsx(Prop, {
						label: "Created",
						children: shortDate(shown.createdAt)
					}),
					/* @__PURE__ */ jsx(Prop, {
						label: "Updated",
						children: shortDate(shown.updatedAt)
					})
				]
			})]
		})]
	});
}
// src/styles.ts
var CSS = `
.lk-root { display:flex; flex-direction:column; flex:1; min-height:0; }
.lk-body { display:flex; flex-direction:column; gap:12px; padding:0 24px 16px; flex:1; min-height:0; }
.lk-filters { display:flex; align-items:center; gap:8px; }
.lk-spacer { flex:1; }
.lk-board { display:flex; gap:12px; align-items:flex-start; overflow-x:auto; overflow-y:hidden; flex:1; min-height:0; padding-bottom:8px; }
.lk-col { flex:0 0 356px; width:356px; max-height:100%; display:flex; flex-direction:column; gap:8px; padding:8px; border-radius:var(--radius-lg); background:var(--panel); box-sizing:border-box; }
.lk-col.is-drop { background:var(--accent-subtle); box-shadow:inset 0 0 0 1px var(--accent); }
.lk-col-head { display:flex; align-items:center; gap:8px; padding:4px; }
.lk-col-name { font-size:13px; line-height:20px; font-weight:500; color:var(--text); }
.lk-col-count { font-size:12px; line-height:16px; color:var(--muted); }
.lk-col-hide { width:24px; height:24px; display:inline-flex; align-items:center; justify-content:center; padding:0; border:0; border-radius:var(--radius-lg); background:none; color:var(--muted); cursor:pointer; opacity:0; }
.lk-col-hide:hover { background:var(--bg-hover); color:var(--text); }
.lk-col-hide:focus-visible { outline:2px solid var(--ring); outline-offset:2px; }
.lk-col-head:hover .lk-col-hide, .lk-col-hide:focus-visible { opacity:1; }
.lk-hidden-list { display:flex; flex-direction:column; gap:4px; }
.lk-hidden-row { display:flex; align-items:center; gap:8px; padding:8px; border:0; border-radius:var(--radius-lg); background:none; color:var(--muted); cursor:pointer; text-align:left; font:inherit; }
.lk-hidden-row:hover { background:var(--bg-hover); color:var(--text); }
.lk-hidden-row:focus-visible { outline:2px solid var(--ring); outline-offset:2px; }
.lk-cards { display:flex; flex-direction:column; gap:8px; overflow-y:auto; overflow-x:hidden; min-height:40px; }
.lk-card { width:100%; max-width:340px; flex-shrink:0; box-sizing:border-box; display:flex; flex-direction:column; gap:8px; padding:12px; border-radius:var(--radius-lg); background:var(--card); border:1px solid var(--border); cursor:pointer; text-align:left; }
.lk-card:hover { border-color:var(--border-hover); }
.lk-card:focus-visible { outline:2px solid var(--ring); outline-offset:2px; }
.lk-card.is-dragging { border-color:var(--accent); box-shadow:var(--shadow-lg); }
.lk-card.is-ghost { opacity:.4; }
.lk-card-top { display:flex; align-items:center; justify-content:space-between; min-height:24px; }
.lk-id { font-family:var(--mono); font-size:11px; line-height:16px; color:var(--muted); }
.lk-title-row { display:flex; align-items:flex-start; gap:8px; }
.lk-title { font-size:13px; line-height:20px; font-weight:500; color:var(--text); flex:1; min-width:0; overflow-wrap:anywhere; }
.lk-props { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.lk-chip { display:inline-flex; align-items:center; gap:4px; padding:2px 6px; border-radius:999px; background:var(--bg-elevated); border:1px solid var(--border); font-size:11px; line-height:16px; font-weight:700; color:var(--muted); white-space:nowrap; }
.lk-chip.is-danger { border-color:var(--danger); color:var(--danger-text); }
.lk-dot { width:8px; height:8px; border-radius:999px; flex:0 0 8px; }
.lk-dates { display:flex; gap:12px; font-size:11px; line-height:16px; color:var(--muted); }
.lk-avatar { width:24px; height:24px; flex:0 0 24px; border-radius:999px; background:var(--accent-subtle); color:var(--accent); font-size:11px; line-height:16px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; }
.lk-avatar.is-sm { width:20px; height:20px; flex-basis:20px; }
.lk-avatar.is-none { background:transparent; border:1px dashed var(--border-strong); color:var(--muted); }
.lk-center { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; }
.lk-toast { position:fixed; left:50%; bottom:32px; transform:translateX(-50%); width:384px; z-index:50; }
.lk-skel { height:128px; width:100%; flex-shrink:0; border-radius:var(--radius-lg); }
.lk-icon-btn { width:24px; height:24px; display:inline-flex; align-items:center; justify-content:center; padding:0; border:0; border-radius:var(--radius-lg); background:none; color:var(--muted); cursor:pointer; }
.lk-icon-btn:hover { background:var(--bg-hover); color:var(--text); }
.lk-icon-btn:focus-visible { outline:2px solid var(--ring); outline-offset:2px; }
.lk-sync { background:none; border:0; padding:0; cursor:pointer; }

/* Issue view */
.lk-issue-bar { display:flex; align-items:center; gap:12px; padding:16px 24px 0; }
.lk-crumb { font-size:13px; line-height:20px; color:var(--muted); }
.lk-issue { display:flex; gap:24px; align-items:flex-start; padding:12px 24px 24px; flex:1; min-height:0; }
.lk-issue-main { flex:1; min-width:0; display:flex; flex-direction:column; gap:16px; overflow-y:auto; max-height:100%; padding-right:4px; }
.lk-img { display:block; max-width:100%; height:auto; border-radius:var(--radius-lg); }
.lk-img-skel { height:160px; width:100%; border-radius:var(--radius-lg); }
.lk-img-link { font-size:13px; line-height:20px; color:var(--accent); }
.lk-issue-title { font-size:24px; line-height:32px; font-weight:700; color:var(--text-strong); margin:0; }
.lk-section { display:flex; flex-direction:column; gap:8px; }
.lk-section-head { display:flex; align-items:center; gap:8px; }
.lk-section-title { font-size:13px; line-height:20px; font-weight:500; color:var(--text-strong); }
.lk-section-count { font-size:12px; line-height:16px; color:var(--muted); }
.lk-list { display:flex; flex-direction:column; border:1px solid var(--border); border-radius:var(--radius-lg); overflow:hidden; }
.lk-list > * + * { border-top:1px solid var(--border); }
.lk-row { display:flex; align-items:center; gap:8px; padding:8px 12px; color:inherit; text-decoration:none; }
a.lk-row:hover { background:var(--bg-hover); }
.lk-row.is-att { gap:12px; }
.lk-row-title { font-size:13px; line-height:20px; color:var(--text); flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.lk-row-meta { font-size:12px; line-height:16px; color:var(--muted); }
.lk-texts { display:flex; flex-direction:column; flex:1; min-width:0; }
.lk-sep { height:1px; background:var(--border); flex:0 0 1px; }
.lk-activity { display:flex; flex-direction:column; gap:8px; }
.lk-act { display:flex; align-items:center; gap:8px; font-size:12px; line-height:16px; color:var(--muted); }
.lk-comment { display:flex; flex-direction:column; gap:12px; padding:16px; border-radius:var(--radius-lg); background:var(--card); border:1px solid var(--border); }
.lk-comment-head { display:flex; align-items:center; gap:8px; }
.lk-author { font-size:13px; line-height:20px; font-weight:500; color:var(--text-strong); }
.lk-time { font-size:12px; line-height:16px; color:var(--muted); }
.lk-side { flex:0 0 320px; width:320px; box-sizing:border-box; display:flex; flex-direction:column; gap:12px; padding:16px; border-radius:var(--radius-lg); background:var(--panel); }
.lk-side-head { font-size:12px; line-height:16px; font-weight:500; color:var(--muted); }
.lk-prop { display:flex; align-items:flex-start; gap:8px; min-height:24px; }
.lk-prop-label { flex:0 0 80px; font-size:12px; line-height:20px; color:var(--muted); }
.lk-prop-value { flex:1; min-width:0; display:flex; flex-wrap:wrap; align-items:center; gap:6px; font-size:13px; line-height:20px; color:var(--text); }

/* Dialogs */
.lk-dialog-body { display:flex; flex-direction:column; gap:16px; }
.lk-intro { font-size:13px; line-height:20px; color:var(--muted); margin:0; }
.lk-field { display:flex; flex-direction:column; gap:6px; }
.lk-field-label { font-size:14px; line-height:20px; font-weight:500; color:var(--text); }
.lk-field-help { font-size:12px; line-height:16px; color:var(--muted); }
.lk-field.is-error .lk-field-help { color:var(--danger-text); }
.lk-projects { display:flex; flex-direction:column; gap:4px; }
.lk-workspace { display:flex; flex-direction:column; gap:8px; }
.lk-workspace + .lk-workspace { border-top:1px solid var(--border); padding-top:16px; }
.lk-workspace-head { display:flex; align-items:center; gap:8px; }
.lk-notices { display:flex; flex-direction:column; gap:8px; }
.lk-check { display:flex; align-items:center; gap:8px; padding:8px 0; font-size:13px; line-height:20px; color:var(--text); cursor:pointer; }
.lk-check input { width:16px; height:16px; accent-color:var(--accent); margin:0; }
.lk-error-text { font-size:13px; line-height:20px; color:var(--danger-text); margin:0; }
.lk-footer { display:flex; align-items:center; gap:8px; justify-content:flex-end; width:100%; }
.lk-progress { height:4px; border-radius:999px; background:var(--border); overflow:hidden; position:relative; }
.lk-progress::after { content:''; position:absolute; inset:0 auto 0 0; width:25%; border-radius:999px; background:var(--accent); animation:lk-slide 1.2s ease-in-out infinite; }
@keyframes lk-slide { from { left:-25%; } to { left:100%; } }
@media (prefers-reduced-motion: reduce) { .lk-progress::after { animation:none; } }
`;
// src/index.tsx
var POLL_MS = 15e3;
var PICK_KEY = "linear-kanban:workspace";
var readPick = () => {
	try {
		return window.localStorage.getItem(PICK_KEY);
	} catch {
		return null;
	}
};
var savePick = (id) => {
	try {
		window.localStorage.setItem(PICK_KEY, id);
	} catch {}
};
var HIDDEN_KEY = "linear-kanban:hidden-columns";
var readHidden = () => {
	try {
		return JSON.parse(window.localStorage.getItem(HIDDEN_KEY) || "{}");
	} catch {
		return {};
	}
};
var saveHidden = (h) => {
	try {
		window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(h));
	} catch {}
};
function useStyles() {
	useEffect(() => {
		const el = document.createElement("style");
		el.dataset.app = "linear-kanban";
		el.textContent = CSS;
		document.head.appendChild(el);
		return () => el.remove();
	}, []);
}
var lastStatus = null;
var lastBoard = null;
/** `https://linear.app/<workspace>/issue/<ID>/...` from the page's ?url=, else null. */
function linkedIssue(search) {
	const raw = new URLSearchParams(search).get("url");
	if (!raw) return null;
	try {
		const u = new URL(raw);
		const m = u.hostname === "linear.app" && u.pathname.match(/^\/([^/]+)\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)(?:\/|$)/);
		return m ? {
			workspace: m[1],
			identifier: m[2].toUpperCase()
		} : null;
	} catch {
		return null;
	}
}
var openExternal = (url) => window.open(url, "_blank", "noopener,noreferrer");
var subtitle = (connections) => `Issues from ${connections.map(orgLabel).join(", ") || "Linear"}, by workflow state`;
function LinearKanban() {
	useStyles();
	const appApi = useAppApi();
	const appRef = useRef(appApi);
	appRef.current = appApi;
	const api = useMemo(() => linearApi(() => appRef.current), []);
	const [status, setStatus] = useState(lastStatus);
	const [dialog, setDialog] = useState(null);
	const [board, setBoard] = useState(lastBoard);
	const [boardError, setBoardError] = useState(null);
	const [sync, setSync] = useState("syncing");
	const [picked, setPickedState] = useState(readPick);
	const setPicked = (id) => {
		setPickedState(id);
		savePick(id);
	};
	const [open, setOpen] = useState(null);
	const [dragging, setDragging] = useState(null);
	const [dropCol, setDropCol] = useState(null);
	const [toast, setToast] = useState(null);
	const [hidden, setHiddenState] = useState(readHidden);
	const setColumnHidden = (cid, name, hide) => setHiddenState((h) => {
		const rest = (h[cid] ?? []).filter((n) => n !== name);
		const next = {
			...h,
			[cid]: hide ? [...rest, name] : rest
		};
		saveHidden(next);
		return next;
	});
	const cursors = useRef({});
	const loadStatus = useCallback(async () => {
		try {
			const s = await api.status();
			setStatus(s);
			const pending = s.connections.find((c) => !c.projects.length);
			if (pending && s.connections.every((c) => !c.projects.length)) setDialog({
				kind: "projects",
				answer: await api.projects(pending.id)
			});
		} catch (err) {
			setStatus({ connections: [] });
			setBoardError(failureOf(err));
		}
	}, [api]);
	const loadBoard = useCallback(async () => {
		setSync("syncing");
		try {
			const b = await api.board();
			setBoard(b);
			setBoardError(null);
			const now = (/* @__PURE__ */ new Date()).toISOString();
			cursors.current = Object.fromEntries(Object.entries(b.cursors).map(([cid, c]) => [cid, c || now]));
			setSync(b.errors.length ? "failed" : "synced");
		} catch (err) {
			setBoardError(failureOf(err));
			setSync("failed");
		}
	}, [api]);
	useEffect(() => {
		loadStatus();
	}, [loadStatus]);
	const [linked] = useState(() => linkedIssue(window.location.search));
	useEffect(() => {
		if (!linked) return;
		const u = new URL(window.location.href);
		u.searchParams.delete("url");
		window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
	}, [linked]);
	useEffect(() => {
		if (lastBoard) return;
		api.cachedBoard().then((r) => {
			if (r.board) setBoard((b) => b ?? r.board);
		}).catch(() => {});
	}, [api]);
	useEffect(() => {
		lastStatus = status;
	}, [status]);
	useEffect(() => {
		lastBoard = board;
	}, [board]);
	const connections = status?.connections ?? [];
	const linkHandled = useRef(false);
	useEffect(() => {
		if (!linked || !status || linkHandled.current) return;
		linkHandled.current = true;
		const conn = status.connections.find((c) => c.organization?.urlKey === linked.workspace);
		if (!conn) {
			setToast({
				title: `Could not open ${linked.identifier}`,
				message: `The Linear workspace "${linked.workspace}" is not connected. Add it with Add workspace, or open the link in your browser.`
			});
			return;
		}
		api.issue(linked.identifier, conn.id).then((r) => setOpen(r.issue), (err) => setToast({
			title: `Could not open ${linked.identifier}`,
			message: failureOf(err).error || "Try again."
		}));
	}, [
		linked,
		status,
		api
	]);
	const ready = connections.some((c) => c.projects.length > 0);
	const statusKey = connections.map((c) => `${c.id}:${c.projects.map((p) => p.id).join(",")}`).join("|");
	useEffect(() => {
		if (ready) loadBoard();
	}, [
		ready,
		statusKey,
		loadBoard
	]);
	const poll = useCallback(async () => {
		if (document.visibilityState !== "visible") return;
		const entries = Object.entries(cursors.current);
		if (!entries.length) return;
		const results = await Promise.allSettled(entries.map(([cid, since]) => api.changes(cid, since).then((c) => [cid, c])));
		let failed = false;
		const changed = [];
		for (const r of results) {
			if (r.status === "rejected") {
				failed = true;
				continue;
			}
			const [cid, c] = r.value;
			if (c.reload) {
				await loadBoard();
				return;
			}
			cursors.current[cid] = c.cursor;
			changed.push(...c.issues);
		}
		if (changed.length) setBoard((b) => {
			if (!b) return b;
			const shown = new Set(b.projects.map((p) => p.id));
			const byId = new Map(b.issues.map((i) => [i.id, i]));
			for (const i of changed) if (i.archived || !i.project || !shown.has(i.project.id)) byId.delete(i.id);
			else byId.set(i.id, i);
			return {
				...b,
				issues: [...byId.values()]
			};
		});
		setSync(failed ? "failed" : "synced");
	}, [api, loadBoard]);
	const hasBoard = board !== null;
	useEffect(() => {
		if (!hasBoard) return;
		const timer = window.setInterval(() => void poll(), POLL_MS);
		const onVisible = () => {
			if (document.visibilityState === "visible") poll();
		};
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [hasBoard, poll]);
	useEffect(() => {
		if (!toast) return;
		const t = window.setTimeout(() => setToast(null), 6e3);
		return () => window.clearTimeout(t);
	}, [toast]);
	const moveTo = async (issue, col) => {
		if (issue.state.name === col.name) return;
		const stateId = col.states[issue.team.id];
		if (!stateId) {
			setToast({
				title: `Could not move ${issue.identifier}`,
				message: `${issue.team.key} has no "${col.name}" state.`
			});
			return;
		}
		const before = issue;
		const moved = {
			...issue,
			state: {
				id: stateId,
				name: col.name,
				type: col.type
			}
		};
		setBoard((b) => b && {
			...b,
			issues: b.issues.map((i) => i.id === issue.id ? moved : i)
		});
		try {
			const r = await api.move(issue.id, issue.connection, stateId);
			setBoard((b) => b && {
				...b,
				issues: b.issues.map((i) => i.id === issue.id ? r.issue : i)
			});
		} catch (err) {
			setBoard((b) => b && {
				...b,
				issues: b.issues.map((i) => i.id === issue.id ? before : i)
			});
			setSync("failed");
			const why = failureOf(err).error;
			setToast({
				title: `Could not move ${issue.identifier}`,
				message: why ? `${why.replace(/\.$/, "")}. The change was reverted.` : "The change was reverted. Try again."
			});
		}
	};
	const onDragStart = (issue, e) => {
		e.dataTransfer.effectAllowed = "move";
		e.dataTransfer.setData("text/plain", issue.identifier);
		const el = e.currentTarget;
		el.classList.add("is-dragging");
		window.setTimeout(() => {
			el.classList.remove("is-dragging");
			setDragging(issue);
		}, 0);
	};
	const onDragEnd = () => {
		setDragging(null);
		setDropCol(null);
	};
	const refreshAll = () => {
		setDialog(null);
		setBoard(null);
		cursors.current = {};
		loadStatus();
	};
	if (!status) return /* @__PURE__ */ jsx("div", { className: "lk-root" });
	const connected = connections.length > 0;
	const withProjects = connections.filter((c) => c.projects.length);
	const current = withProjects.find((c) => c.id === picked) ?? withProjects[0] ?? connections[0];
	const header = /* @__PURE__ */ jsx(PageHeader, {
		title: "Linear",
		subtitle: connected ? subtitle(current ? [current] : connections) : "Connect Linear to see your issues as a Kanban board",
		actions: connected ? /* @__PURE__ */ jsxs(Fragment, { children: [
			/* @__PURE__ */ jsx(Btn, {
				onClick: () => void loadBoard(),
				disabled: sync === "syncing",
				children: "Refresh"
			}),
			/* @__PURE__ */ jsx(Btn, {
				onClick: () => setDialog({
					kind: "connect",
					adding: true
				}),
				children: "Add workspace"
			}),
			/* @__PURE__ */ jsx(Btn, {
				primary: true,
				onClick: () => openExternal(`https://linear.app/${current?.organization?.urlKey ?? ""}`),
				children: "Open in Linear"
			})
		] }) : void 0
	});
	const dialogs = /* @__PURE__ */ jsxs(Fragment, { children: [
		dialog?.kind === "connect" && /* @__PURE__ */ jsx(ConnectDialog, {
			api,
			title: dialog.adding ? "Add a Linear workspace" : "Connect Linear",
			onClose: () => setDialog(null),
			onConnected: (answer) => setDialog({
				kind: "projects",
				answer
			})
		}),
		dialog?.kind === "projects" && /* @__PURE__ */ jsx(ChooseProjectsDialog, {
			api,
			answer: dialog.answer,
			onBack: () => setDialog(connected && connections.some((c) => c.projects.length) ? null : {
				kind: "connect",
				adding: false
			}),
			onSaved: refreshAll
		}),
		dialog?.kind === "connection" && /* @__PURE__ */ jsx(ConnectionDialog, {
			api,
			connections,
			onClose: () => setDialog(null),
			onSaved: refreshAll,
			onDisconnected: refreshAll
		})
	] });
	if (!connected) return /* @__PURE__ */ jsxs("div", {
		className: "lk-root",
		children: [
			header,
			/* @__PURE__ */ jsx(NotConnected, { onConnect: () => setDialog({
				kind: "connect",
				adding: false
			}) }),
			dialogs
		]
	});
	if (open) {
		const fresh = board?.issues.find((i) => i.id === open.id) ?? open;
		const ws = connections.find((c) => c.id === fresh.connection);
		return /* @__PURE__ */ jsx(IssueView, {
			api,
			card: fresh,
			workspace: ws?.organization?.name || orgLabel(ws),
			onBack: () => setOpen(null)
		});
	}
	const projects = current?.projects ?? [];
	const segments = withProjects.map((c) => ({
		key: c.id,
		label: c.organization?.name || orgLabel(c)
	}));
	const visible = (board?.issues ?? []).filter((i) => i.connection === current?.id);
	const allColumns = (board?.columns ?? []).filter((c) => !c.connections || c.connections.includes(current?.id ?? ""));
	const hiddenNames = new Set(hidden[current?.id ?? ""] ?? []);
	const columns = allColumns.filter((c) => !hiddenNames.has(c.name));
	const hiddenColumns = allColumns.filter((c) => hiddenNames.has(c.name));
	const countIn = (name) => visible.filter((i) => i.state.name === name).length;
	const syncBadge = /* @__PURE__ */ jsx("button", {
		type: "button",
		className: "lk-sync",
		onClick: () => setDialog({ kind: "connection" }),
		title: "Linear connection",
		children: sync === "failed" ? /* @__PURE__ */ jsx(Badge, {
			variant: "err",
			children: "Sync failed"
		}) : sync === "syncing" ? /* @__PURE__ */ jsx(Badge, {
			variant: "muted",
			children: "Syncing"
		}) : /* @__PURE__ */ jsx(Badge, {
			variant: "ok",
			children: "Synced"
		})
	});
	const settingsButton = /* @__PURE__ */ jsx("button", {
		type: "button",
		className: "lk-icon-btn",
		"aria-label": "Linear connection",
		title: "Linear connection",
		onClick: () => setDialog({ kind: "connection" }),
		children: /* @__PURE__ */ jsx(Settings, {
			size: 16,
			"aria-hidden": true
		})
	});
	const reconnect = () => setDialog({
		kind: "connect",
		adding: true
	});
	const workspaceNotice = (e) => /* @__PURE__ */ jsx(ErrorNotice, {
		impact: "partial",
		title: e.code === "invalid_key" ? `Linear rejected the saved key for ${orgLabel(e)}` : `Could not load ${orgLabel(e)}`,
		message: e.code === "invalid_key" ? "The key may have been revoked. Connect it again to keep seeing its issues." : e.error || "Try Refresh.",
		actions: e.code === "invalid_key" ? /* @__PURE__ */ jsx(Btn, {
			onClick: reconnect,
			children: "Reconnect"
		}) : void 0
	}, e.connection);
	let content;
	if (boardError?.code === "invalid_key") content = /* @__PURE__ */ jsxs("div", {
		className: "lk-center",
		children: [/* @__PURE__ */ jsx("div", {
			style: { width: 384 },
			children: /* @__PURE__ */ jsx(ErrorNotice, {
				impact: "blocking",
				title: "Linear rejected the saved key",
				message: "The key may have been revoked. Connect again to keep seeing your issues."
			})
		}), /* @__PURE__ */ jsx(Btn, {
			primary: true,
			onClick: reconnect,
			children: "Reconnect"
		})]
	});
	else if (boardError?.code === "no_projects") content = /* @__PURE__ */ jsxs("div", {
		className: "lk-center",
		children: [/* @__PURE__ */ jsx(EmptyState, {
			icon: /* @__PURE__ */ jsx(Inbox, { size: 40 }),
			title: "No projects chosen",
			subtitle: "Choose the projects to show on your board."
		}), /* @__PURE__ */ jsx(Btn, {
			primary: true,
			onClick: () => setDialog({ kind: "connection" }),
			children: "Choose projects"
		})]
	});
	else if (!board && boardError) content = /* @__PURE__ */ jsxs("div", {
		className: "lk-center",
		children: [/* @__PURE__ */ jsx("div", {
			style: { width: 384 },
			children: /* @__PURE__ */ jsx(ErrorNotice, {
				impact: "blocking",
				title: "Could not load the board",
				message: boardError.error || "Try again."
			})
		}), /* @__PURE__ */ jsx(Btn, {
			onClick: () => void loadBoard(),
			children: "Try again"
		})]
	});
	else if (!board) content = /* @__PURE__ */ jsx("div", {
		className: "lk-board",
		"aria-busy": true,
		children: [
			0,
			1,
			2,
			3
		].map((n) => /* @__PURE__ */ jsxs("div", {
			className: "lk-col",
			children: [/* @__PURE__ */ jsx("div", {
				className: "lk-col-head",
				children: /* @__PURE__ */ jsx("span", {
					className: "lk-col-name",
					children: "\xA0"
				})
			}), /* @__PURE__ */ jsx("div", {
				className: "lk-cards",
				children: [
					0,
					1,
					2
				].map((k) => /* @__PURE__ */ jsx(Skeleton, { className: "lk-skel" }, k))
			})]
		}, n))
	});
	else if (!visible.length) content = /* @__PURE__ */ jsx("div", {
		className: "lk-center",
		children: /* @__PURE__ */ jsx(EmptyState, {
			icon: /* @__PURE__ */ jsx(Inbox, { size: 40 }),
			title: "No issues in these projects",
			subtitle: `Issues from ${projects.map((p) => p.name).join(", ")} show up here.`
		})
	});
	else content = /* @__PURE__ */ jsxs("div", {
		className: "lk-board",
		children: [columns.map((col) => {
			const cards = visible.filter((i) => i.state.name === col.name).sort((a, b) => a.sortOrder - b.sortOrder);
			return /* @__PURE__ */ jsxs("section", {
				className: `lk-col${dropCol === col.name && dragging && dragging.state.name !== col.name ? " is-drop" : ""}`,
				"aria-label": col.name,
				onDragOver: (e) => {
					if (dragging) {
						e.preventDefault();
						e.dataTransfer.dropEffect = "move";
						if (dropCol !== col.name) setDropCol(col.name);
					}
				},
				onDragLeave: (e) => {
					if (!e.currentTarget.contains(e.relatedTarget)) setDropCol((c) => c === col.name ? null : c);
				},
				onDrop: (e) => {
					e.preventDefault();
					const d = dragging;
					onDragEnd();
					if (d) moveTo(d, col);
				},
				children: [/* @__PURE__ */ jsxs("div", {
					className: "lk-col-head",
					children: [
						/* @__PURE__ */ jsx("span", {
							className: "lk-col-name",
							children: col.name
						}),
						/* @__PURE__ */ jsx("span", {
							className: "lk-col-count",
							children: cards.length
						}),
						/* @__PURE__ */ jsx("span", { className: "lk-spacer" }),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							className: "lk-col-hide",
							"aria-label": `Hide ${col.name}`,
							title: "Hide column",
							onClick: () => current && setColumnHidden(current.id, col.name, true),
							children: /* @__PURE__ */ jsx(EyeOff, { size: 16 })
						})
					]
				}), /* @__PURE__ */ jsx("div", {
					className: "lk-cards",
					children: cards.map((i) => /* @__PURE__ */ jsx(KanbanCard, {
						issue: i,
						fields: board.fields,
						ghost: dragging?.id === i.id,
						onOpen: setOpen,
						onDragStart,
						onDragEnd
					}, i.id))
				})]
			}, col.name);
		}), hiddenColumns.length > 0 && /* @__PURE__ */ jsxs("section", {
			className: "lk-col",
			"aria-label": "Hidden columns",
			children: [/* @__PURE__ */ jsxs("div", {
				className: "lk-col-head",
				children: [/* @__PURE__ */ jsx("span", {
					className: "lk-col-name",
					children: "Hidden columns"
				}), /* @__PURE__ */ jsx("span", {
					className: "lk-col-count",
					children: hiddenColumns.length
				})]
			}), /* @__PURE__ */ jsx("div", {
				className: "lk-hidden-list",
				children: hiddenColumns.map((col) => /* @__PURE__ */ jsxs("button", {
					type: "button",
					className: "lk-hidden-row",
					title: "Show column",
					"aria-label": `Show ${col.name}`,
					onClick: () => current && setColumnHidden(current.id, col.name, false),
					children: [
						/* @__PURE__ */ jsx("span", {
							className: "lk-row-title",
							children: col.name
						}),
						/* @__PURE__ */ jsx("span", {
							className: "lk-col-count",
							children: countIn(col.name)
						}),
						/* @__PURE__ */ jsx(Eye, { size: 16 })
					]
				}, col.name))
			})]
		})]
	});
	return /* @__PURE__ */ jsxs("div", {
		className: "lk-root",
		children: [
			header,
			/* @__PURE__ */ jsxs("div", {
				className: "lk-body",
				children: [
					/* @__PURE__ */ jsxs("div", {
						className: "lk-filters",
						children: [
							segments.length > 1 && /* @__PURE__ */ jsx(SegmentedControl, {
								ariaLabel: "Workspace",
								segments,
								value: current?.id ?? "",
								onChange: setPicked,
								collapse: false
							}),
							/* @__PURE__ */ jsx("span", { className: "lk-spacer" }),
							syncBadge,
							connected && settingsButton
						]
					}),
					board && board.errors.some((e) => e.connection === current?.id) && /* @__PURE__ */ jsx("div", {
						className: "lk-notices",
						children: board.errors.filter((e) => e.connection === current?.id).map(workspaceNotice)
					}),
					content
				]
			}),
			toast && /* @__PURE__ */ jsx("div", {
				className: "lk-toast",
				role: "status",
				children: /* @__PURE__ */ jsx(ErrorNotice, {
					impact: "partial",
					title: toast.title,
					message: toast.message,
					onDismiss: () => setToast(null)
				})
			}),
			dialogs
		]
	});
}
export { LinearKanban as default, linkedIssue };

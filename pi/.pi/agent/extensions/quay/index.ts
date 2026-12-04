/**
 * quay — talk to the local kanban (~/workspace/quay) from pi.
 *
 * Registers the `quay` tool in every session (hub and stream children) and,
 * when the session owns a task (QUAY_TASK_ID env in stream children), injects
 * the task protocol into the system prompt.
 */

import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
	addComment,
	addLink,
	createTask,
	formatTask,
	getTask,
	patchTask,
	QUAY_TASK_ENV,
	QUAY_URL,
	quay,
	type QuayTask,
	taskProtocolSection,
} from "./client.ts";

const ownedTaskId = () => {
	const raw = process.env[QUAY_TASK_ENV];
	const n = raw ? Number(raw) : NaN;
	return Number.isInteger(n) ? n : undefined;
};

export default function (pi: ExtensionAPI) {
	const taskId = ownedTaskId();
	const streamName = process.env.PI_STREAMS_NAME;

	pi.on("before_agent_start", async (event) => {
		if (!taskId) return;
		event.systemPromptOptions.sections.quay_task = taskProtocolSection(taskId, streamName);
	});

	pi.registerTool({
		name: "quay",
		label: "Quay",
		description: [
			`Quay is the user's local kanban (${QUAY_URL}). Boards: "projects" (backlog, todo, doing, blocked, done; tasks grouped by project)`,
			'and "oncall" (new, triaged, in_progress, waiting, done; requests from Slack). Tasks have tags, priority (low|medium|high|urgent),',
			"optional project, due date, requester, markdown body, subtasks (parent_id), comments and links.",
			"Actions: list (filters: board, status, project, tag, q, include_done), get (id), create (title, board, project, tags, priority, body,",
			"parent_id, requester, due, links), update (id + any field incl. status), comment (id, body), link (id, url, label), projects.",
			taskId ? `This session owns task #${taskId}.` : "",
		].join(" "),
		promptSnippet: "Read, create, update and comment on tasks in the user's quay kanban (projects and oncall boards)",
		promptGuidelines: [
			"Use quay when the user mentions tasks, the board, kanban, tickets, oncall requests, projects or tags, or asks what to work on.",
			"When creating quay tasks for Slack requests, put them on the oncall board with the requester and the Slack link; otherwise use the projects board.",
			"Keep quay comments short and factual; set author to the stream name when working inside a stream.",
		],
		parameters: Type.Object({
			action: StringEnum(["list", "get", "create", "update", "comment", "link", "projects"] as const),
			id: Type.Optional(Type.Number({ description: "task id (get/update/comment/link)" })),
			board: Type.Optional(StringEnum(["projects", "oncall"] as const)),
			status: Type.Optional(Type.String()),
			project: Type.Optional(Type.String({ description: "project name or id; created on the fly when creating a task" })),
			tag: Type.Optional(Type.String({ description: "list: filter by tag" })),
			q: Type.Optional(Type.String({ description: "list: text search" })),
			include_done: Type.Optional(Type.Boolean()),
			title: Type.Optional(Type.String()),
			body: Type.Optional(Type.String({ description: "markdown body (create/update) or comment text (comment)" })),
			tags: Type.Optional(Type.Array(Type.String())),
			priority: Type.Optional(StringEnum(["low", "medium", "high", "urgent"] as const)),
			parent_id: Type.Optional(Type.Number({ description: "create: make this a subtask of the given task" })),
			requester: Type.Optional(Type.String()),
			due: Type.Optional(Type.String({ description: "YYYY-MM-DD" })),
			url: Type.Optional(Type.String({ description: "link: url" })),
			label: Type.Optional(Type.String()),
			links: Type.Optional(Type.Array(Type.String(), { description: "create: urls to attach" })),
			author: Type.Optional(Type.String({ description: "comment/update: who; defaults to the stream name or 'hub'" })),
		}),

		async execute(_id, p) {
			const text = (t: string) => ({ content: [{ type: "text" as const, text: t }], details: {} });
			const author = p.author ?? (streamName ? `stream:${streamName}` : "hub");
			const need = () => {
				if (p.id == null) throw new Error("id is required");
				return p.id;
			};
			switch (p.action as string) {
				case "projects": {
					const list = await quay<Array<{ id: number; name: string; open_tasks: number; description: string }>>("GET", "/api/projects");
					return text(list.length ? list.map((x) => `${x.id}  ${x.name}  (${x.open_tasks} open)${x.description ? ` — ${x.description}` : ""}`).join("\n") : "No projects.");
				}
				case "list": {
					const qs = new URLSearchParams({ parent: "none" });
					if (p.board) qs.set("board", String(p.board));
					if (p.status) qs.set("status", p.status);
					if (p.project) qs.set("project", p.project);
					if (p.tag) qs.set("tag", p.tag);
					if (p.q) qs.set("q", p.q);
					if (p.include_done) qs.set("include_done", "1");
					const list = await quay<QuayTask[]>("GET", `/api/tasks?${qs}`);
					return text(list.length ? list.map((t) => formatTask(t, { full: false })).join("\n") : "No matching tasks.");
				}
				case "get":
					return text(formatTask(await getTask(need())));
				case "create": {
					if (!p.title) throw new Error("title is required");
					const t = await createTask({
						title: p.title,
						board: p.board,
						project: p.project,
						tags: p.tags,
						priority: p.priority,
						body: p.body,
						parent_id: p.parent_id,
						requester: p.requester,
						due: p.due,
						status: p.status,
						links: p.links?.map((url) => ({ url })),
					});
					return text(`Created ${formatTask(t, { full: false })}`);
				}
				case "update": {
					const patch: Record<string, unknown> = { author };
					for (const k of ["title", "body", "status", "priority", "tags", "project", "requester", "due", "board", "parent_id"] as const) {
						if (p[k] !== undefined) patch[k] = p[k];
					}
					const t = await patchTask(need(), patch);
					return text(`Updated ${formatTask(t, { full: false })}`);
				}
				case "comment": {
					if (!p.body) throw new Error("body is required");
					await addComment(need(), p.body, author);
					return text(`Commented on #${p.id}.`);
				}
				case "link": {
					if (!p.url) throw new Error("url is required");
					await addLink(need(), p.url, p.label ?? "");
					return text(`Linked ${p.url} to #${p.id}.`);
				}
				default:
					throw new Error(`unknown action ${String(p.action)}`);
			}
		},
	});
}

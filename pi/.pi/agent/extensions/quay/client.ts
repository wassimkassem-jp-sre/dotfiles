/**
 * HTTP client for quay (~/workspace/quay). Shared by the quay and streams extensions.
 */

export const QUAY_URL = (process.env.QUAY_URL || "http://127.0.0.1:7777").replace(/\/$/, "");
export const QUAY_TASK_ENV = "QUAY_TASK_ID";

export interface QuayTask {
	id: number;
	board: "projects" | "oncall";
	project_id: number | null;
	project_name?: string | null;
	parent_id: number | null;
	title: string;
	body: string;
	status: string;
	priority: string;
	due: string | null;
	requester: string;
	tags: string[];
	stream_name: string | null;
	stream_state: string | null;
	session_file: string | null;
	worktree: string | null;
	branch: string | null;
	created_at: string;
	updated_at: string;
	done_at: string | null;
	subtasks?: QuayTask[];
	comments?: Array<{ id: number; author: string; body: string; created_at: string }>;
	links?: Array<{ id: number; kind: string; url: string; label: string }>;
	parent?: { id: number; title: string; board: string; status: string };
}

export class QuayError extends Error {}

export async function quay<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
	let res: Response;
	try {
		res = await fetch(QUAY_URL + path, {
			method,
			headers: body ? { "content-type": "application/json" } : {},
			body: body ? JSON.stringify(body) : undefined,
		});
	} catch (error) {
		const code = (error as { cause?: { code?: string } })?.cause?.code ?? (error as Error).message;
		throw new QuayError(`quay is not reachable at ${QUAY_URL} (${code}). Start it with: cd ~/workspace/quay && npm start`);
	}
	const data = (await res.json().catch(() => ({}))) as { error?: string };
	if (!res.ok) throw new QuayError(data.error ?? res.statusText);
	return data as T;
}

export const getTask = (id: number) => quay<QuayTask>("GET", `/api/tasks/${id}`);
export const patchTask = (id: number, patch: Record<string, unknown>) => quay<QuayTask>("PATCH", `/api/tasks/${id}`, patch);
export const createTask = (input: Record<string, unknown>) => quay<QuayTask>("POST", "/api/tasks", input);
export const addComment = (id: number, body: string, author: string) =>
	quay("POST", `/api/tasks/${id}/comments`, { body, author });
export const addLink = (id: number, url: string, label = "") => quay("POST", `/api/tasks/${id}/links`, { url, label });

/** Human-readable dump of a task for a model. */
export function formatTask(t: QuayTask, { full = true } = {}): string {
	const head = `#${t.id} [${t.board}/${t.status}] ${t.priority !== "medium" ? `!${t.priority} ` : ""}${t.title}` +
		`${t.project_name ? `  @${t.project_name}` : ""}${t.tags.length ? "  " + t.tags.map((x) => `#${x}`).join(" ") : ""}` +
		`${t.requester ? `  requester=${t.requester}` : ""}${t.due ? `  due=${t.due}` : ""}` +
		`${t.stream_name ? `  stream=${t.stream_name}:${t.stream_state ?? "stopped"}` : ""}`;
	if (!full) return head;
	const lines = [head];
	if (t.parent) lines.push(`parent: #${t.parent.id} ${t.parent.title}`);
	if (t.body.trim()) lines.push("", t.body.trim(), "");
	if (t.subtasks?.length) {
		lines.push("subtasks:");
		for (const s of t.subtasks) lines.push(`  ${formatTask(s, { full: false })}`);
	}
	if (t.links?.length) {
		lines.push("links:");
		for (const l of t.links) lines.push(`  [${l.kind}] ${l.url}${l.label ? ` — ${l.label}` : ""}`);
	}
	if (t.comments?.length) {
		lines.push("activity:");
		for (const c of t.comments.slice(-15)) lines.push(`  ${c.created_at.slice(0, 16)} ${c.author}: ${c.body.replace(/\s+/g, " ").slice(0, 300)}`);
	}
	return lines.join("\n");
}

/** Build the prompt that kicks off a stream working on a task. */
export function taskPrompt(t: QuayTask): string {
	return [
		`Work on quay task #${t.id}: ${t.title}`,
		"",
		"Task details (also available any time with the quay tool, action get):",
		"",
		formatTask(t),
		"",
		"Follow the quay task protocol from your system prompt.",
	].join("\n");
}

/** System prompt section for a session that owns a task. */
export function taskProtocolSection(taskId: number, streamName?: string): string {
	const author = streamName ? `stream:${streamName}` : "agent";
	return [
		`You are working on quay task #${taskId} (a kanban task tracker reachable through the quay tool). Protocol:`,
		`- Start by reading the task with quay action=get id=${taskId}, including its subtasks, links and activity.`,
		"- If the task is large, break it into subtasks with quay action=create parent_id=" + taskId + " and work through them, marking each done (action=update status=done) as you go.",
		`- Comment short progress notes at milestones and whenever you are blocked (quay action=comment, author "${author}"). Keep comments factual: what was done, where, what is left.`,
		"- Record relevant links on the task (PRs, docs) with quay action=link.",
		`- When finished, move the task to done (or blocked with a comment explaining why) and end your reply with a 3-6 line summary of what changed and how it was verified.`,
		"- Do not touch other tasks unless the user asks.",
	].join("\n");
}

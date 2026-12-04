/**
 * Stream lifecycle: spawn children, track their events, forward dialogs,
 * hand sessions over to the TUI and back.
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { discoverAgents } from "./agents.ts";
import { type RpcRecord, StreamClient } from "./rpc.ts";
import {
	findBySessionFile,
	sanitizeName,
	saveRegistry,
	shared,
	type Stream,
	streamsDir,
	touch,
} from "./state.ts";
import {
	addComment,
	createTask,
	getTask,
	patchTask,
	QUAY_TASK_ENV,
	type QuayTask,
	taskPrompt,
} from "../quay/client.ts";
import { createWorktree, gitRepoRoot, removeWorktree } from "./worktree.ts";

export const CHILD_ENV = "PI_STREAMS_CHILD";
export const NAME_ENV = "PI_STREAMS_NAME";

export interface StartOptions {
	name: string;
	/** Free-form task text. Optional when taskId is given. */
	task?: string;
	/** quay task to work on; its title/body/subtasks become the prompt. */
	taskId?: number;
	agent?: string;
	model?: string;
	thinking?: ThinkingLevel;
	tools?: string[];
	worktree?: boolean;
}

function shortenPath(p: string): string {
	const home = os.homedir();
	return p.startsWith(home) ? `~${p.slice(home.length)}` : p;
}

function describeTool(name: string, args: Record<string, unknown>): string {
	const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
	switch (name) {
		case "bash":
			return `$ ${str(args.command).replace(/\s+/g, " ").slice(0, 70)}`;
		case "read":
			return `read ${shortenPath(str(args.path, str(args.file_path)))}`;
		case "edit":
			return `edit ${shortenPath(str(args.path, str(args.file_path)))}`;
		case "write":
			return `write ${shortenPath(str(args.path, str(args.file_path)))}`;
		case "grep":
			return `grep /${str(args.pattern)}/`;
		case "find":
			return `find ${str(args.pattern)}`;
		case "ls":
			return `ls ${shortenPath(str(args.path, "."))}`;
		default:
			return name;
	}
}

function lastAssistantText(message: unknown): string | undefined {
	const m = message as { role?: string; content?: Array<{ type: string; text?: string }> };
	if (m?.role !== "assistant" || !Array.isArray(m.content)) return undefined;
	for (let i = m.content.length - 1; i >= 0; i--) {
		const part = m.content[i]!;
		if (part.type === "text" && part.text?.trim()) return part.text.trim().replace(/\s+/g, " ").slice(0, 120);
	}
	return undefined;
}

// ---- quay reporting (best effort; quay may be down) -------------------------

const quayStatusFor = (board: string) => (board === "oncall" ? "in_progress" : "doing");

async function report(stream: Stream, patch: Record<string, unknown>, comment?: string): Promise<void> {
	if (!stream.taskId) return;
	try {
		await patchTask(stream.taskId, { ...patch, author: `stream:${stream.name}` });
		if (comment) await addComment(stream.taskId, comment, `stream:${stream.name}`);
	} catch {
		// quay unreachable or task deleted: do not disturb the stream
	}
}

async function finalSummary(client: StreamClient): Promise<string | undefined> {
	try {
		const data = await client.send<{ text: string | null }>({ type: "get_last_assistant_text" }, 5000);
		return data.text?.trim() || undefined;
	} catch {
		return undefined;
	}
}

/** Child UI dialogs are answered through the hub's UI. */
async function forwardDialog(stream: Stream, client: StreamClient, req: RpcRecord): Promise<void> {
	const S = shared();
	const ctx = S.ctx;
	const id = String(req.id ?? "");
	const method = String(req.method ?? "");
	const title = `[${stream.name}] ${String(req.title ?? "")}`;
	const reply = (body: Record<string, unknown>) => client.write({ type: "extension_ui_response", id, ...body });

	if (method === "notify") {
		ctx?.ui.notify(`[${stream.name}] ${String(req.message ?? "")}`, (req.notifyType as "info") ?? "info");
		return;
	}
	if (!["select", "confirm", "input", "editor"].includes(method)) return;

	const previous = stream.state;
	stream.state = "needs-input";
	stream.lastActivity = `waiting: ${String(req.title ?? method)}`;
	touch(stream);

	try {
		if (!ctx?.hasUI) {
			reply({ cancelled: true });
			return;
		}
		if (method === "select") {
			const options = Array.isArray(req.options) ? (req.options as string[]) : [];
			const value = await ctx.ui.select(title, options);
			reply(value === undefined ? { cancelled: true } : { value });
		} else if (method === "confirm") {
			const confirmed = await ctx.ui.confirm(title, String(req.message ?? ""));
			reply({ confirmed });
		} else if (method === "input") {
			const value = await ctx.ui.input(title, typeof req.placeholder === "string" ? req.placeholder : undefined);
			reply(value === undefined ? { cancelled: true } : { value });
		} else {
			const value = await ctx.ui.editor(title, typeof req.prefill === "string" ? req.prefill : undefined);
			reply(value === undefined ? { cancelled: true } : { value });
		}
	} catch {
		reply({ cancelled: true });
	} finally {
		if (stream.state === "needs-input") stream.state = previous === "needs-input" ? "running" : previous;
		touch(stream);
	}
}

function attachListeners(stream: Stream, client: StreamClient): void {
	client.onRecord((rec) => {
		const S = shared();
		switch (rec.type) {
			case "agent_start":
				stream.state = "running";
				stream.unseen = false;
				void report(stream, { stream_state: "running" });
				break;
			case "tool_execution_start":
				stream.lastActivity = describeTool(String(rec.toolName), (rec.args as Record<string, unknown>) ?? {});
				break;
			case "message_end": {
				const msg = rec.message as { role?: string; usage?: { cost?: { total?: number } }; errorMessage?: string };
				if (msg?.role === "assistant") {
					stream.turns++;
					stream.cost += msg.usage?.cost?.total ?? 0;
					const text = lastAssistantText(msg);
					if (text) stream.lastActivity = text;
					if (msg.errorMessage) stream.lastError = msg.errorMessage;
				}
				break;
			}
			case "agent_settled":
				if (stream.state !== "attached" && stream.state !== "stopped") {
					stream.state = "idle";
					stream.unseen = true;
					const aborted = rec.aborted === true;
					void finalSummary(client).then((summary) =>
						report(
							stream,
							{ stream_state: "idle" },
							`${aborted ? "interrupted" : "finished a run"}${summary ? `:\n\n${summary.slice(0, 2000)}` : ""}`,
						),
					);
					S.ctx?.ui.notify(
						`stream "${stream.name}" ${aborted ? "interrupted" : "finished"} — /streams to open`,
						aborted ? "warning" : "info",
					);
				}
				break;
			case "extension_ui_request":
				void forwardDialog(stream, client, rec);
				break;
			case "__exit":
				if (stream.client === client) stream.client = undefined;
				if (rec.intentional || stream.state === "attached" || stream.state === "stopped") {
					if (stream.state !== "attached") stream.state = "stopped";
				} else {
					stream.state = "error";
					stream.lastError = `process exited (code=${String(rec.code)})${client.getStderr().trim() ? `: ${client.getStderr().trim().split("\n").slice(-3).join(" | ")}` : ""}`;
					void report(stream, { stream_state: "error" }, `stream crashed: ${stream.lastError}`);
					S.ctx?.ui.notify(`stream "${stream.name}" crashed`, "error");
				}
				break;
			default:
				return;
		}
		touch(stream);
	});
}

function childBaseArgs(ctx: ExtensionContext): string[] {
	const args: string[] = [];
	if (ctx.isProjectTrusted()) args.push("--approve");
	return args;
}

async function spawnChild(ctx: ExtensionContext, stream: Stream, extraArgs: string[]): Promise<StreamClient> {
	const env: Record<string, string> = { [CHILD_ENV]: "1", [NAME_ENV]: stream.name };
	if (stream.taskId) env[QUAY_TASK_ENV] = String(stream.taskId);
	const client = new StreamClient({
		cwd: stream.cwd,
		args: [...childBaseArgs(ctx), ...extraArgs],
		env,
	});
	stream.client = client;
	attachListeners(stream, client);
	await client.start();
	return client;
}

export async function startStream(pi: ExtensionAPI, ctx: ExtensionContext, opts: StartOptions): Promise<Stream> {
	const S = shared();
	const name = sanitizeName(opts.name);
	if (!name) throw new Error("stream name is empty after sanitizing");
	if (S.streams.has(name)) throw new Error(`stream "${name}" already exists; pick another name or remove it first`);

	const profile = opts.agent ? discoverAgents().find((a) => a.name === opts.agent) : undefined;
	if (opts.agent && !profile) {
		const available = discoverAgents()
			.map((a) => a.name)
			.join(", ");
		throw new Error(`unknown agent profile "${opts.agent}". Available: ${available || "none"}`);
	}

	// Resolve the quay task: given → read it; otherwise create one so the work is tracked.
	let quayTask: QuayTask | undefined;
	let taskText = opts.task?.trim() ?? "";
	if (opts.taskId) {
		quayTask = await getTask(opts.taskId);
		taskText = taskPrompt(quayTask) + (taskText ? `\n\nAdditional instructions from the user:\n${taskText}` : "");
	} else if (!taskText) {
		throw new Error("start requires task text or a taskId");
	}

	const stream: Stream = {
		name,
		task: opts.taskId ? `#${opts.taskId} ${quayTask?.title ?? ""}${opts.task ? ` — ${opts.task}` : ""}` : taskText,
		taskId: quayTask?.id,
		cwd: ctx.cwd,
		agent: profile?.name,
		model: opts.model ?? profile?.model ?? (ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : undefined),
		thinking: opts.thinking ?? profile?.thinking ?? (opts.model || profile?.model ? undefined : ctx.thinkingLevel),
		tools: opts.tools ?? profile?.tools,
		createdAt: Date.now(),
		state: "starting",
		lastActivity: "creating worktree",
		cost: 0,
		turns: 0,
		updatedAt: Date.now(),
		unseen: false,
	};
	S.streams.set(name, stream);
	touch(stream);

	try {
		if (!stream.taskId) {
			try {
				const firstLine = taskText.split("\n")[0]!.trim();
				const created = await createTask({
					title: firstLine.length > 80 ? `${firstLine.slice(0, 77)}…` : firstLine,
					body: taskText,
					board: "projects",
					tags: ["stream"],
					status: "doing",
					stream_name: name,
					stream_state: "starting",
				});
				stream.taskId = created.id;
				quayTask = created;
				taskText = taskPrompt(created);
			} catch {
				// quay not running: proceed untracked
			}
		}

		if (opts.worktree !== false) {
			const repoRoot = await gitRepoRoot(pi, ctx.cwd);
			if (repoRoot) {
				const wt = await createWorktree(pi, repoRoot, name);
				stream.worktree = { repoRoot, branch: wt.branch, path: wt.path };
				stream.cwd = wt.path;
			}
		}

		const args = ["--name", name];
		if (stream.model) args.push("--model", stream.model);
		if (stream.thinking) args.push("--thinking", stream.thinking);
		if (stream.tools?.length) args.push("--tools", stream.tools.join(","));
		if (profile?.systemPrompt) {
			const promptFile = path.join(streamsDir(), `${name}.system.md`);
			fs.writeFileSync(promptFile, profile.systemPrompt, { mode: 0o600 });
			args.push("--append-system-prompt", promptFile);
		}

		stream.lastActivity = "starting pi";
		touch(stream);
		const client = await spawnChild(ctx, stream, args);
		const state = await client.send<{ sessionFile?: string }>({ type: "get_state" });
		stream.sessionFile = state.sessionFile;
		saveRegistry();
		if (quayTask) {
			await report(stream, {
				stream_name: name,
				stream_state: "running",
				session_file: stream.sessionFile,
				worktree: stream.worktree?.path ?? stream.cwd,
				branch: stream.worktree?.branch,
				status: quayTask.status === "done" ? undefined : quayStatusFor(quayTask.board),
			});
		}

		stream.lastActivity = "prompted";
		await client.send({ type: "prompt", message: taskText });
		stream.state = "running";
		touch(stream);
		return stream;
	} catch (error) {
		stream.state = "error";
		stream.lastError = error instanceof Error ? error.message : String(error);
		touch(stream);
		saveRegistry();
		throw error;
	}
}

/** Re-open a stopped stream's session in a background child without prompting it. */
export async function respawnIdle(ctx: ExtensionContext, stream: Stream): Promise<void> {
	if (stream.client || !stream.sessionFile) return;
	stream.state = "starting";
	touch(stream);
	try {
		await spawnChild(ctx, stream, ["--session", stream.sessionFile]);
		stream.state = "idle";
	} catch (error) {
		stream.state = "error";
		stream.lastError = error instanceof Error ? error.message : String(error);
	}
	touch(stream);
}

export async function sendToStream(
	ctx: ExtensionContext,
	stream: Stream,
	message: string,
	mode: "steer" | "followUp" = "followUp",
): Promise<string> {
	if (stream.state === "attached") {
		throw new Error(`stream "${stream.name}" is open in this TUI; type to it directly`);
	}
	if (!stream.client) await respawnIdle(ctx, stream);
	const client = stream.client;
	if (!client) throw new Error(`stream "${stream.name}" could not be started: ${stream.lastError ?? "unknown"}`);

	if (stream.state === "running" || stream.state === "needs-input") {
		const res = await client.send<{ disposition: string }>({ type: mode === "steer" ? "steer" : "follow_up", message });
		stream.unseen = false;
		touch(stream);
		return `queued (${mode}): ${res.disposition}`;
	}
	await client.send({ type: "prompt", message });
	stream.state = "running";
	stream.unseen = false;
	touch(stream);
	return "started";
}

export async function interruptStream(stream: Stream): Promise<void> {
	const client = stream.client;
	if (!client) return;
	await Promise.race([client.send({ type: "abort" }, 10_000), new Promise((r) => setTimeout(r, 10_000))]).catch(
		() => undefined,
	);
}

export async function stopStream(stream: Stream): Promise<void> {
	const client = stream.client;
	if (!client) {
		if (stream.state !== "attached") stream.state = "stopped";
		touch(stream);
		return;
	}
	if (stream.state === "running" || stream.state === "needs-input") await interruptStream(stream);
	await client.stop();
	stream.client = undefined;
	stream.state = "stopped";
	void report(stream, { stream_state: "stopped" });
	touch(stream);
}

export async function removeStream(pi: ExtensionAPI, stream: Stream, deleteWorktree: boolean): Promise<void> {
	await stopStream(stream);
	if (deleteWorktree && stream.worktree) {
		await removeWorktree(pi, stream.worktree.repoRoot, stream.worktree.path);
	}
	shared().streams.delete(stream.name);
	saveRegistry();
	touch();
}

export async function stopAll(): Promise<void> {
	const S = shared();
	const running = [...S.streams.values()].filter((s) => s.client);
	await Promise.allSettled(running.map((s) => s.client!.stop()));
	for (const s of S.streams.values()) {
		s.client = undefined;
		if (s.state !== "attached") s.state = "stopped";
	}
	await Promise.allSettled(running.map((s) => report(s, { stream_state: "stopped" })));
}

export function currentStream(ctx: ExtensionContext): Stream | undefined {
	return findBySessionFile(ctx.sessionManager.getSessionFile());
}

/** Switch the TUI into a stream's session. Stops the child first. */
export async function dropIn(ctx: ExtensionCommandContext, stream: Stream): Promise<boolean> {
	if (!ctx.isIdle()) {
		ctx.ui.notify("Current session is busy; wait or press Esc first", "warning");
		return false;
	}
	if (!stream.sessionFile || !fs.existsSync(stream.sessionFile)) {
		ctx.ui.notify(`stream "${stream.name}" has no session file yet`, "error");
		return false;
	}
	if (stream.state === "running" || stream.state === "needs-input" || stream.state === "starting") {
		const ok = await ctx.ui.confirm(`Take over "${stream.name}"?`, "It is still working. This interrupts it and opens it here.");
		if (!ok) return false;
	}
	await stopStream(stream);

	const leaving = currentStream(ctx);
	stream.state = "attached";
	stream.unseen = false;
	void report(stream, { stream_state: "attached" });
	touch(stream);

	const result = await ctx.switchSession(stream.sessionFile, {
		withSession: async (nctx) => {
			if (leaving && leaving !== stream) {
				leaving.state = "stopped";
				void respawnIdle(nctx, leaving);
			}
			nctx.ui.notify(`In stream "${stream.name}" — /streams to go back`, "info");
		},
	});
	if (result.cancelled) {
		stream.state = "stopped";
		touch(stream);
		return false;
	}
	return true;
}

/** Switch the TUI back to the hub session, re-attaching the stream in the background. */
export async function goHub(ctx: ExtensionCommandContext): Promise<boolean> {
	const S = shared();
	const leaving = currentStream(ctx);
	if (!leaving) return true;
	if (!ctx.isIdle()) {
		ctx.ui.notify("This stream is busy; wait or press Esc first", "warning");
		return false;
	}
	if (!S.hubSessionFile || !fs.existsSync(S.hubSessionFile)) {
		ctx.ui.notify("No hub session recorded; use /resume", "error");
		return false;
	}
	const result = await ctx.switchSession(S.hubSessionFile, {
		withSession: async (nctx) => {
			leaving.state = "stopped";
			void respawnIdle(nctx, leaving);
		},
	});
	return !result.cancelled;
}

/**
 * streams — orchestrate parallel, unrelated work streams from one pi TUI.
 *
 * Each stream is a persistent pi session in its own git worktree, driven by a
 * background `pi --mode rpc` child. The hub model starts/messages streams via
 * the `stream` tool; `/streams` opens a dashboard; Enter on a stream hands its
 * session over to the TUI (full native experience), `/streams` → hub goes back.
 */

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { discoverAgents } from "./agents.ts";
import {
	CHILD_ENV,
	currentStream,
	dropIn,
	goHub,
	interruptStream,
	removeStream,
	sendToStream,
	startStream,
	stopAll,
	stopStream,
} from "./manager.ts";
import { taskProtocolSection } from "../quay/client.ts";
import { createOverlay } from "./overlay.ts";
import { loadRegistry, shared, type Stream } from "./state.ts";

const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

function summarize(s: Stream): string {
	const where = `${s.worktree ? `${s.worktree.path} (${s.worktree.branch})` : s.cwd}${s.taskId ? `, quay #${s.taskId}` : ""}`;
	const extra = s.lastError ? ` error="${s.lastError}"` : s.lastActivity ? ` last="${s.lastActivity}"` : "";
	return `${s.name}: ${s.state} — ${where}${extra}`;
}

function updateFooter(): void {
	const S = shared();
	const ctx = S.ctx;
	if (!ctx?.hasUI) return;
	const t = ctx.ui.theme;
	const counts: Record<string, number> = {};
	for (const s of S.streams.values()) counts[s.state] = (counts[s.state] ?? 0) + 1;
	const parts: string[] = [];
	const add = (n: number | undefined, icon: string, color: "accent" | "warning" | "success" | "error" | "dim") => {
		if (n) parts.push(t.fg(color, `${n}${icon}`));
	};
	add((counts.running ?? 0) + (counts.starting ?? 0), "●", "accent");
	add(counts["needs-input"], "?", "warning");
	add([...S.streams.values()].filter((s) => s.state === "idle" && s.unseen).length, "✓", "success");
	add(counts.error, "✗", "error");
	add(counts.stopped, "○", "dim");

	const here = currentStream(ctx);
	let text = parts.length ? `${t.fg("dim", "streams ")}${parts.join(" ")}` : "";
	if (here) text = `${t.fg("accent", `in stream ${here.name}`)}${text ? "  " + text : ""}`;
	ctx.ui.setStatus("streams", text || undefined);
}

export default function (pi: ExtensionAPI) {
	// Background children load this extension too; they must not register anything.
	if (process.env[CHILD_ENV] === "1") return;

	const S = shared();
	S.pi = pi;
	S.listeners.add(updateFooter);

	pi.on("session_start", async (_event, ctx) => {
		S.ctx = ctx;
		loadRegistry();
		const here = currentStream(ctx);
		if (here) {
			here.state = "attached";
			here.unseen = false;
		} else {
			S.hubSessionFile = ctx.sessionManager.getSessionFile();
		}
		updateFooter();
	});

	// When the TUI sits inside a stream that owns a quay task, keep the task protocol in the prompt.
	pi.on("before_agent_start", async (event, ctx) => {
		const here = currentStream(ctx);
		if (here?.taskId) event.systemPromptOptions.sections.quay_task = taskProtocolSection(here.taskId, here.name);
	});

	pi.on("session_shutdown", async (event) => {
		if (event.reason === "quit") await stopAll();
	});

	const agentList = () =>
		discoverAgents()
			.map((a) => `${a.name} (${a.description})`)
			.join("; ") || "none";

	pi.registerTool({
		name: "stream",
		label: "Stream",
		description: [
			"Manage parallel background work streams. Each stream is an independent pi session running in its own git worktree",
			"(<repo>-streams/<name>, branch streams/<name>) with its own context window. Results do not flow back; the user",
			"inspects streams via the /streams dashboard and the quay kanban, where every stream is tracked as a task.",
			"Actions: start (name, task text and/or taskId of a quay task, optional agent/model/thinking/tools/worktree),",
			"send (name, message, optional mode steer|followUp), interrupt (name), stop (name), remove (name, optional deleteWorktree),",
			`list. Agent profiles available: ${agentList()}.`,
		].join(" "),
		promptSnippet: "Start, message, stop or list parallel background work streams (separate pi sessions in git worktrees)",
		promptGuidelines: [
			"Use stream with action start when the user asks to kick off, spawn, start or run a task in parallel, in the background, as a separate stream or as a subagent. Choose a short kebab-case name from the task and pass the user's full instructions, including any branch or base they mention, as the task.",
			"When the user refers to a quay task (\"work on #42\", \"pick up task 42 in a stream\"), pass taskId instead of restating the task; the stream reads the task itself. Extra instructions can still go in task.",
			"After stream start, do not wait for, poll or summarize the stream; tell the user it is running and that /streams opens the dashboard.",
			"Use stream with action send when the user wants to tell an existing stream something; use action interrupt or stop when they ask to stop one.",
		],
		parameters: Type.Object({
			action: StringEnum(["start", "send", "interrupt", "stop", "remove", "list"] as const),
			name: Type.Optional(Type.String({ description: "Stream name (kebab-case)" })),
			task: Type.Optional(Type.String({ description: "start: the full task for the stream (optional when taskId is given)" })),
			taskId: Type.Optional(Type.Number({ description: "start: quay task id to work on" })),
			message: Type.Optional(Type.String({ description: "send: message to deliver to the stream" })),
			mode: Type.Optional(StringEnum(["steer", "followUp"] as const)),
			agent: Type.Optional(Type.String({ description: "start: agent profile name from ~/.pi/agent/agents" })),
			model: Type.Optional(Type.String({ description: "start: provider/model-id; defaults to the hub model" })),
			thinking: Type.Optional(StringEnum(THINKING_LEVELS)),
			tools: Type.Optional(Type.Array(Type.String(), { description: "start: tool allowlist for the stream" })),
			worktree: Type.Optional(Type.Boolean({ description: "start: create a git worktree (default true)" })),
			deleteWorktree: Type.Optional(Type.Boolean({ description: "remove: also delete the worktree (branch is kept)" })),
		}),

		async execute(_id, params, _signal, _onUpdate, ctx) {
			const S = shared();
			loadRegistry();
			const text = (t: string) => ({ content: [{ type: "text" as const, text: t }], details: {} });
			const need = (name?: string): Stream => {
				if (!name) throw new Error("name is required");
				const s = S.streams.get(name);
				if (!s) throw new Error(`unknown stream "${name}". Known: ${[...S.streams.keys()].join(", ") || "none"}`);
				return s;
			};

			switch (params.action as "start" | "send" | "interrupt" | "stop" | "remove" | "list") {
				case "list": {
					if (S.streams.size === 0) return text("No streams.");
					return text([...S.streams.values()].map(summarize).join("\n"));
				}
				case "start": {
					if (!params.name || (!params.task && !params.taskId)) throw new Error("start requires name and task or taskId");
					const s = await startStream(pi, ctx, {
						name: params.name,
						task: params.task,
						taskId: params.taskId,
						agent: params.agent,
						model: params.model,
						thinking: params.thinking as ThinkingLevel | undefined,
						tools: params.tools,
						worktree: params.worktree,
					});
					return text(
						`Started stream "${s.name}" in ${s.worktree ? `${s.worktree.path} (branch ${s.worktree.branch})` : s.cwd}${s.taskId ? `, tracked as quay task #${s.taskId}` : " (quay not reachable, untracked)"}. It runs in the background; the user can open it with /streams.`,
					);
				}
				case "send": {
					if (!params.message) throw new Error("send requires message");
					const s = need(params.name);
					const r = await sendToStream(ctx, s, params.message, (params.mode as "steer" | "followUp" | undefined) ?? "followUp");
					return text(`Sent to "${s.name}": ${r}`);
				}
				case "interrupt": {
					const s = need(params.name);
					await interruptStream(s);
					return text(`Interrupted "${s.name}" (${s.state}).`);
				}
				case "stop": {
					const s = need(params.name);
					await stopStream(s);
					return text(`Stopped "${s.name}". Its session is kept and can be reopened from /streams.`);
				}
				case "remove": {
					const s = need(params.name);
					await removeStream(pi, s, params.deleteWorktree ?? false);
					return text(`Removed "${s.name}"${params.deleteWorktree ? " and its worktree" : ""}.`);
				}
				default:
					throw new Error(`unknown action ${String(params.action)}`);
			}
		},
	});

	const openDashboard = async (ctx: ExtensionCommandContext) => {
		if (ctx.mode !== "tui") {
			ctx.ui.notify("/streams needs interactive mode", "error");
			return;
		}
		loadRegistry();
		const action = await ctx.ui.custom(createOverlay(ctx), {
			overlay: true,
			overlayOptions: { width: "85%", minWidth: 60, anchor: "center" },
		});
		updateFooter();
		if (!action) return;
		if (action.type === "hub") {
			await goHub(ctx);
		} else if (action.type === "dropin") {
			const s = S.streams.get(action.name);
			if (s) await dropIn(ctx, s);
		} else if (action.type === "remove") {
			const s = S.streams.get(action.name);
			if (!s) return;
			const choice = await ctx.ui.select(`Remove stream "${s.name}"?`, [
				"Remove (keep worktree)",
				...(s.worktree ? ["Remove and delete worktree (branch kept)"] : []),
				"Cancel",
			]);
			if (!choice || choice === "Cancel") return;
			try {
				await removeStream(pi, s, choice.includes("delete worktree"));
				ctx.ui.notify(`Removed "${s.name}"`, "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			}
		}
	};

	pi.registerCommand("streams", {
		description: "Open the streams dashboard (parallel work streams)",
		handler: async (_args, ctx) => openDashboard(ctx),
	});

	pi.registerShortcut("ctrl+shift+s", {
		description: "Open the streams dashboard",
		handler: async () => {
			pi.sendUserMessage("/streams", { expandPromptTemplates: true });
		},
	});
}

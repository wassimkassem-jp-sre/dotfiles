/**
 * Shared, process-global state for the streams extension.
 *
 * Pi tears down and re-binds the extension runtime on every session switch
 * (/resume, /new, switchSession). Child processes must survive that, so all
 * mutable state hangs off a globalThis symbol instead of module-level variables.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { StreamClient } from "./rpc.ts";

export type StreamState =
	| "starting"
	| "running"
	| "needs-input"
	| "idle"
	| "attached" // the main TUI currently owns this session
	| "stopped" // no child process; session persisted on disk
	| "error";

/** Persisted part of a stream. */
export interface StreamRecord {
	name: string;
	task: string;
	cwd: string;
	worktree?: { repoRoot: string; branch: string; path: string };
	sessionFile?: string;
	agent?: string;
	model?: string;
	thinking?: ThinkingLevel;
	tools?: string[];
	/** quay task this stream works on */
	taskId?: number;
	createdAt: number;
}

export interface Stream extends StreamRecord {
	state: StreamState;
	client?: StreamClient;
	lastActivity: string;
	lastError?: string;
	cost: number;
	turns: number;
	updatedAt: number;
	/** Finished since the user last looked at it. */
	unseen: boolean;
}

export interface Shared {
	loaded: boolean;
	streams: Map<string, Stream>;
	hubSessionFile?: string;
	ctx?: ExtensionContext;
	pi?: ExtensionAPI;
	listeners: Set<() => void>;
}

const KEY = Symbol.for("pi.streams.shared");

export function shared(): Shared {
	const g = globalThis as unknown as Record<symbol, Shared | undefined>;
	if (!g[KEY]) {
		g[KEY] = { loaded: false, streams: new Map(), listeners: new Set() };
	}
	return g[KEY]!;
}

export function streamsDir(): string {
	const dir = path.join(getAgentDir(), "streams");
	fs.mkdirSync(dir, { recursive: true });
	return dir;
}

function registryPath(): string {
	return path.join(streamsDir(), "registry.json");
}

export function loadRegistry(): void {
	const S = shared();
	if (S.loaded) return;
	S.loaded = true;
	try {
		const raw = fs.readFileSync(registryPath(), "utf8");
		const records = JSON.parse(raw) as StreamRecord[];
		for (const r of records) {
			if (S.streams.has(r.name)) continue;
			S.streams.set(r.name, {
				...r,
				state: "stopped",
				lastActivity: "",
				cost: 0,
				turns: 0,
				updatedAt: r.createdAt,
				unseen: false,
			});
		}
	} catch {
		// no registry yet
	}
}

export function saveRegistry(): void {
	const S = shared();
	const records: StreamRecord[] = [...S.streams.values()].map((s) => ({
		name: s.name,
		task: s.task,
		cwd: s.cwd,
		worktree: s.worktree,
		sessionFile: s.sessionFile,
		agent: s.agent,
		model: s.model,
		thinking: s.thinking,
		tools: s.tools,
		taskId: s.taskId,
		createdAt: s.createdAt,
	}));
	try {
		fs.writeFileSync(registryPath(), JSON.stringify(records, null, 2));
	} catch {
		// best effort
	}
}

export function touch(stream?: Stream): void {
	if (stream) stream.updatedAt = Date.now();
	for (const l of [...shared().listeners]) {
		try {
			l();
		} catch {
			// ignore listener errors
		}
	}
}

export function findBySessionFile(file: string | undefined): Stream | undefined {
	if (!file) return undefined;
	for (const s of shared().streams.values()) {
		if (s.sessionFile && path.resolve(s.sessionFile) === path.resolve(file)) return s;
	}
	return undefined;
}

export function sanitizeName(name: string): string {
	return name
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9._-]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 40);
}

/**
 * Minimal RPC client for a background `pi --mode rpc` child.
 *
 * Pi's exported RpcClient hardcodes `node dist/cli.js`, does not expose stdin
 * for extension_ui_response records, and SIGKILLs after 1s. This client:
 *   - spawns pi the same way the running pi was started
 *   - forwards every non-response record (session events and extension UI
 *     requests) to listeners
 *   - shuts down by closing stdin first (orderly), then escalates
 */

import { type ChildProcess, spawn } from "node:child_process";
import * as fs from "node:fs";

export type RpcRecord = Record<string, unknown> & { type: string };
export type RpcListener = (record: RpcRecord) => void;

export interface StreamClientOptions {
	cwd: string;
	args: string[];
	env?: Record<string, string>;
}

function piInvocation(extra: string[]): { command: string; args: string[] } {
	const script = process.argv[1];
	if (script && !script.startsWith("/$bunfs/") && fs.existsSync(script)) {
		return { command: process.execPath, args: [script, ...extra] };
	}
	return { command: "pi", args: extra };
}

export class StreamClient {
	private proc: ChildProcess | null = null;
	private buffer = "";
	private seq = 0;
	private pending = new Map<string, { resolve: (v: RpcRecord) => void; reject: (e: Error) => void }>();
	private listeners = new Set<RpcListener>();
	private stderrTail = "";
	exited = false;
	exitCode: number | null = null;
	exitSignal: NodeJS.Signals | null = null;
	/** Set by stop()/kill() so exit handlers can tell intentional shutdown from a crash. */
	stopping = false;

	constructor(private readonly options: StreamClientOptions) {}

	onRecord(listener: RpcListener): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	getStderr(): string {
		return this.stderrTail;
	}

	async start(): Promise<void> {
		const inv = piInvocation(["--mode", "rpc", ...this.options.args]);
		const proc = spawn(inv.command, inv.args, {
			cwd: this.options.cwd,
			env: { ...process.env, ...this.options.env },
			stdio: ["pipe", "pipe", "pipe"],
			shell: false,
		});
		this.proc = proc;

		proc.stdout?.setEncoding("utf8");
		proc.stdout?.on("data", (chunk: string) => {
			const lines = chunk.split("\n");
			lines[0] = this.buffer + lines[0];
			this.buffer = lines.pop() ?? "";
			for (const line of lines) this.handleLine(line);
		});
		proc.stderr?.setEncoding("utf8");
		proc.stderr?.on("data", (chunk: string) => {
			this.stderrTail = (this.stderrTail + chunk).slice(-4000);
		});
		proc.on("exit", (code, signal) => {
			this.exited = true;
			this.exitCode = code;
			this.exitSignal = signal;
			if (this.buffer.trim()) this.handleLine(this.buffer);
			const err = new Error(`stream process exited (code=${code} signal=${signal})`);
			for (const p of this.pending.values()) p.reject(err);
			this.pending.clear();
			this.emit({ type: "__exit", code, signal, intentional: this.stopping });
		});
		proc.on("error", (error) => {
			this.exited = true;
			this.stderrTail += `\nspawn error: ${error.message}`;
			this.emit({ type: "__exit", code: null, signal: null, intentional: this.stopping, error: error.message });
		});

		// Give it a moment to fail fast on bad args.
		await new Promise((r) => setTimeout(r, 150));
		if (this.exited) {
			throw new Error(`stream process failed to start: ${this.stderrTail.trim() || "unknown error"}`);
		}
	}

	private emit(record: RpcRecord): void {
		for (const l of [...this.listeners]) {
			try {
				l(record);
			} catch {
				// listener errors must not break the reader
			}
		}
	}

	private handleLine(line: string): void {
		if (!line.trim()) return;
		let data: RpcRecord;
		try {
			data = JSON.parse(line) as RpcRecord;
		} catch {
			return;
		}
		const id = typeof data.id === "string" ? data.id : undefined;
		if (data.type === "response" && id && this.pending.has(id)) {
			const p = this.pending.get(id)!;
			this.pending.delete(id);
			p.resolve(data);
			return;
		}
		this.emit(data);
	}

	/** Write a raw record (used for extension_ui_response). */
	write(record: Record<string, unknown>): void {
		if (!this.proc?.stdin || this.exited) return;
		this.proc.stdin.write(`${JSON.stringify(record)}\n`);
	}

	async send<T = unknown>(command: Record<string, unknown>, timeoutMs = 30_000): Promise<T> {
		if (!this.proc || this.exited) throw new Error("stream process is not running");
		const id = `s${++this.seq}`;
		const response = await new Promise<RpcRecord>((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`rpc ${String(command.type)} timed out`));
			}, timeoutMs);
			this.pending.set(id, {
				resolve: (v) => {
					clearTimeout(timer);
					resolve(v);
				},
				reject: (e) => {
					clearTimeout(timer);
					reject(e);
				},
			});
			this.write({ ...command, id });
		});
		if (response.success === false) {
			throw new Error(String(response.error ?? `rpc ${String(command.type)} failed`));
		}
		return response.data as T;
	}

	/** Orderly shutdown: close stdin, wait, then escalate. */
	async stop(): Promise<void> {
		const proc = this.proc;
		if (!proc || this.exited) return;
		this.stopping = true;
		const exited = new Promise<void>((resolve) => proc.once("exit", () => resolve()));
		const wait = (ms: number) => Promise.race([exited, new Promise<boolean>((r) => setTimeout(() => r(true), ms))]);

		try {
			proc.stdin?.end();
		} catch {
			// ignore
		}
		if ((await wait(5000)) === true && !this.exited) proc.kill("SIGTERM");
		if ((await wait(3000)) === true && !this.exited) proc.kill("SIGKILL");
		await exited;
	}

	kill(): void {
		this.stopping = true;
		if (this.proc && !this.exited) this.proc.kill("SIGKILL");
	}
}

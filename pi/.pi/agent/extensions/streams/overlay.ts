/**
 * The /streams dashboard overlay.
 */

import type { ExtensionCommandContext, Theme } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { currentStream, interruptStream, stopStream } from "./manager.ts";
import { shared, type Stream, type StreamState } from "./state.ts";

export type OverlayAction = { type: "dropin"; name: string } | { type: "hub" } | { type: "remove"; name: string };

type Row = { kind: "hub" } | { kind: "stream"; stream: Stream };

const STATE_ICON: Record<StreamState, { icon: string; color: string }> = {
	starting: { icon: "◌", color: "muted" },
	running: { icon: "●", color: "accent" },
	"needs-input": { icon: "?", color: "warning" },
	idle: { icon: "✓", color: "success" },
	attached: { icon: "◉", color: "accent" },
	stopped: { icon: "○", color: "dim" },
	error: { icon: "✗", color: "error" },
};

function age(ms: number): string {
	const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
	if (s < 60) return `${s}s`;
	if (s < 3600) return `${Math.floor(s / 60)}m`;
	if (s < 86400) return `${Math.floor(s / 3600)}h`;
	return `${Math.floor(s / 86400)}d`;
}

function sortedStreams(): Stream[] {
	const order: StreamState[] = ["needs-input", "attached", "running", "starting", "idle", "error", "stopped"];
	return [...shared().streams.values()].sort((a, b) => {
		const d = order.indexOf(a.state) - order.indexOf(b.state);
		return d !== 0 ? d : b.updatedAt - a.updatedAt;
	});
}

export function createOverlay(ctx: ExtensionCommandContext) {
	return (
		tui: { requestRender: () => void },
		theme: Theme,
		_keybindings: unknown,
		done: (value: OverlayAction | undefined) => void,
	) => {
		const S = shared();
		const inStream = currentStream(ctx);
		let selected = 0;
		let cache: { width: number; lines: string[] } | undefined;
		let flash = "";

		const rows = (): Row[] => {
			const list: Row[] = inStream ? [{ kind: "hub" }] : [];
			for (const s of sortedStreams()) list.push({ kind: "stream", stream: s });
			return list;
		};
		const invalidate = () => {
			cache = undefined;
		};
		const refresh = () => {
			invalidate();
			tui.requestRender();
		};
		const unsubscribe = (() => {
			S.listeners.add(refresh);
			return () => S.listeners.delete(refresh);
		})();
		const finish = (value: OverlayAction | undefined) => {
			unsubscribe();
			done(value);
		};
		// Opening the dashboard counts as "seeing" finished streams.
		for (const s of S.streams.values()) s.unseen = false;

		const pad = (s: string, len: number) => s + " ".repeat(Math.max(0, len - visibleWidth(s)));
		const fit = (s: string, len: number) => pad(truncateToWidth(s, len), len);

		return {
			render(width: number): string[] {
				if (cache && cache.width === width) return cache.lines;
				const innerW = Math.max(20, width - 2);
				const border = (s: string) => theme.fg("border", s);
				const row = (content: string) => border("│") + fit(content, innerW) + border("│");
				const lines: string[] = [];
				lines.push(border(`╭${"─".repeat(innerW)}╮`));
				lines.push(row(` ${theme.bold(theme.fg("accent", "streams"))}${theme.fg("dim", `  ${S.streams.size} total`)}`));
				lines.push(row(""));

				const list = rows();
				if (list.length === 0) {
					lines.push(row(theme.fg("dim", '  none yet — ask the hub: "start a stream that …"')));
				}
				const nameW = Math.min(24, Math.max(6, ...list.map((r) => (r.kind === "stream" ? r.stream.name.length + (r.stream.taskId ? String(r.stream.taskId).length + 2 : 0) : 3))));
				const stateW = 11;
				const costW = 8;
				const ageW = 4;
				const activityW = Math.max(8, innerW - 2 - 2 - nameW - 1 - stateW - 1 - costW - 1 - ageW - 1);

				list.forEach((r, i) => {
					const isSel = i === selected;
					const cursor = isSel ? theme.fg("accent", "▶ ") : "  ";
					if (r.kind === "hub") {
						lines.push(row(`${cursor}${fit(theme.fg("accent", "← hub"), nameW)} ${theme.fg("dim", "back to the main session")}`));
						return;
					}
					const s = r.stream;
					const si = STATE_ICON[s.state];
					const nameStr = (isSel ? theme.bold(s.name) : s.name) + (s.taskId ? theme.fg("dim", ` #${s.taskId}`) : "");
					const stateStr = theme.fg(si.color as "accent", `${si.icon} ${s.state}`);
					const activity = s.state === "error" && s.lastError ? theme.fg("error", s.lastError) : theme.fg("muted", s.lastActivity);
					const cost = theme.fg("dim", s.cost > 0 ? `$${s.cost.toFixed(2)}` : "");
					lines.push(
						row(
							`${cursor}${fit(nameStr, nameW)} ${fit(stateStr, stateW)} ${fit(activity, activityW)} ${fit(cost, costW)} ${fit(theme.fg("dim", age(s.updatedAt)), ageW)}`,
						),
					);
				});

				const sel = list[selected];
				lines.push(row(""));
				if (sel?.kind === "stream") {
					const s = sel.stream;
					lines.push(row(`  ${theme.fg("dim", "task:")} ${theme.fg("muted", s.task.replace(/\s+/g, " "))}`));
					lines.push(
						row(
							`  ${theme.fg("dim", "cwd: ")} ${theme.fg("muted", s.worktree ? `${s.worktree.path} (${s.worktree.branch})` : s.cwd)}`,
						),
					);
					lines.push(
						row(
							`  ${theme.fg("dim", "cfg: ")} ${theme.fg("muted", [s.agent && `agent=${s.agent}`, s.model, s.thinking, s.turns ? `${s.turns} turns` : ""].filter(Boolean).join("  "))}`,
						),
					);
				}
				if (flash) lines.push(row(`  ${theme.fg("warning", flash)}`));
				lines.push(row(""));
				lines.push(
					row(
						theme.fg(
							"dim",
							"  enter open · i interrupt · s stop · d remove · h hub · esc close",
						),
					),
				);
				lines.push(border(`╰${"─".repeat(innerW)}╯`));
				cache = { width, lines };
				return lines;
			},

			handleInput(data: string): void {
				const list = rows();
				const sel = list[selected];
				flash = "";
				if (matchesKey(data, "escape") || data === "q") {
					finish(undefined);
					return;
				}
				if (matchesKey(data, "up") || data === "k") {
					selected = Math.max(0, selected - 1);
				} else if (matchesKey(data, "down") || data === "j") {
					selected = Math.min(Math.max(0, list.length - 1), selected + 1);
				} else if (matchesKey(data, "return")) {
					if (!sel) return;
					if (sel.kind === "hub") finish({ type: "hub" });
					else if (sel.stream.state === "attached") flash = "you are already in this stream";
					else finish({ type: "dropin", name: sel.stream.name });
					if (!flash) return;
				} else if (data === "h") {
					if (inStream) finish({ type: "hub" });
					else flash = "already in the hub";
					if (!flash) return;
				} else if (data === "i") {
					if (sel?.kind === "stream" && sel.stream.client) void interruptStream(sel.stream);
					else flash = "nothing to interrupt";
				} else if (data === "s") {
					if (sel?.kind === "stream" && sel.stream.client) void stopStream(sel.stream);
					else flash = "not running";
				} else if (data === "d") {
					if (sel?.kind === "stream" && sel.stream.state !== "attached") {
						finish({ type: "remove", name: sel.stream.name });
						return;
					}
					flash = "cannot remove the stream you are in";
				} else {
					return;
				}
				refresh();
			},

			invalidate,
		};
	};
}

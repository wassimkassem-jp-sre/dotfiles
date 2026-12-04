/**
 * Git worktree helpers. Each stream gets `<repo>-streams/<name>` on branch `streams/<name>`.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export async function gitRepoRoot(pi: ExtensionAPI, cwd: string): Promise<string | undefined> {
	const r = await pi.exec("git", ["rev-parse", "--show-toplevel"], { cwd, timeout: 10_000 });
	if (r.code !== 0) return undefined;
	return r.stdout.trim() || undefined;
}

export function worktreePathFor(repoRoot: string, name: string): string {
	// A worktree's --show-toplevel is the worktree itself; strip a "-streams/<x>" suffix so
	// streams started from inside a stream still land next to the main checkout.
	const parent = path.dirname(repoRoot);
	const base = path.basename(repoRoot);
	const m = parent.match(/^(.*)-streams$/);
	const mainRoot = m ? m[1]! : repoRoot;
	return path.join(`${mainRoot}-streams`, name);
}

export async function createWorktree(
	pi: ExtensionAPI,
	repoRoot: string,
	name: string,
): Promise<{ path: string; branch: string }> {
	const wtPath = worktreePathFor(repoRoot, name);
	const branch = `streams/${name}`;
	if (fs.existsSync(wtPath)) {
		return { path: wtPath, branch };
	}
	fs.mkdirSync(path.dirname(wtPath), { recursive: true });

	const branchExists =
		(await pi.exec("git", ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], { cwd: repoRoot })).code === 0;
	const args = branchExists
		? ["worktree", "add", wtPath, branch]
		: ["worktree", "add", "-b", branch, wtPath, "HEAD"];
	const r = await pi.exec("git", args, { cwd: repoRoot, timeout: 120_000 });
	if (r.code !== 0) {
		throw new Error(`git worktree add failed: ${(r.stderr || r.stdout).trim()}`);
	}
	return { path: wtPath, branch };
}

export async function removeWorktree(pi: ExtensionAPI, repoRoot: string, wtPath: string): Promise<void> {
	const r = await pi.exec("git", ["worktree", "remove", "--force", wtPath], { cwd: repoRoot, timeout: 60_000 });
	if (r.code !== 0) {
		throw new Error(`git worktree remove failed: ${(r.stderr || r.stdout).trim()}`);
	}
}

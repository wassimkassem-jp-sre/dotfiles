/**
 * Agent profile discovery: ~/.pi/agent/agents/*.md with YAML frontmatter
 * (same format as pi's subagent example).
 *
 * ---
 * name: reviewer
 * description: Code review
 * tools: read, grep, find, ls
 * model: anthropic/claude-sonnet-4-5
 * thinking: medium
 * ---
 * System prompt body...
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { getAgentDir, parseFrontmatter } from "@earendil-works/pi-coding-agent";

export interface AgentProfile {
	name: string;
	description: string;
	tools?: string[];
	model?: string;
	thinking?: ThinkingLevel;
	systemPrompt: string;
	filePath: string;
}

type Frontmatter = {
	name?: unknown;
	description?: unknown;
	tools?: unknown;
	model?: unknown;
	thinking?: unknown;
};

function parseToolList(value: unknown): string[] | undefined {
	const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
	const tools = raw
		.filter((t): t is string => typeof t === "string")
		.map((t) => t.trim())
		.filter(Boolean);
	return tools.length > 0 ? tools : undefined;
}

export function agentsDir(): string {
	return path.join(getAgentDir(), "agents");
}

export function discoverAgents(): AgentProfile[] {
	const dir = agentsDir();
	if (!fs.existsSync(dir)) return [];
	const out: AgentProfile[] = [];
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (!entry.name.endsWith(".md")) continue;
		const filePath = path.join(dir, entry.name);
		let content: string;
		try {
			content = fs.readFileSync(filePath, "utf8");
		} catch {
			continue;
		}
		const { frontmatter, body } = parseFrontmatter<Frontmatter>(content);
		if (typeof frontmatter.name !== "string" || typeof frontmatter.description !== "string") continue;
		out.push({
			name: frontmatter.name,
			description: frontmatter.description,
			tools: parseToolList(frontmatter.tools),
			model: typeof frontmatter.model === "string" ? frontmatter.model : undefined,
			thinking: typeof frontmatter.thinking === "string" ? (frontmatter.thinking as ThinkingLevel) : undefined,
			systemPrompt: body.trim(),
			filePath,
		});
	}
	return out;
}

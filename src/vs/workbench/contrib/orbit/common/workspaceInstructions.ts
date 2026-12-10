/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

// Workspace instruction files ("rules") that are injected into every model request.
//
// Two file names are supported at each workspace root, in this order:
//   1. `.asterrules` (Aster's own format)
//   2. `AGENTS.md`   (the Codex/other-agent convention)
//
// Pure helpers only: file IO is injected as a callback so the ordering, dedupe, empty-state
// and truncation rules stay unit-testable without a workbench or a real file system.
//
// Design constraints that matter:
// - Missing files are a normal state, not an error: they contribute nothing and must not emit
//   an empty header or a placeholder.
// - Nothing is cached here. The caller reads from disk on every request so deleting a file
//   stops it from being injected on the very next turn.

import { URI } from '../../../../base/common/uri.js';

/** Rule file that Aster has always read. */
export const WORKSPACE_RULES_FILE_NAME = '.asterrules';
/** Rule file shared with other coding agents. */
export const AGENT_RULES_FILE_NAME = 'AGENTS.md';

/** Total character budget for all injected instructions in one request. */
export const MAX_WORKSPACE_INSTRUCTIONS_CHARS = 32_000;

export const WORKSPACE_INSTRUCTIONS_HEADER = 'WORKSPACE INSTRUCTIONS';

export const WORKSPACE_INSTRUCTIONS_TRUNCATION_MARKER = '\n\n[Workspace instructions truncated: character limit reached]';

export type WorkspaceInstructionSection = {
	/** Where the text came from: a fixed label for settings, otherwise the file path. */
	label: string;
	content: string;
};

/**
 * Strip a leading UTF-8 BOM and surrounding whitespace.
 * Returns undefined for empty/whitespace-only input so callers can skip it.
 */
export function normalizeInstructionText(text: string | null | undefined): string | undefined {
	if (typeof text !== 'string') return undefined;
	const withoutBom = text.replace(/^\uFEFF/, '');
	const trimmed = withoutBom.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Collect the instruction sections in injection order for one request:
 * global settings first, then each workspace folder's `.asterrules` and `AGENTS.md`.
 *
 * `readTextFile` should resolve `null` when a file is absent (or unreadable) — this function
 * also tolerates a rejecting reader so one bad file cannot drop the others.
 */
export async function collectWorkspaceInstructionSections(opts: {
	globalInstructions: string | undefined;
	workspaceFolderUris: readonly URI[];
	readTextFile: (uri: URI) => Promise<string | null>;
}): Promise<WorkspaceInstructionSection[]> {
	const sections: WorkspaceInstructionSection[] = [];

	const globalText = normalizeInstructionText(opts.globalInstructions);
	if (globalText) {
		sections.push({ label: 'Global AI Instructions', content: globalText });
	}

	const seenFolders = new Set<string>();
	for (const folderUri of opts.workspaceFolderUris) {
		const folderKey = folderUri.toString();
		if (seenFolders.has(folderKey)) continue; // same folder passed twice (path/URI aliases)
		seenFolders.add(folderKey);

		for (const fileName of [WORKSPACE_RULES_FILE_NAME, AGENT_RULES_FILE_NAME]) {
			const uri = URI.joinPath(folderUri, fileName);
			let text: string | undefined;
			try {
				text = normalizeInstructionText(await opts.readTextFile(uri));
			}
			catch {
				// A single unreadable file must not affect the others.
				text = undefined;
			}
			if (!text) continue;
			sections.push({ label: uri.fsPath || uri.path, content: text });
		}
	}

	return sections;
}

/**
 * Render sections into the block that is appended to the system message.
 * Returns an empty string when there is nothing to inject, so callers can omit the block
 * entirely instead of shipping an empty header.
 */
export function renderWorkspaceInstructions(sections: readonly WorkspaceInstructionSection[]): string {
	const blocks = sections
		.map(section => ({ label: section.label.trim(), content: normalizeInstructionText(section.content) }))
		.filter((section): section is { label: string; content: string } => !!section.content)
		.map(section => `[${section.label || 'workspace instructions'}]\n${section.content}`);
	if (blocks.length === 0) return '';

	const full = [WORKSPACE_INSTRUCTIONS_HEADER, ...blocks].join('\n\n');
	if (full.length <= MAX_WORKSPACE_INSTRUCTIONS_CHARS) return full;

	const budget = MAX_WORKSPACE_INSTRUCTIONS_CHARS - WORKSPACE_INSTRUCTIONS_TRUNCATION_MARKER.length;
	if (budget <= 0) return WORKSPACE_INSTRUCTIONS_TRUNCATION_MARKER.trim();
	return full.slice(0, budget) + WORKSPACE_INSTRUCTIONS_TRUNCATION_MARKER;
}

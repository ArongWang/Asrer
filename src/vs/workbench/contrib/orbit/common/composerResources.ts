/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for license information.
 *--------------------------------------------------------------------------------------*/

import { URI } from '../../../../base/common/uri.js';
import { StagingSelectionItem } from './chatThreadServiceTypes.js';

/**
 * A file or folder the user dropped (or picked) into the chat composer.
 *
 * `name` / `pathLabel` are DISPLAY data only. The file is always resolved through `uri`,
 * never by looking a name up again — two files called `index.ts` are common.
 */
export type ComposerResourceKind = 'file' | 'folder';

export type ComposerResource = {
	kind: ComposerResourceKind;
	uri: URI;
	/** Shown inside the chip (basename). */
	name: string;
	/** Workspace-relative path (workspace-qualified in multi-root) shown on hover. */
	pathLabel: string;
};

export type ComposerResourceSelection =
	| Extract<StagingSelectionItem, { type: 'File' }>
	| Extract<StagingSelectionItem, { type: 'Folder' }>;

/** True for the two staging selection kinds the composer renders as inline chips. */
export const isResourceStagingSelection = (selection: StagingSelectionItem): selection is ComposerResourceSelection =>
	selection.type === 'File' || selection.type === 'Folder';

export const composerResourceKindOfSelection = (selection: ComposerResourceSelection): ComposerResourceKind =>
	selection.type === 'File' ? 'file' : 'folder';

export const composerResourceKey = (resource: { kind: ComposerResourceKind; uri: URI }): string =>
	`${resource.kind}:${resource.uri.toString()}`;

export const composerResourceFromSelection = (
	selection: ComposerResourceSelection,
	pathLabel: string,
): ComposerResource => {
	const kind = composerResourceKindOfSelection(selection);
	return {
		kind,
		uri: selection.uri,
		name: composerResourceBasename(selection.uri),
		pathLabel,
	};
};

export const composerResourceToSelection = (
	resource: ComposerResource,
	language: string,
): ComposerResourceSelection => resource.kind === 'folder'
	? { type: 'Folder', uri: resource.uri, language: undefined, state: undefined }
	: { type: 'File', uri: resource.uri, language, state: { wasAddedAsCurrentFile: false } };

/** Last path segment, tolerant of trailing slashes (folders). */
export const composerResourceBasename = (uri: URI): string => {
	const path = uri.path.replace(/\/+$/, '');
	const segment = path.slice(path.lastIndexOf('/') + 1);
	return segment || uri.fsPath || path || 'resource';
};

/**
 * Path shown in the chip tooltip: workspace-relative, prefixed with the workspace folder
 * name only when the window has more than one root (otherwise relative paths are unique).
 */
export const composerResourcePathLabel = (
	uri: URI,
	workspaceFolders: readonly { name: string; uri: URI }[],
): string => {
	const fsPath = uri.fsPath || uri.path;
	if (workspaceFolders.length === 0) {
		return fsPath;
	}
	const sorted = [...workspaceFolders].sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length);
	const folder = sorted.find(candidate => {
		const root = candidate.uri.fsPath.replace(/\/+$/, '');
		return fsPath === root || fsPath.startsWith(`${root}/`);
	});
	if (!folder) {
		return fsPath;
	}
	const root = folder.uri.fsPath.replace(/\/+$/, '');
	const relative = fsPath.slice(root.length).replace(/^\/+/, '');
	const withFolders = workspaceFolders.length > 1 ? `${folder.name}/${relative}` : relative;
	return withRelativeFallback(withFolders, fsPath);
};

const withRelativeFallback = (relative: string, absolute: string): string => relative.length > 0 ? relative : absolute;

/**
 * Parse a `text/uri-list` payload. RFC 2483 allows comment lines (`#...`) and blank lines,
 * and VS Code's explorer adds both — they must never become chips.
 */
export const parseComposerUriList = (raw: string | null | undefined): URI[] => {
	if (!raw) {
		return [];
	}
	const out: URI[] = [];
	for (const line of raw.split(/\r?\n/)) {
		const candidate = line.trim();
		if (!candidate || candidate.startsWith('#')) {
			continue;
		}
		// Entries must be real URIs; `URI.parse` happily accepts scheme-less text, which
		// would turn a stray line of prose into a bogus chip.
		if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
			continue;
		}
		try {
			out.push(URI.parse(candidate));
		} catch {
			// Ignore unparsable entries instead of failing the whole drop.
		}
	}
	return out;
};

/**
 * Aster's own explorer drag payload is a JSON array of resources (`{ uri }` or a bare uri
 * string); accept both shapes.
 */
export const parseComposerResourceJson = (raw: string | null | undefined): URI[] => {
	if (!raw) {
		return [];
	}
	try {
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return [];
		}
		const out: URI[] = [];
		for (const item of parsed) {
			const value = typeof item === 'string' ? item : item?.uri;
			if (typeof value !== 'string' || !value) {
				continue;
			}
			try {
				out.push(URI.parse(value));
			} catch {
				// skip
			}
		}
		return out;
	} catch {
		return [];
	}
};

export const dedupeComposerUris = (uris: readonly URI[]): URI[] => {
	const seen = new Set<string>();
	const out: URI[] = [];
	for (const uri of uris) {
		const key = uri.toString();
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		out.push(uri);
	}
	return out;
};

/**
 * Append newly dropped/picked resources to the staged selections. Existing resources are
 * kept (dragging a second file must not evict the first) and duplicates are ignored.
 */
export const addComposerResources = (
	selections: readonly StagingSelectionItem[],
	added: readonly ComposerResource[],
	languageOf: (uri: URI) => string,
): StagingSelectionItem[] => {
	const existing = new Set(
		selections
			.filter(isResourceStagingSelection)
			.map(selection => composerResourceKey({
				kind: composerResourceKindOfSelection(selection),
				uri: selection.uri,
			})),
	);
	const appended = added
		.filter(resource => !existing.has(composerResourceKey(resource)))
		.map(resource => composerResourceToSelection(resource, languageOf(resource.uri)));
	return appended.length === 0 ? [...selections] : [...selections, ...appended];
};

export const removeComposerResources = (
	selections: readonly StagingSelectionItem[],
	resources: readonly ComposerResource[],
): StagingSelectionItem[] => {
	const keys = new Set(resources.map(composerResourceKey));
	return selections.filter(selection => {
		if (!isResourceStagingSelection(selection)) {
			return true;
		}
		return !keys.has(composerResourceKey({
			kind: composerResourceKindOfSelection(selection),
			uri: selection.uri,
		}));
	});
};

/** Escapes text for use inside HTML text nodes and quoted attributes. */
export const escapeComposerHtml = (value: string): string =>
	value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');

/**
 * The DOM markup for one inline chip.
 *
 * Rendered imperatively (inside a contentEditable) rather than as a React child: React must
 * not reconcile the text the user is typing, and chips are inserted/removed by the browser's
 * own editing commands so undo/redo keeps working.
 *
 * Styling hooks are data attributes on purpose — a class name could be rewritten by
 * scope-tailwind, an attribute cannot.
 */
export const buildComposerChipHtml = (
	resource: ComposerResource,
	iconClassNames: readonly string[],
): string => {
	const name = escapeComposerHtml(resource.name);
	const pathLabel = escapeComposerHtml(resource.pathLabel);
	const uri = escapeComposerHtml(resource.uri.toString());
	const kind = resource.kind;
	const kindLabel = kind === 'folder' ? 'folder' : 'file';
	const iconClasses = iconClassNames.map(escapeComposerHtml).join(' ');
	/** Focusable so the accessible label/title exposes the path to keyboard users too. */
	return `<span data-composer-chip="true" data-chip-kind="${kind}" data-chip-uri="${uri}" data-chip-name="${name}" data-chip-path="${pathLabel}" contenteditable="false" tabindex="0" title="${pathLabel}" aria-label="${name}, ${kindLabel}, ${pathLabel}">`
		+ `<span data-composer-chip-icon="true" class="edit-tool-file-icon show-file-icons edit-tool-file-icon--sm"><span class="monaco-icon-label ${iconClasses}"></span></span>`
		+ `<span data-composer-chip-label="true">${name}</span>`
		+ `</span>`;
};

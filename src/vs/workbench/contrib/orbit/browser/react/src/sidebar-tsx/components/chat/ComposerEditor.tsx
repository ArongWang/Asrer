/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for license information.
 *--------------------------------------------------------------------------------------*/

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileKind } from '../../../../../../../../../platform/files/common/files.js';
import { URI } from '../../../../../../../../../base/common/uri.js';
import { parse as parseMarshalledData } from '../../../../../../../../../base/common/marshalling.js';
import { getIconClasses } from '../../../../../../../../../editor/common/services/getIconClasses.js';
import {
	ComposerResource,
	composerResourceBasename,
	composerResourcePathLabel,
	dedupeComposerUris,
	parseComposerResourceJson,
	parseComposerUriList,
} from '../../../../../../common/composerResources.js';
import type { SlashMenuItem } from '../../../util/slashMenu/types.js';
import { listSlashCategories } from '../../../util/slashMenu/registry.js';
import { isSubsequence, scoreSubsequence } from '../../../util/slashMenu/fuzzy.js';
import { listSkills, onSkillsChanged } from '../../../../../../common/skillRegistry.js';
import type { SkillDefinition } from '../../../../../../common/orbitSkillTypes.js';
import { useAccessor, useSettingsState } from '../../../util/services.js';
import { focusInConnectedWindow, getConnectedDocument } from '../../../util/helpers.js';
import { searchComposerResources, ComposerResourceOption } from '../../../util/inputs.js';
import { VsCodeFileIcon } from '../../utils/fileIcons.js';

/** Imperative API the chat composer uses to read/clear the editor. */
export type ComposerEditorFns = {
	/** Plain text of the message (inline chip names are part of it). */
	getText: () => string;
	getResources: () => ComposerResource[];
	setText: (text: string) => void;
	clear: () => void;
	focus: () => void;
};

export type ComposerEditorChange = {
	text: string;
	resources: ComposerResource[];
};

export type ComposerEditorProps = {
	placeholder: string;
	className?: string;
	/** Text restored on mount (draft text). Chips are restored from `resources`. */
	initText?: string;
	/** The single source of truth for inline file/folder chips. */
	resources: readonly ComposerResource[];
	/** False when the active execution target cannot accept context attachments. */
	allowResourceDrop?: boolean;
	onBlockedResourceDrop?: () => void;
	onChange?: (change: ComposerEditorChange) => void;
	onAddResources?: (resources: ComposerResource[]) => void;
	onRemoveResources?: (resources: ComposerResource[]) => void;
	onSubmit?: () => void;
	onPasteImages?: (files: File[]) => void;
	onDropImages?: (files: File[]) => void;
	/** Escape with no suggestion menu open (used to stop a running turn). */
	onEscape?: () => void;
	enableMentions?: boolean;
	enableSlashCommands?: boolean;
	disabled?: boolean;
	threadId?: string;
	composerSurface?: 'ide' | 'agent-main' | 'agent-side';
	fnsRef?: { current: ComposerEditorFns | null };
	/** Focus/measure handle for the chat surface (replaces the old textarea ref). */
	editorRef?: { current: HTMLDivElement | null };
	onFocus?: () => void;
};

type TriggerMenu =
	| { kind: 'mention'; query: string; startNode: Node; startOffset: number }
	| { kind: 'slash'; query: string; startNode: Node; startOffset: number };

const ZERO_WIDTH_SPACE = '\u200B';
const CHIP_SELECTOR = '[data-composer-chip="true"]';
const MAX_MENTION_RESULTS = 30;

const resourceFromChip = (chip: HTMLElement): ComposerResource | null => {
	const uriString = chip.dataset.chipUri;
	const kind = chip.dataset.chipKind;
	if (!uriString || (kind !== 'file' && kind !== 'folder')) {
		return null;
	}
	try {
		const uri = URI.parse(uriString);
		return {
			kind,
			uri,
			name: chip.dataset.chipName || composerResourceBasename(uri),
			pathLabel: chip.dataset.chipPath || uriString,
		};
	} catch {
		return null;
	}
};

const collectChips = (root: HTMLElement): HTMLElement[] =>
	Array.from(root.querySelectorAll<HTMLElement>(CHIP_SELECTOR));

/** Plain text of the editor: chips contribute their display name, blocks/newlines become `\n`. */
const readEditorText = (root: HTMLElement): string => {
	let text = '';
	const walk = (node: Node): void => {
		if (node.nodeType === Node.TEXT_NODE) {
			text += (node.nodeValue ?? '').replace(new RegExp(ZERO_WIDTH_SPACE, 'g'), '');
			return;
		}
		if (node.nodeType !== Node.ELEMENT_NODE) {
			return;
		}
		const element = node as HTMLElement;
		if (element.dataset.composerChip === 'true') {
			text += element.dataset.chipName ?? '';
			return;
		}
		if (element.tagName === 'BR') {
			text += '\n';
			return;
		}
		const isBlock = element.tagName === 'DIV' || element.tagName === 'P';
		if (isBlock && text.length > 0 && !text.endsWith('\n')) {
			text += '\n';
		}
		element.childNodes.forEach(walk);
	};
	root.childNodes.forEach(walk);
	return text;
};

const caretIsInside = (root: HTMLElement, selection: Selection | null): selection is Selection => {
	if (!selection || !selection.anchorNode) {
		return false;
	}
	return root.contains(selection.anchorNode);
};

/** The character immediately before a collapsed caret, if it lives in a text node. */
const charBeforeCaret = (root: HTMLElement): { char: string; node: Text; offset: number } | null => {
	const selection = getConnectedDocument(root).getSelection();
	if (!caretIsInside(root, selection) || !selection.isCollapsed) {
		return null;
	}
	const node = selection.anchorNode;
	const offset = selection.anchorOffset;
	if (node && node.nodeType === Node.TEXT_NODE) {
		const textNode = node as Text;
		if (offset > 0) {
			return { char: textNode.nodeValue?.[offset - 1] ?? '', node: textNode, offset: offset - 1 };
		}
		return null;
	}
	return null;
};

const selectionRangeTo = (root: HTMLElement, startNode: Node, startOffset: number): Range | null => {
	const doc = getConnectedDocument(root);
	const selection = doc.getSelection();
	if (!caretIsInside(root, selection)) {
		return null;
	}
	const range = doc.createRange();
	try {
		range.setStart(startNode, startOffset);
		range.setEnd(selection.anchorNode as Node, selection.anchorOffset);
	} catch {
		return null;
	}
	return range;
};

const applyRange = (root: HTMLElement, range: Range): void => {
	const doc = getConnectedDocument(root);
	focusInConnectedWindow(root);
	const selection = doc.getSelection();
	selection?.removeAllRanges();
	selection?.addRange(range);
};

const runEditingCommand = (root: HTMLElement, command: 'insertHTML' | 'insertText', value: string): void => {
	const doc = getConnectedDocument(root);
	const selection = doc.getSelection();
	const initialRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
	const isInsideRoot = (range: Range | null): range is Range => !!range
		&& root.contains(range.startContainer)
		&& root.contains(range.endContainer);
	const savedRange = isInsideRoot(initialRange) ? initialRange : null;

	focusInConnectedWindow(root);
	try {
		// execCommand preserves the browser's native undo stack when supported.
		if (doc.execCommand(command, false, value)) {
			return;
		}
	} catch {
		// Fall through to the DOM range insertion below.
	}

	// Chromium/Electron can return false without throwing (notably on clipboard paste).
	// Since the paste event is already prevented, explicitly insert the plain text or it is lost.
	const currentSelection = doc.getSelection();
	const currentRange = currentSelection?.rangeCount ? currentSelection.getRangeAt(0) : null;
	const range = isInsideRoot(currentRange) ? currentRange : savedRange ?? doc.createRange();
	if (!isInsideRoot(currentRange) && !savedRange) {
		range.selectNodeContents(root);
		range.collapse(false);
	}
	range.deleteContents();
	const insertedNode = doc.createTextNode(command === 'insertText' ? value : '');
	range.insertNode(insertedNode);
	range.setStartAfter(insertedNode);
	range.collapse(true);
	currentSelection?.removeAllRanges();
	currentSelection?.addRange(range);
};

export const ComposerEditor = ({
	placeholder,
	className = '',
	initText,
	resources,
	allowResourceDrop = true,
	onBlockedResourceDrop,
	onChange,
	onAddResources,
	onRemoveResources,
	onSubmit,
	onPasteImages,
	onDropImages,
	onEscape,
	enableMentions = true,
	enableSlashCommands = true,
	disabled = false,
	threadId,
	composerSurface,
	fnsRef,
	editorRef,
	onFocus,
}: ComposerEditorProps) => {
	const accessor = useAccessor();
	const modelService = accessor.get('IModelService');
	const languageService = accessor.get('ILanguageService');
	const fileService = accessor.get('IFileService');
	const workspaceService = accessor.get('IWorkspaceContextService');
	const chatThreadService = accessor.get('IChatThreadService');
	const settingsState = useSettingsState();

	// Live skills snapshot so the `/` menu matches the classic composer's menu.
	const [skills, setSkills] = useState<SkillDefinition[]>(() => listSkills());
	useEffect(() => onSkillsChanged(() => setSkills(listSkills())), []);

	const rootRef = useRef<HTMLDivElement | null>(null);
	const [menu, setMenu] = useState<TriggerMenu | null>(null);
	const [activeIdx, setActiveIdx] = useState(0);
	const [mentionItems, setMentionItems] = useState<ComposerResourceOption[]>([]);
	const [isComposerEmpty, setIsComposerEmpty] = useState(() => !initText && resources.length === 0);
	const [isDragOver, setIsDragOver] = useState(false);
	const [dropMessage, setDropMessage] = useState<string | null>(null);
	const menuRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		const chatArea = rootRef.current?.closest<HTMLElement>('.void-chat-area');
		chatArea?.toggleAttribute('data-resource-drag-over', isDragOver);
		return () => chatArea?.removeAttribute('data-resource-drag-over');
	}, [isDragOver]);


	const iconClassesFor = useCallback((resource: ComposerResource): string[] => {
		try {
			return getIconClasses(
				modelService,
				languageService,
				resource.uri,
				resource.kind === 'folder' ? FileKind.FOLDER : FileKind.FILE,
			);
		} catch {
			return [resource.kind === 'folder' ? 'folder-icon' : 'file-icon'];
		}
	}, [modelService, languageService]);

	const createChipNode = useCallback((root: HTMLElement, resource: ComposerResource): HTMLElement | null => {
		const doc = getConnectedDocument(root);
		const chip = doc.createElement('span');
		chip.dataset.composerChip = 'true';
		chip.dataset.chipKind = resource.kind;
		chip.dataset.chipUri = resource.uri.toString();
		chip.dataset.chipName = resource.name;
		chip.dataset.chipPath = resource.pathLabel;
		chip.contentEditable = 'false';
		chip.tabIndex = 0;
		chip.title = resource.pathLabel;
		chip.setAttribute('aria-label', `${resource.name}, ${resource.kind}, ${resource.pathLabel}`);
		const removeButton = doc.createElement('button');
		removeButton.type = 'button';
		removeButton.dataset.composerChipRemove = 'true';
		removeButton.tabIndex = -1;
		removeButton.setAttribute('aria-label', `Remove ${resource.name}`);
		removeButton.title = `Remove ${resource.name}`;
		const closeIcon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
		closeIcon.setAttribute('viewBox', '0 0 12 12');
		closeIcon.setAttribute('width', '10');
		closeIcon.setAttribute('height', '10');
		closeIcon.setAttribute('aria-hidden', 'true');
		const closePath = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
		closePath.setAttribute('d', 'M3 3l6 6M9 3L3 9');
		closePath.setAttribute('fill', 'none');
		closePath.setAttribute('stroke', 'currentColor');
		closePath.setAttribute('stroke-width', '1.5');
		closePath.setAttribute('stroke-linecap', 'round');
		closeIcon.appendChild(closePath);
		removeButton.appendChild(closeIcon);
		const chipChildren: Node[] = [removeButton];
		if (resource.kind === 'file') {
			const icon = doc.createElement('span');
			icon.dataset.composerChipIcon = 'true';
			icon.className = 'edit-tool-file-icon show-file-icons edit-tool-file-icon--sm';
			const iconLabel = doc.createElement('span');
			iconLabel.className = `monaco-icon-label ${iconClassesFor(resource).join(' ')}`;
			icon.appendChild(iconLabel);
			chipChildren.push(icon);
		}
		const label = doc.createElement('span');
		label.dataset.composerChipLabel = 'true';
		label.textContent = resource.name;
		chipChildren.push(label);
		chip.append(...chipChildren);
		return chip;
	}, [iconClassesFor]);

	/** Keep a zero-width space at the very end so the caret can sit after a trailing chip. */
	const ensureTrailingTextNode = useCallback((root: HTMLElement) => {
		const doc = getConnectedDocument(root);
		const last = root.lastChild;
		if (last && last.nodeType === Node.TEXT_NODE && (last.nodeValue ?? '').includes(ZERO_WIDTH_SPACE)) {
			return;
		}
		root.appendChild(doc.createTextNode(ZERO_WIDTH_SPACE));
	}, []);

	const emitChange = useCallback(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const text = readEditorText(root);
		const chips = collectChips(root);
		const isEmpty = text.length === 0 && chips.length === 0;
		root.dataset.composerEmpty = isEmpty ? 'true' : 'false';
		setIsComposerEmpty(isEmpty);
		onChange?.({
			text,
			resources: chips.map(resourceFromChip).filter((resource): resource is ComposerResource => !!resource),
		});
	}, [onChange]);

	const initializeEditorContent = useCallback((root: HTMLElement, text: string, next: readonly ComposerResource[]) => {
		const doc = getConnectedDocument(root);
		const nextSearch = new Map<string, number>();
		const matches = next.map((resource, order) => {
			const from = nextSearch.get(resource.name) ?? 0;
			const start = text.indexOf(resource.name, from);
			if (start >= 0) nextSearch.set(resource.name, start + resource.name.length);
			return { resource, order, start };
		}).filter(match => match.start >= 0)
			.sort((a, b) => a.start - b.start || b.resource.name.length - a.resource.name.length || a.order - b.order);
		const matched = new Set<ComposerResource>();
		let cursor = 0;
		for (const match of matches) {
			if (match.start < cursor) continue;
			if (match.start > cursor) root.appendChild(doc.createTextNode(text.slice(cursor, match.start)));
			const chip = createChipNode(root, match.resource);
			if (chip) root.appendChild(chip);
			matched.add(match.resource);
			cursor = match.start + match.resource.name.length;
		}
		if (cursor < text.length) root.appendChild(doc.createTextNode(text.slice(cursor)));
		const unmatched = next.filter(resource => !matched.has(resource));
		if (unmatched.length > 0) {
			if (root.lastChild) root.appendChild(doc.createTextNode(' '));
			unmatched.forEach((resource, index) => {
				if (index > 0) root.appendChild(doc.createTextNode(' '));
				const chip = createChipNode(root, resource);
				if (chip) root.appendChild(chip);
			});
		}
		ensureTrailingTextNode(root);
	}, [createChipNode, ensureTrailingTextNode]);

	const resourcePathFor = useCallback((uri: URI): string => {
		const folders = workspaceService.getWorkspace().folders.map(folder => ({ name: folder.name, uri: folder.uri }));
		return composerResourcePathLabel(uri, folders);
	}, [workspaceService]);

	const resolveDroppedResource = useCallback(async (uri: URI): Promise<ComposerResource | null> => {
		try {
			const stat = await fileService.resolve(uri, { resolveMetadata: false });
			const kind: ComposerResource['kind'] = stat.isDirectory ? 'folder' : 'file';
			return {
				kind,
				uri,
				name: composerResourceBasename(uri),
				pathLabel: resourcePathFor(uri),
			};
		} catch {
			// A URI that cannot be resolved is not a valid file/folder attachment.
			return null;
		}
	}, [fileService, resourcePathFor]);

	const insertChipElementsAtRange = useCallback((range: Range, next: readonly ComposerResource[]) => {
		const root = rootRef.current;
		if (!root || next.length === 0) {
			return;
		}
		applyRange(root, range);
		const doc = getConnectedDocument(root);
		range.deleteContents();
		const fragment = doc.createDocumentFragment();
		next.forEach((resource, index) => {
			if (index > 0) fragment.appendChild(doc.createTextNode(' '));
			const chip = createChipNode(root, resource);
			if (chip) fragment.appendChild(chip);
		});
		const lastNode = fragment.lastChild;
		range.insertNode(fragment);
		if (lastNode) {
			range.setStartAfter(lastNode);
			range.collapse(true);
			const selection = doc.getSelection();
			selection?.removeAllRanges();
			selection?.addRange(range);
		}
		ensureTrailingTextNode(root);
	}, [createChipNode, ensureTrailingTextNode]);

	const rangeAtPoint = useCallback((clientX: number, clientY: number): Range | null => {
		const root = rootRef.current;
		if (!root) {
			return null;
		}
		const doc = getConnectedDocument(root) as Document & {
			caretRangeFromPoint?: (x: number, y: number) => Range | null;
			caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
		};
		const range = doc.caretRangeFromPoint?.(clientX, clientY)
			?? (() => {
				const position = doc.caretPositionFromPoint?.(clientX, clientY);
				if (!position) {
					return null;
				}
				const fallback = doc.createRange();
				fallback.setStart(position.offsetNode, position.offset);
				fallback.collapse(true);
				return fallback;
			})();
		if (range && root.contains(range.startContainer)) {
			return range;
		}
		return null;
	}, []);

	const rangeAtEnd = useCallback((): Range | null => {
		const root = rootRef.current;
		if (!root) {
			return null;
		}
		const doc = getConnectedDocument(root);
		const range = doc.createRange();
		range.selectNodeContents(root);
		range.collapse(false);
		return range;
	}, []);

	// Insert text/chips on mount, then mirror the staged resources (chips appended in order).
	const didMountRef = useRef(false);
	useEffect(() => {
		if (didMountRef.current) {
			return;
		}
		didMountRef.current = true;
		const root = rootRef.current;
		if (!root) {
			return;
		}
		initializeEditorContent(root, initText || '', resources);
		emitChange();

		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Drops and mention-menu selections insert chips directly into the editable DOM and update
	// thread staging in the same event. Hydration from an existing staged-selection list is
	// handled once on mount above; do not continuously reconcile React props into contentEditable
	// after typing, because the browser owns that DOM and can replace/move atom nodes itself.

	/* ------------------------------- drop / paste ------------------------------- */

	const handleDrop = useCallback(async (event: DragEvent) => {
		const dataTransfer = event.dataTransfer;
		if (!dataTransfer) {
			return;
		}
		const files = Array.from(dataTransfer.files ?? []);
		const imageFiles = files.filter(file => file.type.startsWith('image/'));
		if (imageFiles.length > 0) {
			event.preventDefault();
			event.stopPropagation();
			onDropImages?.(imageFiles);
			return;
		}

		const getTransferData = (type: string): string => {
			const actualType = Array.from(dataTransfer.types).find(candidate => candidate.toLowerCase() === type.toLowerCase());
			return actualType ? dataTransfer.getData(actualType) : '';
		};
		const plainText = getTransferData('text/plain');
		const plainPathUris = plainText
			.split(/\r?\n/)
			.map(value => value.trim())
			.filter(value => value.startsWith('/') || (value.length > 2 && value[1] === ':' && (value[2] === '/' || value[2] === String.fromCharCode(92))))
			.map(value => URI.file(value));
		const codeFilePaths = (() => {
			try {
				const paths: unknown = JSON.parse(getTransferData('CodeFiles'));
				return Array.isArray(paths)
					? paths.filter((path): path is string => typeof path === 'string' && (path.startsWith('/') || (path.length > 2 && path[1] === ':' && (path[2] === '/' || path[2] === String.fromCharCode(92))))).map(path => URI.file(path))
					: [];
			} catch {
				return [];
			}
		})();
		const codeEditorUris = (() => {
			try {
				const editors: unknown = parseMarshalledData(getTransferData('CodeEditors'));
				if (!Array.isArray(editors)) return [];
				return editors.flatMap(editor => {
					if (editor?.resource) {
						try {
							return [typeof editor.resource === 'string' ? URI.parse(editor.resource) : URI.revive(editor.resource)];
						} catch { /* Ignore malformed editor entries. */ }
					}
					return [];
				});
			} catch {
				return [];
			}
		})();
		const uris = dedupeComposerUris([
			...parseComposerUriList(getTransferData('text/uri-list')),
			...parseComposerUriList(getTransferData('application/vnd.code.uri-list')),
			...parseComposerResourceJson(getTransferData('ResourceURLs')),
			...parseComposerResourceJson(getTransferData('application/vnd.code.tree.explorerviewlet')),
			...codeEditorUris,
			...codeFilePaths,
			...plainPathUris,
			// Electron exposes the native path on File objects. Accept absolute paths only;
			// browsers otherwise expose opaque File instances that cannot be linked safely.
			...files
				.map(file => (file as File & { path?: string }).path)
				.filter((path): path is string => !!path && (path.startsWith('/') || (path.length > 2 && path[1] === ':' && (path[2] === '/' || path[2] === String.fromCharCode(92)))))
				.map(path => URI.file(path)),
		]);
		if (uris.length === 0) {
			console.warn('[Aster composer] Unrecognized drop payload', Array.from(dataTransfer.types));
			return;
		}
		event.preventDefault();
		event.stopPropagation();

		if (!allowResourceDrop) {
			onBlockedResourceDrop?.();
			return;
		}

		const root = rootRef.current;
		if (!root) {
			return;
		}
		const range = rangeAtPoint(event.clientX, event.clientY) ?? rangeAtEnd();
		if (!range) {
			return;
		}
		const droppedResults = await Promise.all(uris.map(uri => resolveDroppedResource(uri)));
		const dropped = droppedResults.filter((resource): resource is ComposerResource => !!resource);
		if (dropped.length === 0) {
			setDropMessage('无法读取拖入的文件或文件夹');
			setTimeout(() => setDropMessage(null), 2500);
			return;
		}
		insertChipElementsAtRange(range, dropped);
		onAddResources?.(dropped);
		emitChange();
		focusInConnectedWindow(root);
	}, [
		allowResourceDrop,
		resolveDroppedResource,
		insertChipElementsAtRange,
		onAddResources,
		emitChange,
		rangeAtPoint,
		rangeAtEnd,
		onBlockedResourceDrop,
		onDropImages,
	]);

	const handlePaste = useCallback((event: React.ClipboardEvent<HTMLDivElement>) => {
		const clipboard = event.clipboardData;
		if (!clipboard) {
			return;
		}
		const imageFiles = Array.from(clipboard.files ?? []).filter(file => file.type.startsWith('image/'));
		if (imageFiles.length > 0) {
			event.preventDefault();
			onPasteImages?.(imageFiles);
			return;
		}
		const text = clipboard.getData('text/plain');
		if (!text) {
			return;
		}
		// Force plain text so pasted HTML never injects foreign nodes into the editor.
		event.preventDefault();
		const root = rootRef.current;
		if (!root) {
			return;
		}
		runEditingCommand(root, 'insertText', text);
		emitChange();
	}, [onPasteImages, emitChange]);

	/* ------------------------------ suggestions ------------------------------ */

	const slashItems = useMemo<SlashMenuItem[]>(() => {
		if (menu?.kind !== 'slash') {
			return [];
		}
		const query = menu.query;
		const items = listSlashCategories().flatMap(category => category.getItems({
			accessor,
			settingsState,
			skills,
			threadId,
			composerSurface,
		}));
		if (!query) {
			return items.slice(0, 40);
		}
		return items
			.filter(item => isSubsequence(item.name, query) || (item.searchKeys?.some(key => isSubsequence(key, query)) ?? false))
			.sort((a, b) => scoreSubsequence(b.name, query) - scoreSubsequence(a.name, query))
			.slice(0, 40);
	}, [menu, accessor, settingsState, skills, threadId, composerSurface]);

	useEffect(() => {
		if (menu?.kind !== 'mention') {
			// `useAccessor()` can return a fresh wrapper on a host rerender. Do not publish
			// a fresh empty array on each effect run: that creates a passive-update loop.
			setMentionItems(current => current.length === 0 ? current : []);
			return;
		}
		let cancelled = false;
		const timer = setTimeout(() => {
			void searchComposerResources(accessor, menu.query).then(items => {
				if (!cancelled) {
					setMentionItems(items.slice(0, MAX_MENTION_RESULTS));
				}
			});
		}, 150);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [menu, accessor]);

	const resultCount = menu?.kind === 'mention' ? mentionItems.length : menu?.kind === 'slash' ? slashItems.length : 0;

	useEffect(() => {
		setActiveIdx(0);
	}, [menu?.kind, menu?.query]);

	useEffect(() => {
		if (activeIdx > resultCount - 1) {
			setActiveIdx(resultCount > 0 ? resultCount - 1 : 0);
		}
	}, [resultCount, activeIdx]);

	const openTriggerMenu = useCallback((next: TriggerMenu) => {
		setMenu(current => {
			if (current && current.kind === next.kind && current.query === next.query) {
				return current;
			}
			return next;
		});
	}, []);

	const closeTriggerMenu = useCallback(() => setMenu(null), []);

	/** Detect `@` / `/` typed right before the caret and open the matching menu. */
	const detectTrigger = useCallback(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const before = charBeforeCaret(root);
		if (!before) {
			return;
		}
		if (before.char === '@' && enableMentions) {
			openTriggerMenu({ kind: 'mention', query: '', startNode: before.node, startOffset: before.offset });
			return;
		}
		if (before.char === '/' && enableSlashCommands) {
			const textBeforeSlash = before.node.nodeValue?.slice(0, before.offset) ?? '';
			const isBoundary = before.offset === 0 || /\s/.test(textBeforeSlash.slice(-1));
			if (isBoundary) {
				openTriggerMenu({ kind: 'slash', query: '', startNode: before.node, startOffset: before.offset });
			}
		}
	}, [enableMentions, enableSlashCommands, openTriggerMenu]);

	/** Keep the open menu's query in sync with what the user typed after the trigger. */
	const syncTriggerQuery = useCallback(() => {
		const root = rootRef.current;
		if (!root || !menu) {
			return;
		}
		const range = selectionRangeTo(root, menu.startNode, menu.startOffset);
		if (!range) {
			closeTriggerMenu();
			return;
		}
		const query = range.toString().slice(1);
		if (/\s/.test(query)) {
			closeTriggerMenu();
			return;
		}
		openTriggerMenu({ ...menu, query });
	}, [menu, closeTriggerMenu, openTriggerMenu]);

	const recordSlashToken = useCallback((name: string) => {
		try {
			if (threadId) {
				const existing = chatThreadService.getThread(threadId)?.state.stagedSlashTokens ?? [];
				chatThreadService.setThreadState(threadId, { stagedSlashTokens: [...new Set([...existing, name])] });
			} else {
				chatThreadService.addStagedSlashToken(name);
			}
		} catch {
			// Non-fatal: the token still reaches the message text.
		}
	}, [chatThreadService, threadId]);

	const replaceTriggerRange = useCallback((menuState: TriggerMenu, value: string | ComposerResource, isResource: boolean) => {
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const range = selectionRangeTo(root, menuState.startNode, menuState.startOffset);
		closeTriggerMenu();
		if (!range) {
			return;
		}
		applyRange(root, range);
		if (isResource && typeof value !== 'string') {
			const chip = createChipNode(root, value);
			range.deleteContents();
			if (chip) range.insertNode(chip);
		} else {
			runEditingCommand(root, 'insertText', String(value));
		}
		ensureTrailingTextNode(root);
		emitChange();
		focusInConnectedWindow(root);
	}, [closeTriggerMenu, createChipNode, ensureTrailingTextNode, emitChange]);

	const selectMention = useCallback((option: ComposerResourceOption) => {
		if (!menu) {
			return;
		}
		const resource: ComposerResource = {
			kind: option.kind,
			uri: option.uri,
			name: option.label,
			pathLabel: option.pathLabel,
		};
		replaceTriggerRange(menu, resource, true);
		onAddResources?.([resource]);
	}, [menu, replaceTriggerRange, onAddResources]);

	const selectSlash = useCallback((item: SlashMenuItem) => {
		if (!menu) {
			return;
		}
		if (item.insertsToken) {
			recordSlashToken(item.name);
			replaceTriggerRange(menu, `${item.insertsToken.token} `, false);
			return;
		}
		closeTriggerMenu();
		item.onSelect?.({ accessor, threadId, composerSurface });
	}, [menu, replaceTriggerRange, recordSlashToken, closeTriggerMenu, accessor, threadId, composerSurface]);

	const handleMenuKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>): boolean => {
		if (!menu) {
			return false;
		}
		switch (event.key) {
			case 'ArrowDown':
				event.preventDefault();
				event.stopPropagation();
				setActiveIdx(current => (resultCount > 0 ? (current + 1) % resultCount : 0));
				return true;
			case 'ArrowUp':
				event.preventDefault();
				event.stopPropagation();
				setActiveIdx(current => (resultCount > 0 ? (current - 1 + resultCount) % resultCount : 0));
				return true;
			case 'Enter':
			case 'Tab': {
				event.preventDefault();
				event.stopPropagation();
				if (resultCount === 0) {
					closeTriggerMenu();
					return true;
				}
				if (menu.kind === 'mention') {
					const option = mentionItems[activeIdx];
					if (option) {
						selectMention(option);
					}
				} else {
					const item = slashItems[activeIdx];
					if (item) {
						selectSlash(item);
					}
				}
				return true;
			}
			case 'Escape':
				event.preventDefault();
				event.stopPropagation();
				closeTriggerMenu();
				return true;
			default:
				return false;
		}
	}, [menu, resultCount, mentionItems, activeIdx, selectMention, slashItems, selectSlash, closeTriggerMenu]);

	// Close the menu when the user clicks elsewhere.
	useEffect(() => {
		if (!menu) {
			return;
		}
		const root = rootRef.current;
		const doc = getConnectedDocument(root);
		const onMouseDown = (event: MouseEvent) => {
			const target = event.target as Node;
			if (menuRef.current?.contains(target) || rootRef.current?.contains(target)) {
				return;
			}
			closeTriggerMenu();
		};
		doc.addEventListener('mousedown', onMouseDown);
		return () => doc.removeEventListener('mousedown', onMouseDown);
	}, [menu, closeTriggerMenu]);

	/* -------------------------------- editing -------------------------------- */

	const removeChip = useCallback((chip: HTMLElement) => {
		const resource = resourceFromChip(chip);
		chip.remove();
		if (rootRef.current) {
			ensureTrailingTextNode(rootRef.current);
		}
		emitChange();
		if (resource) {
			onRemoveResources?.([resource]);
		}
	}, [emitChange, ensureTrailingTextNode, onRemoveResources]);

	const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
		if (handleMenuKeyDown(event)) {
			return;
		}
		if (event.nativeEvent.isComposing) {
			return;
		}
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const isPrimaryModifier = event.metaKey || event.ctrlKey;
		if (isPrimaryModifier && event.key.toLowerCase() === 'a') {
			const doc = getConnectedDocument(root);
			const range = doc.createRange();
			range.selectNodeContents(root);
			const selection = doc.getSelection();
			selection?.removeAllRanges();
			selection?.addRange(range);
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		if (isPrimaryModifier && event.key.toLowerCase() === 'z') {
			try {
				if (getConnectedDocument(root).execCommand('undo')) {
					event.preventDefault();
					event.stopPropagation();
					return;
				}
			} catch {
				// Let the browser/workbench handle undo when execCommand is unavailable.
			}
		}
		if (event.key === 'Escape') {
			onEscape?.();
			return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			if (event.shiftKey) {
				runEditingCommand(root, 'insertText', '\n');
				emitChange();
				return;
			}
			onSubmit?.();
			return;
		}
		if (event.key === 'Backspace' || event.key === 'Delete') {
			const doc = getConnectedDocument(root);
			const selection = doc.getSelection();
			if (!caretIsInside(root, selection) || !selection.isCollapsed) {
				return;
			}
			const anchor = selection.anchorNode;
			if (!anchor) {
				return;
			}
			let candidate: Node | null = null;
			if (anchor.nodeType === Node.TEXT_NODE) {
				const text = anchor as Text;
				const offset = selection.anchorOffset;
				if (event.key === 'Backspace' && offset === 0) {
					candidate = text.previousSibling;
				} else if (event.key === 'Delete' && offset === (text.nodeValue ?? '').length) {
					candidate = text.nextSibling;
				}
			} else if (anchor === root) {
				const index = selection.anchorOffset;
				candidate = event.key === 'Backspace' ? root.childNodes[index - 1] ?? null : root.childNodes[index] ?? null;
			}
			if (candidate?.nodeType === Node.ELEMENT_NODE && (candidate as HTMLElement).dataset.composerChip === 'true') {
				event.preventDefault();
				removeChip(candidate as HTMLElement);
			}
		}
	}, [handleMenuKeyDown, onSubmit, emitChange, removeChip, onEscape]);

	const handleChipMouseDown = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
		const target = event.target as HTMLElement | null;
		if (target?.closest('[data-composer-chip-remove="true"]')) {
			// Keep the editor selection/caret where it was when clicking the remove control.
			event.preventDefault();
		}
	}, []);

	const handleChipClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
		const target = event.target as HTMLElement | null;
		const removeButton = target?.closest<HTMLElement>('[data-composer-chip-remove="true"]');
		const chip = removeButton?.closest<HTMLElement>('[data-composer-chip="true"]');
		if (!chip) return;
		event.preventDefault();
		event.stopPropagation();
		removeChip(chip);
	}, [removeChip]);

	const handleInput = useCallback(() => {
		emitChange();
		const before = rootRef.current ? charBeforeCaret(rootRef.current) : null;
		if (menu) {
			if (before) {
				syncTriggerQuery();
			}
			return;
		}
		detectTrigger();
	}, [emitChange, menu, syncTriggerQuery, detectTrigger]);

	/* --------------------------------- fns --------------------------------- */

	useEffect(() => {
		if (!fnsRef) {
			return;
		}
		fnsRef.current = {
			getText: () => rootRef.current ? readEditorText(rootRef.current) : '',
			getResources: () => rootRef.current
				? collectChips(rootRef.current).map(resourceFromChip).filter((r): r is ComposerResource => !!r)
				: [],
			setText: (text: string) => {
				const root = rootRef.current;
				if (!root) {
					return;
				}
				collectChips(root).forEach(chip => chip.remove());
				const doc = getConnectedDocument(root);
				root.textContent = '';
				if (text) {
					root.appendChild(doc.createTextNode(text));
				}
				ensureTrailingTextNode(root);
				emitChange();
			},
			clear: () => {
				const root = rootRef.current;
				if (!root) {
					return;
				}
				root.textContent = '';
				ensureTrailingTextNode(root);
				emitChange();
			},
			focus: () => focusInConnectedWindow(rootRef.current),
		};
		return () => {
			if (fnsRef) {
				fnsRef.current = null;
			}
		};
	}, [fnsRef, emitChange, ensureTrailingTextNode]);

	const isResourcePayload = useCallback((types: readonly string[]): boolean => types.some(type => {
		const normalized = type.toLowerCase();
		return normalized === 'files'
			|| normalized === 'text/uri-list'
			|| normalized === 'application/vnd.code.uri-list'
			|| normalized === 'resourceurls'
			|| normalized === 'codefiles'
			|| normalized === 'codeeditors'
			|| normalized.startsWith('application/vnd.code.tree.');
	}), []);

	const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
		if (!isResourcePayload(Array.from(event.dataTransfer?.types ?? []))) return;
		event.preventDefault();
		event.stopPropagation();
		setIsDragOver(true);
		if (allowResourceDrop) event.dataTransfer.dropEffect = 'copy';
	}, [allowResourceDrop, isResourcePayload]);

	const handleDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
		const relatedTarget = event.relatedTarget as Node | null;
		if (!relatedTarget || !event.currentTarget.contains(relatedTarget)) setIsDragOver(false);
	}, []);

	const handleDropCapture = useCallback((event: React.DragEvent<HTMLDivElement>) => {
		if (!isResourcePayload(Array.from(event.dataTransfer?.types ?? []))) return;
		event.preventDefault();
		event.stopPropagation();
		setIsDragOver(false);
		void handleDrop(event.nativeEvent);
	}, [handleDrop, isResourcePayload]);

	const setRootRef = useCallback((element: HTMLDivElement | null) => {
		rootRef.current = element;
		if (editorRef) {
			editorRef.current = element;
		}
	}, [editorRef]);

	return <div className='relative w-full'>
		<div
			ref={setRootRef}
			role='textbox'
			aria-multiline='true'
			aria-label={placeholder}
			data-composer-editor='true'
			data-orbit-thread-composer='true'
			data-orbit-thread-id={threadId}
			data-placeholder={placeholder}
			data-composer-empty={isComposerEmpty ? 'true' : 'false'}
			data-drag-over={isDragOver ? 'true' : undefined}
			contentEditable={!disabled}
			suppressContentEditableWarning
			spellCheck={false}
			className={`void-composer-editor ${className}`.trim()}
			onInput={handleInput}
			onKeyDown={handleKeyDown}
			onPaste={handlePaste}
			onMouseDown={handleChipMouseDown}
			onClick={handleChipClick}
			onDragOverCapture={handleDragOver}
			onDragLeaveCapture={handleDragLeave}
			onDropCapture={handleDropCapture}
			onFocus={onFocus}
		/>
		{dropMessage && <div className='void-composer-drop-message' role='status'>{dropMessage}</div>}
		{menu && (
			<div
				ref={menuRef}
				className='void-composer-suggestion absolute left-0 top-full z-[101] flex w-full flex-col overflow-hidden rounded-lg border border-void-border-2 bg-void-bg-1 shadow-lg shadow-black/30'
			>
				<div className='px-2 py-1 text-[11px] text-void-fg-3 border-b border-void-border-3'>
					{menu.kind === 'mention' ? 'Add file or folder context' : 'Run a command'}
				</div>
				<div className='max-h-[260px] overflow-y-auto'>
					{resultCount === 0 && <div className='px-3 py-2 text-xs text-void-fg-3'>No results</div>}
					{menu.kind === 'mention' && mentionItems.map((option, index) => (
						<div
							key={`${option.kind}:${option.uri.toString()}`}
							className={`flex items-center gap-2 px-3 py-1.5 cursor-pointer min-w-0 text-xs ${index === activeIdx ? 'bg-[var(--void-dropdown-active-bg)] text-void-fg-1' : 'hover:bg-[var(--void-dropdown-hover-bg)] text-void-fg-1'}`}
							onMouseMove={() => setActiveIdx(index)}
							onMouseDown={event => { event.preventDefault(); selectMention(option); }}
						>
							<span className='flex-shrink-0'>
								<VsCodeFileIcon uri={option.uri} filename={option.label} isFolder={option.kind === 'folder'} size={14} />
							</span>
							<span className='truncate flex-shrink'>{option.label}</span>
							<span className='opacity-60 truncate flex-shrink'>{option.pathLabel}</span>
						</div>
					))}
					{menu.kind === 'slash' && slashItems.map((item, index) => {
						const Icon = item.icon;
						return (
							<div
								key={item.id}
								className={`flex items-center gap-2 px-3 py-1.5 cursor-pointer min-w-0 text-xs ${index === activeIdx ? 'bg-[var(--void-dropdown-active-bg)] text-void-fg-1' : 'hover:bg-[var(--void-dropdown-hover-bg)] text-void-fg-1'}`}
								onMouseMove={() => setActiveIdx(index)}
								onMouseDown={event => { event.preventDefault(); selectSlash(item); }}
							>
								<Icon size={12} className='flex-shrink-0 opacity-80' aria-hidden />
								<span className='truncate flex-shrink'>{item.name}</span>
								{item.detail && <span className='opacity-60 truncate flex-shrink'>{item.detail}</span>}
							</div>
						);
					})}
				</div>
			</div>
		)}
	</div>;
};

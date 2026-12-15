/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

/**
 * Window/document resolution for the standalone Agents pop-out (VS Code auxiliary window).
 *
 * React nodes portaled into the aux window are created via the main document's
 * `createElement` (to preserve `instanceof HTMLElement`), so `ownerDocument` points at
 * the main renderer even though `getRootNode()` follows the connected aux document.
 */

/** Resolve the document a node is connected to. */
export const getConnectedDocument = (node: Node | null | undefined): Document => {
	if (node) {
		const root = node.getRootNode();
		if (root.nodeType === 9 && 'defaultView' in root) {
			return root as Document;
		}
	}
	return globalThis.document;
};

/**
 * Element to portal floating UI (menus, popovers) into so it keeps the workbench theme.
 *
 * The theme class (`vs-dark`/`vs`) and every `--vscode-*` colour variable live on the `.monaco-workbench`
 * container, not on `<body>`. Anything portaled to `<body>` therefore loses both and renders with its
 * hard-coded fallbacks — a white popup inside a dark window. Falls back to `<body>` when `node` is not
 * inside a workbench container.
 */
export const getThemedPortalHost = (node: Node | null | undefined): HTMLElement => {
	const doc = getConnectedDocument(node);
	const element = node ? (node.nodeType === 1 ? node as Element : node.parentElement) : null;
	return (element?.closest('.monaco-workbench') as HTMLElement | null) ?? doc.body;
};

/** Resolve the window a node is connected to. */
export const getConnectedWindow = (node: Node | null | undefined): Window => {
	return getConnectedDocument(node).defaultView ?? globalThis.window;
};

/**
 * Find the thread composer textarea painted in `targetWindow`. Composers are always
 * CREATED via the main renderer document's `createElement` (so `ownerDocument` says
 * main), but may be CONNECTED (portaled) into the Agents pop-out's own document tree.
 * `ownerDocument` doesn't affect `querySelectorAll` targeting — only tree connection
 * does — so querying `globalThis.document` can never find a composer that's actually
 * connected in the aux window's tree. Query the target window's own document instead.
 */
export const findThreadComposerInWindow = (targetWindow: Window): HTMLElement | undefined => {
	// The thread composer is a contentEditable rich editor (inline file/folder chips); other
	// composers (Quick Edit, message editing, settings) are still plain textareas.
	return targetWindow.document.querySelector<HTMLElement>('[data-orbit-thread-composer="true"]') ?? undefined;
};

/** Read a composer's text, whatever kind of element it is. */
export const readComposerText = (element: HTMLElement | null | undefined): string => {
	if (!element) {
		return '';
	}
	if (element instanceof HTMLTextAreaElement) {
		return element.value;
	}
	let text = '';
	const walk = (node: Node): void => {
		if (node.nodeType === Node.TEXT_NODE) {
			text += (node.nodeValue ?? '').replace(/\u200B/g, '');
			return;
		}
		if (node.nodeType !== Node.ELEMENT_NODE) {
			return;
		}
		const child = node as HTMLElement;
		if (child.dataset.composerChip === 'true') {
			text += child.dataset.chipName ?? '';
			return;
		}
		if (child.tagName === 'BR') {
			text += '\n';
			return;
		}
		child.childNodes.forEach(walk);
	};
	element.childNodes.forEach(walk);
	return text;
};

/**
 * Replace a composer's text (used when ⌘⇧L carries a draft into a new thread). The rich
 * composer is React-owned, so notify it with an `input` event after writing the DOM.
 */
export const writeComposerText = (element: HTMLElement | null | undefined, text: string): void => {
	if (!element) {
		return;
	}
	if (element instanceof HTMLTextAreaElement) {
		element.value = text;
		return;
	}
	element.textContent = text;
	// The native Event is sufficient: the rich composer only needs an input notification.
	element.dispatchEvent(new Event('input', { bubbles: true }));
};

/** Focus an element while keeping OS window focus on the window it is painted in. */
export const focusInConnectedWindow = (
	el: { focus: () => void; getRootNode: () => Node; ownerDocument: Document } | null | undefined,
): void => {
	if (!el) {
		return;
	}
	const root = el.getRootNode();
	if (root.nodeType === 9 && 'defaultView' in root) {
		const connectedWindow = (root as Document).defaultView;
		// Raise the painted window before focusing — portaled nodes have a main-window
		// ownerDocument, so el.focus() alone would pull focus back to the IDE.
		connectedWindow?.focus();
		el.focus();
		connectedWindow?.requestAnimationFrame(() => connectedWindow.focus());
		return;
	}
	el.focus();
};

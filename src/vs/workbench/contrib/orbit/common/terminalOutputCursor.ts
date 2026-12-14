/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

/**
 * Pure cursor math for incremental Shell reads. `AwaitShell` polls long-running processes;
 * resending the whole retained log on every poll wastes context, so callers can ask for only
 * the output produced since their previous read.
 *
 * A read state is valid only while the retained buffer keeps the same generation. When the
 * buffer is trimmed (old characters dropped) the generation changes and the cursor is void.
 */

export type TerminalReadState = {
	/** Generation of the retained buffer this cursor refers to. */
	generation: number;
	/** Offset into the ANSI-stripped retained buffer. */
	cursor: number;
};

export type IncrementalReadResult = {
	text: string;
	state: TerminalReadState;
};

export const EARLIER_OUTPUT_DROPPED_NOTE = '[Earlier output is no longer in the buffer; showing the retained tail only.]';
export const NO_NEW_OUTPUT_NOTE = '[No new output since the previous read.]';

/**
 * Returns the part of `full` produced after `previous`, plus the state to store for next time.
 * Falls back to the whole retained tail (clearly labelled) when the previous cursor is stale,
 * which happens on the first incremental read or after the buffer was trimmed.
 */
export const nextIncrementalRead = (
	full: string,
	generation: number,
	previous: TerminalReadState | undefined,
): IncrementalReadResult => {
	const state: TerminalReadState = { generation, cursor: full.length };

	if (!previous || previous.generation !== generation || previous.cursor > full.length) {
		const note = previous ? `${EARLIER_OUTPUT_DROPPED_NOTE}\n\n` : '';
		return { text: note + full, state };
	}

	const delta = full.slice(previous.cursor);
	if (!delta.trim()) {
		return { text: NO_NEW_OUTPUT_NOTE, state };
	}
	return { text: delta, state };
};

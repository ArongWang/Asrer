/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { READ_FILE_DEFAULT_LIMIT, READ_FILE_MAX_TOTAL_CHARS } from './readFileToolHelpers.js';

/**
 * Pure helpers that translate a model's context capabilities into a per-tool-result size
 * budget. Kept free of workbench/DI dependencies so the math is unit-testable.
 *
 * Tool results are bounded by the SAME request budget that trimming uses, so a large-window
 * model can read more in one call while a small-window model keeps the conservative defaults.
 */

/** Deliberately pessimistic chars-per-token estimate (matches the request-trimming estimate). */
export const TOOL_BUDGET_CHARS_PER_TOKEN = 4;

/** Output tokens reserved for the model's reply when the model does not declare its own. */
export const DEFAULT_OUTPUT_RESERVE_TOKENS = 4_096;

/** Fraction of the remaining input budget a single Read result may consume. */
export const READ_BUDGET_INPUT_FRACTION = 0.25;

/** Absolute ceiling for one Read result, regardless of how large the window is. */
export const READ_FILE_MAX_TOTAL_CHARS_HARD = 400_000;

/** Absolute ceiling for the implicit line limit of one Read result. */
export const READ_FILE_MAX_LINES_HARD = 10_000;

/** Rough average characters per source line, used to derive a line count from a char budget. */
export const READ_AVERAGE_LINE_CHARS = 60;

export type ModelBudgetCapabilities = {
	contextWindow: number;
	reservedOutputTokenSpace?: number | null;
	/** Provider-declared hard input limit, when known. */
	maxInputTokens?: number | null;
};

/**
 * Characters available to the whole request (history + system prompt + tool results), mirroring
 * the reserve clamp used when the messages are trimmed. Returns 0 when the window is unknown.
 */
export const computeInputBudgetChars = ({ contextWindow, reservedOutputTokenSpace, maxInputTokens }: ModelBudgetCapabilities): number => {
	if (!Number.isFinite(contextWindow) || contextWindow <= 0) {
		return 0;
	}
	const window = Math.floor(contextWindow);
	// Never reserve more than a quarter of the window (same clamp as prepareOpenAIOrAnthropicMessages).
	const reserveCap = Math.max(1_024, Math.floor(window / 4));
	const reserve = Math.min(Math.max(reservedOutputTokenSpace ?? DEFAULT_OUTPUT_RESERVE_TOKENS, 1_024), reserveCap);
	const declaredInputCap = typeof maxInputTokens === 'number' && maxInputTokens > 0 ? Math.floor(maxInputTokens) : window;
	const effectiveInputTokens = Math.min(window, declaredInputCap) - reserve;
	return Math.max(0, effectiveInputTokens) * TOOL_BUDGET_CHARS_PER_TOKEN;
};

export type ReadOutputLimits = {
	/** Character ceiling for one Read result. */
	maxChars: number;
	/** Line ceiling used when the model does not pass an explicit `limit`. */
	maxLines: number;
};

export const readLimitsForInputBudget = (inputBudgetChars: number | null | undefined): ReadOutputLimits => {
	if (typeof inputBudgetChars !== 'number' || !Number.isFinite(inputBudgetChars) || inputBudgetChars <= 0) {
		return { maxChars: READ_FILE_MAX_TOTAL_CHARS, maxLines: READ_FILE_DEFAULT_LIMIT };
	}
	const maxChars = Math.min(
		READ_FILE_MAX_TOTAL_CHARS_HARD,
		Math.max(READ_FILE_MAX_TOTAL_CHARS, Math.floor(inputBudgetChars * READ_BUDGET_INPUT_FRACTION)),
	);
	const maxLines = Math.min(
		READ_FILE_MAX_LINES_HARD,
		Math.max(READ_FILE_DEFAULT_LIMIT, Math.floor(maxChars / READ_AVERAGE_LINE_CHARS)),
	);
	return { maxChars, maxLines };
};

/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import {
	computeInputBudgetChars,
	READ_FILE_MAX_LINES_HARD,
	READ_FILE_MAX_TOTAL_CHARS_HARD,
	readLimitsForInputBudget,
} from '../../common/toolOutputBudget.js';
import { READ_FILE_DEFAULT_LIMIT, READ_FILE_MAX_TOTAL_CHARS } from '../../common/readFileToolHelpers.js';

suite('ToolOutputBudget', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	suite('computeInputBudgetChars', () => {
		test('unknown window yields no budget', () => {
			assert.strictEqual(computeInputBudgetChars({ contextWindow: 0 }), 0);
			assert.strictEqual(computeInputBudgetChars({ contextWindow: Number.NaN }), 0);
		});

		test('subtracts the reserved output space at 4 chars per token', () => {
			const chars = computeInputBudgetChars({ contextWindow: 100_000, reservedOutputTokenSpace: 20_000 });
			assert.strictEqual(chars, (100_000 - 20_000) * 4);
		});

		test('caps the reserve at a quarter of the window', () => {
			// A huge declared reserve must not collapse the input budget.
			const chars = computeInputBudgetChars({ contextWindow: 8_000, reservedOutputTokenSpace: 100_000 });
			assert.strictEqual(chars, (8_000 - 2_000) * 4);
		});

		test('honors a provider-declared maxInputTokens below the window', () => {
			const chars = computeInputBudgetChars({ contextWindow: 1_000_000, maxInputTokens: 100_000, reservedOutputTokenSpace: 4_096 });
			assert.strictEqual(chars, (100_000 - 4_096) * 4);
		});

		test('never returns a negative budget', () => {
			const chars = computeInputBudgetChars({ contextWindow: 1_024, reservedOutputTokenSpace: 10_000 });
			assert.ok(chars >= 0);
		});
	});

	suite('readLimitsForInputBudget', () => {
		test('unknown budget keeps the conservative defaults', () => {
			for (const budget of [null, undefined, 0, Number.NaN]) {
				const limits = readLimitsForInputBudget(budget);
				assert.strictEqual(limits.maxChars, READ_FILE_MAX_TOTAL_CHARS);
				assert.strictEqual(limits.maxLines, READ_FILE_DEFAULT_LIMIT);
			}
		});

		test('a small window budget never shrinks below the defaults', () => {
			// 32k-window model: 0.25 * ~112k chars is below the 100k floor.
			const limits = readLimitsForInputBudget(112_000);
			assert.strictEqual(limits.maxChars, READ_FILE_MAX_TOTAL_CHARS);
			assert.strictEqual(limits.maxLines, READ_FILE_DEFAULT_LIMIT);
		});

		test('a 200k window allows more than the default page', () => {
			const limits = readLimitsForInputBudget((200_000 - 4_096) * 4);
			assert.ok(limits.maxChars > READ_FILE_MAX_TOTAL_CHARS);
			assert.ok(limits.maxChars < READ_FILE_MAX_TOTAL_CHARS_HARD);
			assert.ok(limits.maxLines > READ_FILE_DEFAULT_LIMIT);
			assert.ok(limits.maxLines < READ_FILE_MAX_LINES_HARD);
		});

		test('a 1M window is capped by the hard ceilings', () => {
			const limits = readLimitsForInputBudget((1_000_000 - 4_096) * 4);
			assert.strictEqual(limits.maxChars, READ_FILE_MAX_TOTAL_CHARS_HARD);
			assert.ok(limits.maxLines <= READ_FILE_MAX_LINES_HARD);
			assert.ok(limits.maxLines > READ_FILE_DEFAULT_LIMIT);
		});

		test('line ceiling stays within hard caps for enormous budgets', () => {
			const limits = readLimitsForInputBudget(100_000_000);
			assert.strictEqual(limits.maxChars, READ_FILE_MAX_TOTAL_CHARS_HARD);
			assert.ok(limits.maxLines <= READ_FILE_MAX_LINES_HARD);
			assert.ok(limits.maxLines > READ_FILE_DEFAULT_LIMIT);
		});
	});
});

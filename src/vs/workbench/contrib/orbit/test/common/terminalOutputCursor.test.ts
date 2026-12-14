/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import {
	EARLIER_OUTPUT_DROPPED_NOTE,
	nextIncrementalRead,
	NO_NEW_OUTPUT_NOTE,
} from '../../common/terminalOutputCursor.js';

suite('TerminalOutputCursor', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('first incremental read returns the retained tail without a drop note', () => {
		const r = nextIncrementalRead('line1\nline2\n', 0, undefined);
		assert.strictEqual(r.text, 'line1\nline2\n');
		assert.deepStrictEqual(r.state, { generation: 0, cursor: 'line1\nline2\n'.length });
	});

	test('second read returns only the newly appended output', () => {
		const first = nextIncrementalRead('start\n', 0, undefined);
		const r = nextIncrementalRead('start\nmore output\n', 0, first.state);
		assert.strictEqual(r.text, 'more output\n');
		assert.deepStrictEqual(r.state, { generation: 0, cursor: 'start\nmore output\n'.length });
	});

	test('no new output is reported explicitly, not as an empty string', () => {
		const full = 'done\n';
		const first = nextIncrementalRead(full, 0, undefined);
		const r = nextIncrementalRead(full, 0, first.state);
		assert.strictEqual(r.text, NO_NEW_OUTPUT_NOTE);
		assert.deepStrictEqual(r.state, first.state);
	});

	test('whitespace-only growth counts as no new output', () => {
		const first = nextIncrementalRead('done\n', 0, undefined);
		const r = nextIncrementalRead('done\n\n  \n', 0, first.state);
		assert.strictEqual(r.text, NO_NEW_OUTPUT_NOTE);
	});

	test('a trimmed buffer invalidates the cursor and says so', () => {
		const first = nextIncrementalRead('a'.repeat(1000), 0, undefined);
		// Buffer trimmed: generation bumped, retained tail is a different string.
		const r = nextIncrementalRead('b'.repeat(100), 1, first.state);
		assert.strictEqual(r.text, `${EARLIER_OUTPUT_DROPPED_NOTE}\n\n${'b'.repeat(100)}`);
		assert.deepStrictEqual(r.state, { generation: 1, cursor: 100 });
	});

	test('a shrunken buffer with the same generation still restarts safely', () => {
		const first = nextIncrementalRead('0123456789', 0, undefined);
		const r = nextIncrementalRead('012', 0, first.state);
		assert.ok(r.text.startsWith(EARLIER_OUTPUT_DROPPED_NOTE));
		assert.ok(r.text.endsWith('012'));
	});

	test('an unchanged buffer keeps the cursor stable across reads', () => {
		const full = 'stable\n';
		const first = nextIncrementalRead(full, 3, undefined);
		const second = nextIncrementalRead(full, 3, first.state);
		const third = nextIncrementalRead(full, 3, second.state);
		assert.strictEqual(second.text, NO_NEW_OUTPUT_NOTE);
		assert.strictEqual(third.text, NO_NEW_OUTPUT_NOTE);
		assert.deepStrictEqual(third.state, { generation: 3, cursor: full.length });
	});
});

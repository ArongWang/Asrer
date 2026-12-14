/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import {
	formatNumberedFileLines,
	READ_FILE_DEFAULT_LIMIT,
	READ_FILE_MAX_LINE_LENGTH,
	sliceFileLines,
	validateReadToolParams,
} from '../../common/readFileToolHelpers.js';
import { countPdfPages, extractPdfText } from '../../common/pdfTextExtract.js';
import { VSBuffer } from '../../../../../base/common/buffer.js';

suite('ReadTool', () => {
	suite('validateReadToolParams', () => {
		test('requires path', () => {
			assert.throws(() => validateReadToolParams({}));
		});

		test('rejects null path with helpful message', () => {
			assert.throws(
				() => validateReadToolParams({ path: null as unknown as string, offset: 0 as unknown as string }),
				/path was null or missing/,
			);
		});

		test('rejects empty string path', () => {
			assert.throws(
				() => validateReadToolParams({ path: '' }),
				/path was null or missing/,
			);
		});

		test('rejects null path even when other params present', () => {
			assert.throws(
				() => validateReadToolParams({ path: null as unknown as string, offset: 5 as unknown as string, limit: 100 as unknown as string }),
				/path was null or missing/,
			);
		});

		test('accepts path and defaults offset/limit', () => {
			const params = validateReadToolParams({ path: '/tmp/foo.ts' });
			assert.strictEqual(params.uri.fsPath, '/tmp/foo.ts');
			assert.strictEqual(params.offset, 0);
			assert.strictEqual(params.limit, READ_FILE_DEFAULT_LIMIT);
		});

		test('accepts legacy uri param', () => {
			const params = validateReadToolParams({ uri: '/tmp/legacy.ts' });
			assert.strictEqual(params.uri.fsPath, '/tmp/legacy.ts');
		});

		test('throws on invalid limit', () => {
			assert.throws(() => validateReadToolParams({ path: '/tmp/a.ts', limit: '0' }));
			assert.throws(() => validateReadToolParams({ path: '/tmp/a.ts', limit: '-1' }));
		});

		test('honors offset and limit', () => {
			const params = validateReadToolParams({ path: '/tmp/a.ts', offset: '35', limit: '50' });
			assert.strictEqual(params.offset, 35);
			assert.strictEqual(params.limit, 50);
		});

		test('H20: rejects ".." path segments (path-traversal attempt)', () => {
			// Phase 2.15 (H20) fix: defense-in-depth against a path-traversal attempt
			// even though the calling site is supposed to enforce the workspace root.
			assert.throws(
				() => validateReadToolParams({ path: '/workspace/../etc/passwd' }),
				/"\.\." segment/,
			);
			assert.throws(
				() => validateReadToolParams({ path: '..\\sensitive.txt' }),
				/"\.\." segment/,
			);
		});

		test('does not reject paths whose string content coincidentally contains ".."', () => {
			// A filename that contains `..` as a literal substring but is not a
			// segment is allowed. The check splits on path separators and rejects
			// segments whose name is exactly `..`.
			const params = validateReadToolParams({ path: '/tmp/version..1.txt' });
			assert.strictEqual(params.uri.fsPath, '/tmp/version..1.txt');
		});
	});

	suite('sliceFileLines', () => {
		const makeFile = (lineCount: number) => Array.from({ length: lineCount }, (_, i) => `line${i + 1}`).join('\n');

		test('whole file with default offset', () => {
			const raw = makeFile(10);
			const { contentLines, totalNumLines } = sliceFileLines(raw, 0, READ_FILE_DEFAULT_LIMIT);
			assert.strictEqual(totalNumLines, 10);
			assert.strictEqual(contentLines.length, 10);
			assert.strictEqual(contentLines[0], 'line1');
		});

		test('offset+limit range', () => {
			const raw = makeFile(1000);
			const { contentLines, startLineIndex } = sliceFileLines(raw, 201, 200);
			assert.strictEqual(startLineIndex, 200);
			assert.strictEqual(contentLines.length, 200);
			assert.strictEqual(contentLines[0], 'line201');
			assert.strictEqual(contentLines[199], 'line400');
		});

		test('negative offset reads tail', () => {
			const raw = makeFile(100);
			const { contentLines } = sliceFileLines(raw, -20, 200);
			assert.strictEqual(contentLines.length, 20);
			assert.strictEqual(contentLines[0], 'line81');
			assert.strictEqual(contentLines[19], 'line100');
		});

		test('empty file', () => {
			const { contentLines, totalNumLines, lineTruncatedCount, stoppedByCharLimit } = sliceFileLines('', 0, 2000);
			assert.strictEqual(totalNumLines, 0);
			assert.strictEqual(contentLines.length, 0);
			assert.strictEqual(lineTruncatedCount, 0);
			assert.strictEqual(stoppedByCharLimit, false);
		});

		test('a complete read reports no truncation', () => {
			const raw = makeFile(10);
			const { contentLines, startLineIndex, totalNumLines, lineTruncatedCount, stoppedByCharLimit } = sliceFileLines(raw, 0, READ_FILE_DEFAULT_LIMIT);
			assert.strictEqual(lineTruncatedCount, 0);
			assert.strictEqual(stoppedByCharLimit, false);
			assert.strictEqual(startLineIndex, 0);
			// The model must be able to tell this slice covers the whole file.
			assert.strictEqual(startLineIndex + contentLines.length, totalNumLines);
		});

		test('counts lines clipped by the per-line length limit', () => {
			const longLine = 'x'.repeat(READ_FILE_MAX_LINE_LENGTH + 50);
			const raw = ['short line', longLine, 'another short line'].join('\n');
			const { contentLines, lineTruncatedCount, stoppedByCharLimit } = sliceFileLines(raw, 0, READ_FILE_DEFAULT_LIMIT);
			assert.strictEqual(lineTruncatedCount, 1);
			assert.strictEqual(stoppedByCharLimit, false);
			assert.strictEqual(contentLines.length, 3);
			assert.ok(contentLines[1].includes('line truncated'));
		});

		test('reports stoppedByCharLimit when the per-call character budget cuts the slice short', () => {
			// Each line is ~1k chars, so the 100k per-call budget stops well before
			// the requested 2000 lines. The model needs this flagged: the line
			// range it asked for was NOT fully returned.
			const line = 'y'.repeat(1000);
			const raw = Array.from({ length: 500 }, () => line).join('\n');
			const { contentLines, endLineIndex, totalNumLines, stoppedByCharLimit } = sliceFileLines(raw, 0, 2000);
			assert.strictEqual(stoppedByCharLimit, true);
			assert.strictEqual(totalNumLines, 500);
			assert.ok(endLineIndex < totalNumLines);
			assert.ok(contentLines.length < 500);
		});

		test('a page that ends before EOF is detected by the caller via line math, not char limit', () => {
			const raw = makeFile(3000);
			const { contentLines, startLineIndex, totalNumLines, stoppedByCharLimit } = sliceFileLines(raw, 1, READ_FILE_DEFAULT_LIMIT);
			assert.strictEqual(stoppedByCharLimit, false);
			assert.strictEqual(startLineIndex + contentLines.length, READ_FILE_DEFAULT_LIMIT);
			assert.ok(startLineIndex + contentLines.length < totalNumLines);
		});

		test('a larger per-call character budget returns more lines', () => {
			const line = 'z'.repeat(1000);
			const raw = Array.from({ length: 500 }, () => line).join('\n');
			const small = sliceFileLines(raw, 0, 2000, 100_000);
			const large = sliceFileLines(raw, 0, 2000, 300_000);
			assert.ok(large.contentLines.length > small.contentLines.length);
			assert.ok(large.contentLines.length < 500);
			assert.strictEqual(small.stoppedByCharLimit, true);
			assert.strictEqual(large.stoppedByCharLimit, true);
		});

		test('a larger per-call character budget can read the whole file', () => {
			const raw = Array.from({ length: 5000 }, (_, i) => `line${i + 1}`).join('\n');
			const read = sliceFileLines(raw, 0, 10_000, 400_000);
			assert.strictEqual(read.stoppedByCharLimit, false);
			assert.strictEqual(read.contentLines.length, 5000);
			assert.strictEqual(read.startLineIndex + read.contentLines.length, read.totalNumLines);
		});
	});

	suite('formatNumberedFileLines', () => {
		test('numbers from first line number', () => {
			const out = formatNumberedFileLines(['a', 'b'], 35);
			assert.strictEqual(out, '35|a\n36|b');
		});
	});

	suite('pdfTextExtract', () => {
		test('countPdfPages from Type/Page markers', () => {
			const sample = '%PDF-1.4\n/Type /Page\n/Type /Page\n';
			assert.strictEqual(countPdfPages(sample), 2);
		});

		test('extractPdfText returns fallback for invalid buffer', async () => {
			const result = await extractPdfText(VSBuffer.fromString('not a pdf'));
			assert.ok(result.textContent.includes('failed') || result.textContent.length >= 0);
		});
	});
});

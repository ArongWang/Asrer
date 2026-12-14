/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import { builtinTools, chat_systemMessage } from '../../common/prompt/prompts.js';
import { ChatMode } from '../../common/orbitSettingsTypes.js';

const systemPrompt = (chatMode: ChatMode) => chat_systemMessage({
	workspaceFolders: ['/workspace'],
	directoryStr: '',
	openedURIs: [],
	activeURI: undefined,
	shellIds: [],
	chatMode,
	mcpTools: undefined,
	includeXMLToolDefinitions: true,
	enableToolCalling: true,
});

suite('CodeChangeWorkflowPrompt', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	suite('agent mode: read -> plan -> implement', () => {
		const prompt = systemPrompt('agent');

		test('requires reading the complete target file before editing', () => {
			assert.ok(prompt.includes('Read the complete target file before editing'));
			assert.ok(prompt.includes('page through sequential ranges'));
		});

		test('requires the model to verify line ranges and truncation notes', () => {
			assert.ok(prompt.includes('Verify the reported line range of every Read result'));
			assert.ok(prompt.includes('is NOT a complete read'));
		});

		test('requires a complete plan before the first write', () => {
			assert.ok(prompt.includes('form ONE complete plan covering every requested change'));
			assert.ok(prompt.includes('Start editing only after the required reading and planning are done'));
		});

		test('allows batched implementation but forbids read-one-section/edit-one-section', () => {
			assert.ok(prompt.includes('You may apply the plan in multiple calls or batches'));
			assert.ok(prompt.includes('read one section, edit one section'));
		});

		test('tells the model to stop writing and re-plan when the plan is invalidated', () => {
			assert.ok(prompt.includes('STOP writing'));
			assert.ok(prompt.includes('Re-read the current relevant files, update the plan'));
		});

		test('forbids stale line numbers and whole-file rewrite as the default recovery', () => {
			assert.ok(prompt.includes('Never rely on stale file content or stale line numbers'));
			assert.ok(prompt.includes('never use `Write` as the default recovery from a failed local edit'));
		});

		test('prefers one atomic ApplyPatch for multi-edit files', () => {
			assert.ok(prompt.includes('prefer a single `ApplyPatch` call'));
			assert.ok(prompt.includes('cannot leave a half-applied file'));
		});

		test('no longer settles for a single Read before editing', () => {
			assert.ok(!prompt.includes('You MUST use the Read tool at least once before editing.'));
		});
	});

	suite('non-agent modes', () => {
		test('normal mode keeps the minimal read-first rule and no edit phases', () => {
			const prompt = systemPrompt('normal');
			assert.ok(prompt.includes('You MUST use the Read tool at least once before editing.'));
			assert.ok(!prompt.includes('form ONE complete plan covering every requested change'));
		});

		test('plan mode keeps the minimal read-first rule and no edit phases', () => {
			const prompt = systemPrompt('plan');
			assert.ok(!prompt.includes('form ONE complete plan covering every requested change'));
		});
	});

	suite('tool descriptions', () => {
		test('Read explains partial results are not a complete read', () => {
			const description = builtinTools.Read.description;
			assert.ok(description.includes('read the complete file when practical'));
			assert.ok(description.includes('is NOT a complete read'));
			assert.ok(description.includes('other requested changes may exist elsewhere'));
		});

		test('StrReplace requires planning all same-file locations first', () => {
			const description = builtinTools.StrReplace.description;
			assert.ok(description.includes('identify all requested change locations before the first edit'));
			assert.ok(description.includes('do not edit one region while still discovering the remaining changes'));
		});

		test('StrReplace failure recovery avoids snippet guessing and full rewrites', () => {
			const description = builtinTools.StrReplace.description;
			assert.ok(description.includes('Do not keep guessing with progressively smaller snippets'));
			assert.ok(description.includes('Do not rewrite the entire file with Write as an automatic fallback'));
			assert.ok(description.includes('retry using the current content'));
		});

		test('StrReplace points multi-edit work at ApplyPatch', () => {
			assert.ok(builtinTools.StrReplace.description.includes('prefer a single `ApplyPatch` call'));
		});

		test('ApplyPatch documents atomicity and failure behavior', () => {
			const description = builtinTools.ApplyPatch.description;
			assert.ok(description.includes('single atomic operation'));
			assert.ok(description.includes('NOTHING is written'));
			assert.ok(description.includes('use Write to create a new file'));
			assert.ok(description.includes('Do not rewrite the whole file with Write as a fallback'));
		});

		test('Write is limited to new files or intended full rewrites', () => {
			const description = builtinTools.Write.description;
			assert.ok(description.includes('full rewrite'));
			assert.ok(description.includes('Do not use Write because a local edit failed'));
		});
	});
});

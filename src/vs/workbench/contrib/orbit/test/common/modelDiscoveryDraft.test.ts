/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert'
import { draftFromFetchedModel, overridesFromDraft } from '../../common/modelDiscoveryDraft.js'

suite('model discovery draft', () => {
	test('imports Sub2API capabilities and persists them when untouched', () => {
		const draft = draftFromFetchedModel({
			id: 'gpt-6.2-sol',
			contextWindow: 1_050_000,
			maxInputTokens: 922_000,
			maxOutputTokens: 128_000,
			supportsImages: true,
			supportsReasoning: true,
			reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
		}, undefined, 'openAICompatible')

		assert.strictEqual(draft.contextWindow, '1050000')
		assert.strictEqual(draft.maxInputTokens, '922000')
		assert.strictEqual(draft.maxOutputTokens, '128000')
		assert.strictEqual(draft.images, 'yes')
		assert.strictEqual(draft.supportsReasoning, true)
		assert.strictEqual(draft.reasoningEfforts, 'low, medium, high, xhigh, max, ultra')

		assert.deepStrictEqual(overridesFromDraft(draft), {
			contextWindow: 1_050_000,
			maxInputTokens: 922_000,
			maxOutputTokens: 128_000,
			supportsImages: true,
			reasoningCapabilities: {
				supportsReasoning: true,
				canTurnOffReasoning: false,
				canIOReasoning: false,
				reasoningSlider: { type: 'effort_slider', values: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], default: 'medium' },
			},
		})
	})

	test('explicit disabled images and reasoning stay disabled after import', () => {
		const draft = draftFromFetchedModel({
			id: 'private-model',
			supportsImages: false,
			supportsReasoning: false,
			reasoningEfforts: [],
		}, undefined, 'openAICompatible')

		assert.strictEqual(draft.images, 'no')
		assert.strictEqual(draft.supportsReasoning, false)
		assert.deepStrictEqual(overridesFromDraft(draft), {
			supportsImages: false,
			reasoningCapabilities: false,
		})
	})

	test('Anthropic keeps budget thinking and shows declared effort levels read-only', () => {
		const draft = draftFromFetchedModel({
			id: 'claude-haiku-5-5',
			contextWindow: 1_000_000,
			maxInputTokens: 1_000_000,
			maxOutputTokens: 128_000,
			supportsImages: true,
			supportsReasoning: true,
			reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
		}, undefined, 'anthropic')

		assert.strictEqual(draft.reasoningEfforts, '')
		assert.strictEqual(draft.declaredReasoningLevels, 'low, medium, high, xhigh, max')
		assert.strictEqual(draft.declared.reasoning, false)
		const overrides = overridesFromDraft(draft)
		assert.ok(overrides)
		assert.strictEqual(overrides.reasoningCapabilities, undefined)
		assert.strictEqual(overrides.maxInputTokens, 1_000_000)
		assert.strictEqual(overrides.maxOutputTokens, 128_000)
	})

	test('user edits replace imported limits and leave untouched fields alone', () => {
		const draft = draftFromFetchedModel({
			id: 'gateway-model',
			contextWindow: 100_000,
			maxInputTokens: 90_000,
			maxOutputTokens: 10_000,
		}, undefined, 'openAICompatible')
		draft.maxOutputTokens = '20000'
		assert.strictEqual(overridesFromDraft(draft)?.maxOutputTokens, 20_000)
	})

	test('an existing override remains the initial value until the user changes it', () => {
		const draft = draftFromFetchedModel({
			id: 'gateway-model',
		}, { maxInputTokens: 777 }, 'openAICompatible')
		assert.strictEqual(draft.maxInputTokens, '777')
		assert.strictEqual(draft.declared.maxInputTokens, false)
		assert.strictEqual(overridesFromDraft(draft), undefined)
	})
})
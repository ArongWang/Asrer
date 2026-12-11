/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert'
import {
	SUB2API_MODEL_METADATA_SOURCE,
	sub2apiModelMetadata,
	type Sub2ApiModelMetadata,
} from '../../common/modelMetadata/sub2apiModelMetadata.js'

const allowedKeys = new Set<keyof Sub2ApiModelMetadata>([
	'contextWindow',
	'maxInputTokens',
	'maxOutputTokens',
	'supportsImages',
	'supportsReasoning',
	'reasoningEfforts',
])

suite('Sub2API model metadata', () => {
	test('records the pinned source and a non-trivial model set', () => {
		assert.strictEqual(SUB2API_MODEL_METADATA_SOURCE.commit, '741c287a78c0d70dbfeaed0c7d2ee7a84f962495')
		assert.ok(Object.keys(sub2apiModelMetadata).length > 200)
	})

	test('keeps only the whitelisted capability fields and skips empty records', () => {
		for (const [modelId, metadata] of Object.entries(sub2apiModelMetadata)) {
			assert.ok(Object.keys(metadata).length > 0, `${modelId} has no capability fields`)
			for (const key of Object.keys(metadata)) {
				assert.ok(allowedKeys.has(key as keyof Sub2ApiModelMetadata), `${modelId} contains ${key}`)
			}
			for (const value of Object.values(metadata)) {
				assert.notStrictEqual(typeof value, 'string')
			}
		}
	})

	test('keeps source token limits, images and reasoning levels distinct', () => {
		const gpt = sub2apiModelMetadata['gpt-6.2-sol']
		assert.ok(gpt)
		assert.strictEqual(gpt.contextWindow, 1_050_000)
		assert.strictEqual(gpt.maxInputTokens, 922_000)
		assert.strictEqual(gpt.maxOutputTokens, 128_000)
		assert.strictEqual(gpt.supportsImages, true)
		assert.deepStrictEqual(gpt.reasoningEfforts, ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'])

		const claude = sub2apiModelMetadata['claude-haiku-5-5']
		assert.ok(claude)
		assert.strictEqual(claude.maxInputTokens, 1_000_000)
		assert.strictEqual(claude.maxOutputTokens, 128_000)
		assert.strictEqual(claude.supportsImages, true)

		const geminiImage = sub2apiModelMetadata['gemini-3.1-flash-image']
		assert.ok(geminiImage)
		assert.strictEqual(geminiImage.maxInputTokens, 65_536)
		assert.strictEqual(geminiImage.supportsImages, true)
		assert.strictEqual(geminiImage.supportsReasoning, undefined)

		const plainClaude = sub2apiModelMetadata['claude-3-haiku-20240307']
		assert.ok(plainClaude)
		assert.strictEqual(plainClaude.supportsReasoning, undefined)
		assert.strictEqual(plainClaude.reasoningEfforts, undefined)
	})

	test('projects Sub2API fields deterministically and preserves explicit false and empty levels', async () => {
		const generator = await import(new URL('../../../../../../../scripts/generate-sub2api-model-metadata.mjs', import.meta.url).href)
		const primary = {
			plain: { max_input_tokens: 100, max_output_tokens: 50, supports_vision: false, input_cost_per_token: 1 },
			vision: { context_window: 1_000, max_tokens: 20, supported_modalities: ['text', 'image'], supports_reasoning: false },
			reason: {
				supports_reasoning: true,
				supports_none_reasoning_effort: true,
				supports_xhigh_reasoning_effort: true,
				supports_max_reasoning_effort: true,
			},
			empty: { output_cost_per_token: 1 },
			'suffix-only': { context_window: 12_000 },
		}
		const descriptors = [{ slug: 'reason', supported_reasoning_levels: ['low', 'max', 'ultra'] }]
		const projected = generator.projectSub2ApiModelMetadata(primary, descriptors)

		assert.deepStrictEqual(projected.plain, {
			supportsImages: false,
			maxInputTokens: 100,
			maxOutputTokens: 50,
		})
		assert.deepStrictEqual(projected.vision, {
			contextWindow: 1_000,
			maxOutputTokens: 20,
			supportsImages: true,
			supportsReasoning: false,
			reasoningEfforts: [],
		})
		assert.deepStrictEqual(projected.reason, {
			supportsReasoning: true,
			reasoningEfforts: ['low', 'max', 'ultra'],
		})
		assert.strictEqual(projected.empty, undefined)
		assert.strictEqual(projected['suffix'], undefined, 'model matching is exact, never by name suffix')

		const rendered = generator.renderSub2ApiModelMetadataModule({ commit: 'abc123', metadata: projected })
		assert.strictEqual(rendered, generator.renderSub2ApiModelMetadataModule({ commit: 'abc123', metadata: projected }))
		assert.ok(rendered.includes('abc123'))
		assert.ok(rendered.includes("'reason': { supportsReasoning: true, reasoningEfforts: ['low', 'max', 'ultra'] }"))
	})
})
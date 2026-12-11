/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import {
	anthropicBaseUrl,
	applySub2ApiModelMetadata,
	endsWithVersionSegment,
	fetchModelListPayload,
	fixedBaseUrlOfProvider,
	fixedModelListUrlOfProvider,
	modelListUrlCandidates,
	parseModelListPayload,
} from '../../common/modelDiscovery.js';

suite('model discovery', () => {
	test('normalizes Anthropic SDK base URLs without dropping gateway prefixes', () => {
		for (const suffix of ['', '/', '/v1/', '/v1/messages', '/v1/models']) {
			assert.strictEqual(anthropicBaseUrl(`https://gateway.example/proxy${suffix}`), 'https://gateway.example/proxy');
		}
		assert.strictEqual(anthropicBaseUrl('http://127.0.0.1:8000/v1/messages'), 'http://127.0.0.1:8000');
		assert.strictEqual(anthropicBaseUrl('http://gateway.example'), undefined);
		assert.strictEqual(anthropicBaseUrl('invalid'), undefined);
	});

	test('pins base URLs for providers the user cannot point elsewhere', () => {
		assert.strictEqual(fixedBaseUrlOfProvider('deepseek'), 'https://api.deepseek.com/v1');
		assert.strictEqual(fixedBaseUrlOfProvider('ccswitch'), 'https://ccswitch.top');
		assert.strictEqual(fixedBaseUrlOfProvider('openAICompatible'), undefined);
	});

	test('pins the CCSwitch catalog path', () => {
		assert.strictEqual(fixedModelListUrlOfProvider('ccswitch'), 'https://ccswitch.top/models');
		assert.strictEqual(fixedModelListUrlOfProvider('deepseek'), undefined);
		assert.strictEqual(fixedModelListUrlOfProvider('openAICompatible'), undefined);
	});

	test('uses a pinned catalog URL without probing candidates', async () => {
		const seen: string[] = [];
		const result = await fetchModelListPayload('https://ccswitch.top', 'sk-test', {
			modelsUrl: fixedModelListUrlOfProvider('ccswitch'),
			fetchImpl: async (url) => {
				seen.push(url);
				return new Response(JSON.stringify({ data: [{ id: 'cc-model' }] }), { status: 200 });
			},
		});

		assert.deepStrictEqual(seen, ['https://ccswitch.top/models']);
		assert.strictEqual(result.url, 'https://ccswitch.top/models');
	});

	test('builds model list candidates without duplicating the version segment', () => {
		assert.deepStrictEqual(modelListUrlCandidates('https://gateway.example.com'), [
			'https://gateway.example.com/v1/models',
			'https://gateway.example.com/models',
		]);
		assert.deepStrictEqual(modelListUrlCandidates('https://gateway.example.com/v1/'), [
			'https://gateway.example.com/v1/models',
		]);
		assert.deepStrictEqual(modelListUrlCandidates(''), []);
		assert.ok(endsWithVersionSegment('https://x.dev/api/coding/paas/v4'));
		assert.ok(!endsWithVersionSegment('https://x.dev/api'));
	});

	test('parses OpenAI-style payloads and keeps only known capability fields', () => {
		const models = parseModelListPayload({
			object: 'list',
			data: [
				{ id: 'plain-model', owned_by: 'gateway', unknown_field: 'ignored' },
				{
					id: 'vision-model',
					context_window: 200000,
					max_output_tokens: 8192,
					input_modalities: ['text', 'image'],
					supported_reasoning_efforts: ['low', 'high'],
					default_reasoning_level: 'high',
					supports_tools: true,
				},
				{ id: 'plain-model', context_window: 1234 },
			],
		});

		assert.deepStrictEqual(models.map(m => m.id), ['plain-model', 'vision-model']);

		const vision = models.find(m => m.id === 'vision-model');
		assert.ok(vision);
		assert.strictEqual(vision!.contextWindow, 200000);
		assert.strictEqual(vision!.maxOutputTokens, 8192);
		assert.strictEqual(vision!.supportsImages, true);
		assert.strictEqual(vision!.supportsTools, true);
		assert.deepStrictEqual(vision!.reasoningEfforts, ['low', 'high']);
		assert.strictEqual(vision!.defaultReasoningEffort, 'high');

		// Duplicate ids keep the richest entry: the second copy supplies a context window.
		const plain = models.find(m => m.id === 'plain-model');
		assert.ok(plain);
		assert.strictEqual(plain!.contextWindow, 1234);
		assert.strictEqual(plain!.supportsImages, undefined, 'missing metadata stays unknown, never false');
	});

	test('preserves empty reasoning levels and explicit disabled reasoning from the API', () => {
		const models = parseModelListPayload({
			data: [
				{ id: 'disabled', supports_reasoning: false, supported_reasoning_efforts: [], max_input_tokens: 500 },
			],
		})
		assert.strictEqual(models[0].supportsReasoning, false)
		assert.deepStrictEqual(models[0].reasoningEfforts, [])
		assert.strictEqual(models[0].maxInputTokens, 500)
	})

	test('fills only missing capability fields from the exact Sub2API record', () => {
		const metadata = {
			'matched': {
				contextWindow: 100,
				maxInputTokens: 90,
				maxOutputTokens: 10,
				supportsImages: true,
				supportsReasoning: true,
				reasoningEfforts: ['low', 'high'],
			},
		}
		const merged = applySub2ApiModelMetadata([
			{ id: 'matched', supportsImages: false, supportsReasoning: false, reasoningEfforts: [] },
			{ id: 'unmatched' },
			{ id: 'matched-suffix' },
			{ id: 'matchedx' },
		], metadata)

		assert.deepStrictEqual(merged[0], {
			id: 'matched',
			contextWindow: 100,
			maxInputTokens: 90,
			maxOutputTokens: 10,
			supportsImages: false,
			supportsReasoning: false,
			reasoningEfforts: [],
		})
		assert.deepStrictEqual(merged[1], { id: 'unmatched' })
		assert.strictEqual(merged[2].contextWindow, 100)
		assert.strictEqual(merged[2].maxInputTokens, 90)
		assert.deepStrictEqual(merged[3], { id: 'matchedx' })
	})

	test('falls back to the closest token-prefix record when the exact id is absent', () => {
		const metadata = {
			'claude-fable-5-1': { maxInputTokens: 100 },
			'claude-fable-5-2': { maxInputTokens: 200, maxOutputTokens: 20, supportsImages: true },
			'claude-opus-5-5': { maxInputTokens: 300 },
		}
		const [merged] = applySub2ApiModelMetadata([{ id: 'claude-fable-5' }], metadata)

		assert.strictEqual(merged.maxInputTokens, 200)
		assert.strictEqual(merged.maxOutputTokens, 20)
		assert.strictEqual(merged.supportsImages, true)
	})

	test('prefers the longest shared token prefix and then the closest version', () => {
		const metadata = {
			'gpt-6.1-sol': { maxInputTokens: 610 },
			'gpt-6.2-sol': { maxInputTokens: 620 },
		}
		const models = applySub2ApiModelMetadata([
			{ id: 'gpt-6.1-sol-preview' },
			{ id: 'gpt-6.1' },
		], metadata)

		assert.strictEqual(models[0].maxInputTokens, 610)
		assert.strictEqual(models[1].maxInputTokens, 610)
	})

	test('API values including zero win over the static record', () => {
		const metadata = {
			'm': {
				contextWindow: 100,
				maxInputTokens: 90,
				maxOutputTokens: 10,
				supportsImages: false,
				supportsReasoning: true,
				reasoningEfforts: ['low', 'high'],
			},
		}
		const [merged] = applySub2ApiModelMetadata([{
			id: 'm',
			contextWindow: 0,
			maxInputTokens: 5,
			maxOutputTokens: 6,
			supportsImages: true,
			supportsReasoning: true,
			reasoningEfforts: ['high'],
		}], metadata)

		assert.strictEqual(merged.contextWindow, 0)
		assert.strictEqual(merged.maxInputTokens, 5)
		assert.strictEqual(merged.maxOutputTokens, 6)
		assert.strictEqual(merged.supportsImages, true)
		assert.deepStrictEqual(merged.reasoningEfforts, ['high'])
	})

	test('parses catalog-style payloads and skips malformed entries', () => {
		const models = parseModelListPayload({
			models: [
				{ slug: 'glm-4.7' },
				{ id: 'openai-shaped' },
				{ name: '' },
				null,
				42,
			],
		});
		assert.deepStrictEqual(models.map(m => m.id), ['glm-4.7', 'openai-shaped']);
	});

	test('returns an empty list for unrecognized payload shapes', () => {
		assert.deepStrictEqual(parseModelListPayload({ error: 'nope' }), []);
		assert.deepStrictEqual(parseModelListPayload(null), []);
	});

	test('falls through 404 candidates and reports the endpoint that answered', async () => {
		const seen: string[] = [];
		const result = await fetchModelListPayload('https://gateway.example.com', 'sk-test', {
			fetchImpl: async (url) => {
				seen.push(url);
				if (url.endsWith('/v1/models')) {
					return new Response('not found', { status: 404 });
				}
				return new Response(JSON.stringify({ data: [{ id: 'model-a' }] }), { status: 200 });
			},
		});

		assert.deepStrictEqual(seen, [
			'https://gateway.example.com/v1/models',
			'https://gateway.example.com/models',
		]);
		assert.strictEqual(result.url, 'https://gateway.example.com/models');
		assert.strictEqual(parseModelListPayload(result.payload)[0]?.id, 'model-a');
	});

	test('rejects an invalid key without trying further candidates', async () => {
		const seen: string[] = [];
		await assert.rejects(
			fetchModelListPayload('https://gateway.example.com', 'sk-bad', {
				fetchImpl: async (url) => {
					seen.push(url);
					return new Response('unauthorized', { status: 401 });
				},
			}),
			/Invalid API key/,
		);
		assert.strictEqual(seen.length, 1);
	});

	test('requires a base URL before fetching', async () => {
		await assert.rejects(
			fetchModelListPayload('   ', 'sk-test', {
				fetchImpl: async () => new Response('{}', { status: 200 }),
			}),
			/base URL/,
		);
	});
});

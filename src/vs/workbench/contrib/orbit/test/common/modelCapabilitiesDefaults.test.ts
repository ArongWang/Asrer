/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { getModelCapabilities, getReservedOutputTokenSpace } from '../../common/modelCapabilities.js';
import type { OverridesOfModel } from '../../common/orbitSettingsTypes.js';

suite('model capabilities defaults', () => {
	test('an unrecognized model falls back to a 1M context window', () => {
		for (const providerName of ['openAICompatible', 'ccswitch'] as const) {
			const capabilities = getModelCapabilities(providerName, 'brand-new-model-v9', undefined);
			assert.strictEqual(capabilities.contextWindow, 1_000_000, providerName);
			assert.strictEqual(capabilities.isUnrecognizedModel, true, providerName);
		}
	});

	test('a recognized model keeps its own context window', () => {
		const capabilities = getModelCapabilities('openAICompatible', 'gpt-5.5', undefined);
		assert.strictEqual(capabilities.contextWindow, 1_047_576);
	});

	test('uses native Messages blocks and adaptive-thinking defaults for gateway Anthropic models', () => {
		const caps = getModelCapabilities('anthropic', 'team-model', undefined);
		assert.strictEqual(caps.modelName, 'team-model');
		assert.strictEqual(caps.specialToolFormat, 'anthropic-style');
		assert.strictEqual(caps.supportsSystemMessage, 'separated');
		const haiku = getModelCapabilities('anthropic', 'claude-haiku-5-5', undefined);
		assert.strictEqual(haiku.recognizedModelName, 'claude-haiku-5-5');
		assert.strictEqual(haiku.reasoningCapabilities, false);
		assert.strictEqual(getModelCapabilities('anthropic', 'claude-haiku-5-5-custom', undefined).recognizedModelName, 'claude-haiku-5-5');
	});

	test('per-model overrides still win over the default window', () => {
		const overridesOfModel = {
			anthropic: {},
			deepseek: {},
			openAICompatible: {},
			ccswitch: { 'brand-new-model-v9': { contextWindow: 32_000 } },
		} satisfies OverridesOfModel;
		const capabilities = getModelCapabilities('ccswitch', 'brand-new-model-v9', overridesOfModel);
		assert.strictEqual(capabilities.contextWindow, 32_000);
	});

	test('the default window leaves room for the system prompt', () => {
		const capabilities = getModelCapabilities('ccswitch', 'brand-new-model-v9', undefined);
		const reserve = getReservedOutputTokenSpace('ccswitch', 'brand-new-model-v9', {
			isReasoningEnabled: false,
			overridesOfModel: undefined,
		});
		// prepareMessages budget = (window - reserve) * 4 chars. The full agent prompt is ~14k
		// chars, so this must hold comfortably or the prompt gets trimmed away.
		assert.ok((capabilities.contextWindow - (reserve ?? 0)) * 4 > 100_000);
	});
});

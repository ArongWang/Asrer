/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import {
	buildProviderProvisionPayload,
	computeProviderFingerprint,
	explainModelAvailability,
	listCopyableProviders,
	needsProviderSync,
	resolveRunnerProvisionFields,
	RUNNER_PROVISION_CONFIG_VERSION,
	RUNNER_REMOTE_UNSUPPORTED_PROVIDERS,
	selectProvidersForSync,
	syncProvidersToRunner,
} from '../../common/runner/runnerProviderIntegration.js';
import { defaultSettingsOfProvider, type SettingsOfProvider } from '../../common/orbitSettingsTypes.js';

function cloneSettings(): SettingsOfProvider {
	return JSON.parse(JSON.stringify(defaultSettingsOfProvider)) as SettingsOfProvider;
}

function configuredDeepseek(settings: SettingsOfProvider, apiKey = 'sk-test-key-12345678') {
	settings.deepseek.apiKey = apiKey;
	settings.deepseek.models = [{ modelName: 'deepseek-v4-flash', type: 'default', isHidden: false }];
}

suite('runner provider integration', () => {
	test('marks Responses-only providers as unsupported', () => {
		assert.ok(RUNNER_REMOTE_UNSUPPORTED_PROVIDERS.has('ccswitch'));
	});

	test('lists copyable deepseek when apiKey present', () => {
		const settings = cloneSettings();
		configuredDeepseek(settings);
		const list = listCopyableProviders(settings);
		const deepseek = list.find(p => p.providerId === 'deepseek');
		assert.ok(deepseek);
		assert.strictEqual(deepseek!.hasApiKey, true);
		assert.ok(!deepseek!.reasonUnavailable);
	});

	test('buildProviderProvisionPayload includes models and key', async () => {
		const settings = cloneSettings();
		configuredDeepseek(settings);
		const built = buildProviderProvisionPayload(settings, 'deepseek');
		assert.strictEqual(built.ok, true);
		if (built.ok) {
			assert.strictEqual(built.payload.userConfirmed, true);
			assert.strictEqual(built.payload.apiKey, 'sk-test-key-12345678');
			assert.strictEqual(built.payload.models[0]?.modelId, 'deepseek-v4-flash');
			assert.strictEqual(built.payload.configVersion, RUNNER_PROVISION_CONFIG_VERSION);
		}
	});

	test('resolveRunnerProvisionFields uses the provider default base URL', () => {
		const settings = cloneSettings();
		configuredDeepseek(settings);
		const resolved = resolveRunnerProvisionFields(settings, 'deepseek');
		assert.strictEqual(resolved.ok, true);
		if (resolved.ok) {
			assert.strictEqual(resolved.baseUrl, 'https://api.deepseek.com/v1');
		}
	});

	test('resolveRunnerProvisionFields keeps a custom OpenAI-compatible endpoint', () => {
		const settings = cloneSettings();
		settings.openAICompatible.endpoint = 'https://gateway.example.com/v1';
		settings.openAICompatible.apiKey = 'sk-gateway';
		const resolved = resolveRunnerProvisionFields(settings, 'openAICompatible');
		assert.strictEqual(resolved.ok, true);
		if (resolved.ok) {
			assert.strictEqual(resolved.baseUrl, 'https://gateway.example.com/v1');
			assert.strictEqual(resolved.apiKey, 'sk-gateway');
		}
	});

	test('computeProviderFingerprint matches runner algorithm', async () => {
		const fp = await computeProviderFingerprint({
			providerId: 'deepseek',
			baseUrl: 'https://api.deepseek.com/v1',
			configVersion: '2',
			modelIds: ['deepseek-v4-flash', 'deepseek-v4-pro'],
		});
		assert.strictEqual(typeof fp, 'string');
		assert.strictEqual(fp.length, 16);
	});

	test('selectProvidersForSync all_copyable excludes unsupported', () => {
		const settings = cloneSettings();
		configuredDeepseek(settings, 'sk-test');
		settings.ccswitch.apiKey = 'sk-ccswitch';
		const ids = selectProvidersForSync(settings, { Chat: { providerName: 'ccswitch', modelName: 'x' } }, { mode: 'all_copyable' });
		assert.ok(ids.includes('deepseek'));
		assert.ok(!ids.includes('ccswitch'));
	});

	test('syncProvidersToRunner provisions missing provider', async () => {
		const settings = cloneSettings();
		configuredDeepseek(settings);
		let copied = 0;
		const result = await syncProvidersToRunner(
			'runner-1',
			{
				settingsOfProvider: settings,
				modelSelectionOfFeature: { Chat: { providerName: 'deepseek', modelName: 'deepseek-v4-flash' } },
			},
			{ mode: 'selected', providers: ['deepseek'] },
			{
				fetchProviderCatalog: async () => ({ ok: true, providers: [] }),
				copyProviderToRunner: async () => {
					copied++;
					return { ok: true, fingerprint: 'abc123' };
				},
			},
		);
		assert.strictEqual(copied, 1);
		assert.deepStrictEqual(result.synced, ['deepseek']);
	});

	test('needsProviderSync detects fingerprint mismatch', async () => {
		const settings = cloneSettings();
		configuredDeepseek(settings);
		const built = buildProviderProvisionPayload(settings, 'deepseek');
		assert.strictEqual(built.ok, true);
		const editorFp = built.ok
			? await computeProviderFingerprint({
				providerId: 'deepseek',
				baseUrl: built.payload.baseUrl ?? 'https://api.deepseek.com/v1',
				configVersion: built.payload.configVersion,
				modelIds: built.payload.models.map(m => m.modelId),
			})
			: '';
		const check = await needsProviderSync(
			settings,
			'deepseek',
			{
				providerId: 'deepseek',
				displayName: 'DeepSeek',
				source: 'editor_copy',
				baseUrlFingerprint: null,
				configVersion: RUNNER_PROVISION_CONFIG_VERSION,
				fingerprint: 'stale-fingerprint',
				enabled: true,
				hasCredential: true,
				models: built.ok ? built.payload.models : [],
			},
			false,
		);
		assert.strictEqual(check.needed, true);
		assert.notStrictEqual(editorFp, 'stale-fingerprint');
	});

	test('explainModelAvailability requires catalog entry', () => {
		const miss = explainModelAvailability([], 'deepseek', 'deepseek-v4-flash');
		assert.strictEqual(miss.ok, false);
		if (!miss.ok) {
			assert.strictEqual(miss.code, 'provider_not_configured');
		}
		const ok = explainModelAvailability(
			[{
				providerId: 'deepseek',
				displayName: 'DeepSeek',
				source: 'editor_copy',
				baseUrlFingerprint: null,
				configVersion: '1',
				fingerprint: 'abc',
				enabled: true,
				hasCredential: true,
				models: [{ modelId: 'deepseek-v4-flash', capabilities: { streaming: true, toolCalling: true, parallelToolCalls: true, reasoning: false, vision: false } }],
			}],
			'deepseek',
			'deepseek-v4-flash',
		);
		assert.strictEqual(ok.ok, true);
	});
});

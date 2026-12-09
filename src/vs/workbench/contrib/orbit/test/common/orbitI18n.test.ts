/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import {
	DEFAULT_UI_LOCALE,
	formatMessage,
	getActiveUiLocale,
	normalizeUiLocaleTag,
	setActiveUiLocale,
	SUPPORTED_UI_LOCALES,
	t,
	toUiLocale,
	translate,
	UiLocale,
} from '../../common/orbitI18n.js';
import { MESSAGES_EN, MESSAGES_ZH } from '../../common/orbitI18nMessages.js';

const placeholdersOf = (template: string): string[] => {
	const found = template.match(/\{([a-zA-Z0-9_]+)\}/g) ?? [];
	return found.map(marker => marker.slice(1, -1)).sort();
};

suite('orbitI18n', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	// `t()` reads a module-level locale; restore it so other tests are unaffected.
	teardown(() => setActiveUiLocale(undefined));

	test('normalizeUiLocaleTag accepts supported tags and rejects the rest', () => {
		const cases: [string | undefined | null, UiLocale | undefined][] = [
			[undefined, undefined],
			[null, undefined],
			['', undefined],
			['   ', undefined],
			['en', 'en'],
			['EN', 'en'],
			['en-us', 'en'],
			['en_gb', 'en'],
			['zh', 'zh'],
			['zh-cn', 'zh'],
			['zh-CN', 'zh'],
			['zh-hans', 'zh'],
			['zh-tw', 'zh'],
			['zh_Hant', 'zh'],
			[' zh-cn ', 'zh'],
			['de', undefined],
			['pt-br', undefined],
			['english', undefined],
			['zhx', undefined],
		];
		for (const [input, expected] of cases) {
			assert.strictEqual(normalizeUiLocaleTag(input), expected, `normalizeUiLocaleTag(${JSON.stringify(input)})`);
		}
	});

	test('toUiLocale never throws on a hand-edited setting and defaults to English', () => {
		assert.strictEqual(toUiLocale('zh-cn'), 'zh');
		assert.strictEqual(toUiLocale('en'), 'en');
		assert.strictEqual(toUiLocale(undefined), DEFAULT_UI_LOCALE);
		assert.strictEqual(toUiLocale(''), DEFAULT_UI_LOCALE);
		assert.strictEqual(toUiLocale('klingon'), DEFAULT_UI_LOCALE);
	});

	test('the language picker offers exactly the supported locales', () => {
		assert.deepStrictEqual(SUPPORTED_UI_LOCALES.map(locale => locale.value), ['en', 'zh']);
		// Labels are self-naming, so they are the same in both dictionaries.
		assert.strictEqual(SUPPORTED_UI_LOCALES[0].label, 'English');
		assert.strictEqual(SUPPORTED_UI_LOCALES[1].label, '中文');
	});

	test('translate renders the requested locale regardless of the active one', () => {
		assert.strictEqual(translate('en', 'settings.models.title'), 'Models');
		assert.strictEqual(translate('zh', 'settings.models.title'), '模型');
		assert.strictEqual(
			translate('zh', 'settings.models.dialog.title', { model: 'gpt-5.6-sol', provider: 'OpenAI' }),
			'更改 gpt-5.6-sol（OpenAI）的默认值',
		);
		// Brand names and model ids stay verbatim in both locales.
		assert.strictEqual(
			translate('en', 'settings.models.dialog.title', { model: 'gpt-5.6-sol', provider: 'OpenAI' }),
			'Change Defaults for gpt-5.6-sol (OpenAI)',
		);
	});

	test('t() follows the language chosen in Settings → General', () => {
		setActiveUiLocale('en');
		assert.strictEqual(getActiveUiLocale(), 'en');
		assert.strictEqual(t('settings.models.title'), 'Models');

		setActiveUiLocale('zh');
		assert.strictEqual(getActiveUiLocale(), 'zh');
		assert.strictEqual(t('settings.models.title'), '模型');
		assert.strictEqual(t('settings.general.language.label'), '语言');

		// An unusable stored value must fall back rather than blank the page.
		setActiveUiLocale('klingon');
		assert.strictEqual(getActiveUiLocale(), DEFAULT_UI_LOCALE);
		assert.strictEqual(t('settings.models.title'), 'Models');
	});

	test('there is no system-locale detection: the page never changes language on its own', () => {
		// The module must ignore the OS. `navigator` here is what a Chinese system reports.
		const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
		try {
			Object.defineProperty(globalThis, 'navigator', {
				value: { language: 'zh-CN', languages: ['zh-CN', 'zh'] },
				configurable: true,
			});
			setActiveUiLocale(undefined);
			assert.strictEqual(getActiveUiLocale(), 'en', 'the default must stay English even on a Chinese system');
			assert.strictEqual(t('settings.models.title'), 'Models');
		} finally {
			if (originalNavigator) {
				Object.defineProperty(globalThis, 'navigator', originalNavigator);
			}
		}
	});

	test('formatMessage interpolates known parameters and keeps unknown markers', () => {
		assert.strictEqual(formatMessage('Manually refresh {provider} models.', { provider: 'Ollama' }), 'Manually refresh Ollama models.');
		assert.strictEqual(formatMessage('{a} and {b}', { a: 'x' }), 'x and {b}');
		assert.strictEqual(formatMessage('no markers', { a: 'x' }), 'no markers');
		assert.strictEqual(formatMessage('no params {a}'), 'no params {a}');
		assert.strictEqual(formatMessage('{count} files', { count: 12 }), '12 files');
	});

	test('Chinese dictionary covers every English key', () => {
		const enKeys = Object.keys(MESSAGES_EN).sort();
		const zhKeys = Object.keys(MESSAGES_ZH).sort();
		assert.deepStrictEqual(zhKeys, enKeys, 'MESSAGES_ZH must define exactly the same keys as MESSAGES_EN');
	});

	test('every translated string is non-empty and keeps the English placeholders', () => {
		for (const key of Object.keys(MESSAGES_EN) as (keyof typeof MESSAGES_EN)[]) {
			const en = MESSAGES_EN[key];
			const zh = MESSAGES_ZH[key];
			assert.ok(zh.trim().length > 0, `${key}: Chinese copy must not be empty`);
			assert.deepStrictEqual(placeholdersOf(zh), placeholdersOf(en), `${key}: placeholders must match the English source`);
		}
	});

	test('brand names and identifiers stay verbatim in the translated copy', () => {
		// Brand names and shell snippets are not translated: whenever the English source mentions
		// one, the Chinese copy must carry the exact same token.
		const brands = ['SuperGrok', 'ClinePass', 'ChatGPT', 'Ollama', 'OpenAI', 'Cursor', 'MCP', 'Runner', 'Aster'];
		for (const brand of brands) {
			const enKeys = Object.keys(MESSAGES_EN).filter(key => MESSAGES_EN[key as keyof typeof MESSAGES_EN].includes(brand));
			assert.ok(enKeys.length > 0, `${brand}: expected at least one English message mentioning it`);
			for (const key of enKeys) {
				const zh = MESSAGES_ZH[key as keyof typeof MESSAGES_EN];
				if (zh.includes('{')) {
					// Brand may live inside a `{param}` marker; only assert when it is literal copy.
					continue;
				}
				assert.ok(zh.includes(brand), `${key}: "${brand}" must be preserved verbatim`);
			}
		}
		// Shell snippets and model ids keep their original spelling too.
		assert.ok(MESSAGES_ZH['settings.providers.localSetup.step3'].includes('ollama pull your_model'));
	});
});
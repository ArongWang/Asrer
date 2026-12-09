/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import type { SettingsPageLanguage } from './orbitSettingsTypes.js';
import { MESSAGES_EN, MESSAGES_ZH, MessageKey } from './orbitI18nMessages.js';

/**
 * Localisation layer for the Aster Settings page only.
 *
 * Deliberately NOT built on `vs/nls`: the Settings UI is bundled by tsup from
 * `browser/react/src`, so its strings never reach the nls metadata scan and would not be
 * picked up by the shipped language packs.
 *
 * The language is a user choice stored in `globalSettings.settingsLanguage` and edited in
 * Settings → General. There is intentionally no system-locale detection: the rest of the
 * editor keeps whatever language it uses, and the Settings page follows only this setting.
 *
 * Only descriptive copy is localised. Model ids, provider brand names, preference keys,
 * URLs, product names and the technical areas MCP / Agents / Skills / Rules are never
 * routed through here.
 */
export type UiLocale = SettingsPageLanguage;

export const DEFAULT_UI_LOCALE: UiLocale = 'en';

/** Options rendered by the Settings → General → Language picker. Labels are self-naming. */
export const SUPPORTED_UI_LOCALES: readonly { value: UiLocale; label: string }[] = [
	{ value: 'en', label: 'English' },
	{ value: 'zh', label: '中文' },
];

/**
 * Maps a stored tag onto a supported locale. Accepts the full tag (`zh-CN`, `zh-Hans`,
 * `en-US`) so a hand-edited settings file keeps working; anything unknown yields
 * `undefined` and the caller falls back to English.
 */
export function normalizeUiLocaleTag(tag: string | undefined | null): UiLocale | undefined {
	if (!tag) {
		return undefined;
	}
	const normalized = tag.trim().toLowerCase();
	if (!normalized) {
		return undefined;
	}
	if (normalized === 'zh' || normalized.startsWith('zh-') || normalized.startsWith('zh_')) {
		return 'zh';
	}
	if (normalized === 'en' || normalized.startsWith('en-') || normalized.startsWith('en_')) {
		return 'en';
	}
	return undefined;
}

/** Turns any persisted value into a usable locale. */
export function toUiLocale(value: string | undefined | null): UiLocale {
	return normalizeUiLocaleTag(value) ?? DEFAULT_UI_LOCALE;
}

const DICTIONARY: Record<UiLocale, Record<MessageKey, string>> = {
	en: MESSAGES_EN,
	zh: MESSAGES_ZH,
};

const PLACEHOLDER = /\{([a-zA-Z0-9_]+)\}/g;

/**
 * Interpolates `{name}` markers. Unknown parameters are left verbatim so a missing value
 * shows up as `{name}` instead of silently rendering `undefined`.
 */
export function formatMessage(template: string, params?: Record<string, string | number>): string {
	if (!params) {
		return template;
	}
	return template.replace(PLACEHOLDER, (match, name: string) => {
		const value = params[name];
		return value === undefined ? match : String(value);
	});
}

/**
 * Translates one message for an explicit locale. Missing entries fall back to English (the
 * dictionary is `Record<MessageKey, string>`, so this is only reachable for stale builds).
 */
export function translate(locale: UiLocale, key: MessageKey, params?: Record<string, string | number>): string {
	const template = DICTIONARY[locale][key] ?? MESSAGES_EN[key];
	return formatMessage(template, params);
}

/**
 * The locale the Settings tree is currently rendered with. The Settings root component
 * pushes `globalSettings.settingsLanguage` here on every render (see `setActiveUiLocale`),
 * which keeps every `t()` call site — including helpers that are not components — in sync
 * without threading a hook through ~300 call sites.
 */
let activeUiLocale: UiLocale = DEFAULT_UI_LOCALE;

/** Called by the Settings root whenever `globalSettings.settingsLanguage` changes. */
export function setActiveUiLocale(value: string | undefined | null): void {
	activeUiLocale = toUiLocale(value);
}

export function getActiveUiLocale(): UiLocale {
	return activeUiLocale;
}

/** Translates a Settings-page message with the active locale. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
	return translate(activeUiLocale, key, params);
}
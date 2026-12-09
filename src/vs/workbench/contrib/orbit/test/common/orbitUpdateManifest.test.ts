/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { canonicalAsterJsonStringify, compareAsterVersions, getCurrentAsterVersion, getAsterPlatformAssetKey, getAsterUpdateManifestUrl, isTrustedAsterUpdateAssetUrl, isValidAsterVersion, normalizeAsterVersion, orbitManifestSigningPayload } from '../../common/orbitUpdateManifest.js';

suite('orbitUpdateManifest', () => {
	test('normalizeAsterVersion strips leading v', () => {
		assert.strictEqual(normalizeAsterVersion('v0.2.0'), '0.2.0');
		assert.strictEqual(normalizeAsterVersion('V1.0.0'), '1.0.0');
	});

	test('compareAsterVersions orders numeric segments', () => {
		assert.ok(compareAsterVersions('0.1.0', '0.2.0') < 0);
		assert.ok(compareAsterVersions('0.2.0', '0.1.0') > 0);
		assert.strictEqual(compareAsterVersions('v0.1.0', '0.1.0'), 0);
		assert.ok(compareAsterVersions('0.1.9', '0.1.10') < 0);
	});

	test('getCurrentAsterVersion prefers orbitVersion', () => {
		assert.strictEqual(getCurrentAsterVersion('9.9.9', '0.1.0'), '0.1.0');
		assert.strictEqual(getCurrentAsterVersion('0.2.0', undefined), '0.2.0');
		assert.strictEqual(getCurrentAsterVersion(undefined, undefined), '0.0.0');
	});

	test('getAsterUpdateManifestUrl includes cache buster', () => {
		const url = getAsterUpdateManifestUrl();
		assert.ok(url.includes('latest.json?t='));
	});

	test('validates release versions and trusted asset URLs', () => {
		assert.strictEqual(isValidAsterVersion('v0.5.2'), true);
		assert.strictEqual(isValidAsterVersion('0.5'), false);
		assert.strictEqual(isValidAsterVersion('0.5.2-beta'), false);
		assert.strictEqual(isTrustedAsterUpdateAssetUrl('https://github.com/ashish200729/orbiteditor/releases/download/v0.5.2/Aster-0.5.2-darwin-arm64.dmg', '0.5.2'), true);
		assert.strictEqual(isTrustedAsterUpdateAssetUrl('https://example.com/Aster-0.5.2.dmg', '0.5.2'), false);
		assert.strictEqual(isTrustedAsterUpdateAssetUrl('https://github.com/ashish200729/orbiteditor/releases/download/v0.5.1/Aster-0.5.1-darwin-arm64.dmg', '0.5.2'), false);
	});

	test('uses package-specific Linux asset keys', () => {
		if (process.platform === 'linux') {
			const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
			assert.strictEqual(getAsterPlatformAssetKey('deb'), `linux-${arch}-deb`);
			assert.strictEqual(getAsterPlatformAssetKey('rpm'), `linux-${arch}-rpm`);
			assert.strictEqual(getAsterPlatformAssetKey('appimage'), `linux-${arch}-appimage`);
			assert.strictEqual(getAsterPlatformAssetKey('deb', 'x64'), 'linux-x64-deb');
			assert.strictEqual(getAsterPlatformAssetKey('appimage', 'arm64'), 'linux-arm64-appimage');
		}
	});

	test('canonicalAsterJsonStringify is independent of key order', () => {
		const a = { version: '1.0.0', assets: { x: { url: 'u', sha256: 's' } }, releasedAt: '2026-01-01' };
		const b = { releasedAt: '2026-01-01', assets: { x: { sha256: 's', url: 'u' } }, version: '1.0.0' };
		assert.strictEqual(canonicalAsterJsonStringify(a), canonicalAsterJsonStringify(b));
	});

	test('canonicalAsterJsonStringify drops undefined-valued keys, matching JSON.stringify semantics', () => {
		const withUndefined = { version: '1.0.0', commit: undefined, assets: {} };
		const withoutKey = { version: '1.0.0', assets: {} };
		assert.strictEqual(canonicalAsterJsonStringify(withUndefined), canonicalAsterJsonStringify(withoutKey));
	});

	test('orbitManifestSigningPayload changes when any signed field changes', () => {
		const base = { version: '1.0.0', releasedAt: '2026-01-01', assets: { 'darwin-arm64': { url: 'u', sha256: 's' } } };
		const changedVersion = { ...base, version: '2.0.0' };
		const changedUrl = { ...base, assets: { 'darwin-arm64': { url: 'other', sha256: 's' } } };
		const payload = orbitManifestSigningPayload(base);
		assert.notStrictEqual(orbitManifestSigningPayload(changedVersion), payload);
		assert.notStrictEqual(orbitManifestSigningPayload(changedUrl), payload);
		// signature itself must never affect the payload it's computed over
		const withSignature = { ...base, signature: 'anything' };
		assert.strictEqual(orbitManifestSigningPayload(withSignature), payload);
	});
});

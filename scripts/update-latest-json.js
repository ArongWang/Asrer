#!/usr/bin/env node
/*---------------------------------------------------------------------------------------------
 *  Updates update/latest.json for the Aster auto-updater.
 *
 *  Usage:
 *    node scripts/update-latest-json.js --version 0.2.0 --tag v0.2.0 \
 *      --asset darwin-arm64=./Aster-0.2.0-darwin-arm64.dmg \
 *      --merge
 *
 *  --merge             Preserve existing platform entries not passed via --asset
 *  --commit            Optional git commit SHA to record in the manifest
 *  --allow-unsigned    Skip Ed25519 signing (local/dev testing only — the app
 *                      refuses to auto-install an unsigned manifest)
 *  --signing-key PATH  Read the Ed25519 PEM from PATH instead of the
 *                      ORBIT_UPDATE_SIGNING_KEY environment variable
 *  --digest KEY=SHA256 Record an already-computed checksum instead of hashing
 *                      a local file (see --from-release for the usual path)
 *  --from-release TAG  Fill every platform checksum from the GitHub release's
 *                      own asset ".digest" field, so publishing a manifest
 *                      needs no 300 MB local download. Requires `gh` auth.
 *  --require-platforms LIST
 *                      Comma-separated platform keys that must all be resolved
 *                      before writing. Missing ones exit with code 3 instead of
 *                      failing, so a publisher can poll until the build jobs
 *                      have uploaded both installers.
 *  --refuse-downgrade  Do not overwrite update/latest.json when it already names
 *                      a newer version than the one being published.
 *
 *  Exit codes: 0 written, 1 error, 3 not ready yet (only with --require-platforms).
 *
 *  Signing requires ORBIT_UPDATE_SIGNING_KEY (or --signing-key): a PEM-encoded
 *  PKCS8 Ed25519 private key (the full "-----BEGIN PRIVATE KEY-----...-----END
 *  PRIVATE KEY-----" block, e.g. as a GitHub Actions secret). The matching
 *  public key is embedded in src/vs/workbench/contrib/orbit/electron-main/
 *  orbitUpdateSignature.ts and scripts/verify-update-manifest.js — regenerate
 *  all three together if the key ever needs to be rotated.
 *--------------------------------------------------------------------------------------------*/

'use strict';

const crypto = require('crypto');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = 'ArongWang/Asrer';

// The release workflow polls for both platform installers to appear. Exit code 3
// means "assets are not published yet, try again", every other failure stays 1
// so a real error is never retried in a loop.
const NOT_READY_EXIT_CODE = 3;

function notReady(message) {
	console.error(`update-latest-json: not ready: ${message}`);
	process.exit(NOT_READY_EXIT_CODE);
}
const VALID_KEYS = new Set([
	'darwin-arm64',
	'darwin-x64',
	'win32-x64',
	'win32-arm64',
	'linux-x64-deb',
	'linux-x64-rpm',
	'linux-x64-appimage',
	'linux-arm64-deb',
	'linux-arm64-rpm',
	'linux-arm64-appimage',
]);

const ARTIFACT_NAMES = {
	'darwin-arm64': (version) => `Aster-${version}-darwin-arm64.dmg`,
	'darwin-x64': (version) => `Aster-${version}-darwin-x64.dmg`,
	'win32-x64': (version) => `Aster-${version}-win32-x64-setup.exe`,
	'win32-arm64': (version) => `Aster-${version}-win32-arm64-setup.exe`,
	'linux-x64-deb': (version) => `Aster-${version}-linux-x64.deb`,
	'linux-x64-rpm': (version) => `Aster-${version}-linux-x64.rpm`,
	'linux-x64-appimage': (version) => `Aster-${version}-linux-x64.AppImage`,
	'linux-arm64-deb': (version) => `Aster-${version}-linux-arm64.deb`,
	'linux-arm64-rpm': (version) => `Aster-${version}-linux-arm64.rpm`,
	'linux-arm64-appimage': (version) => `Aster-${version}-linux-arm64.AppImage`,
};

function sha256(filePath) {
	const data = fs.readFileSync(filePath);
	return crypto.createHash('sha256').update(data).digest('hex');
}

// Keep this byte-for-byte identical to canonicalOrbitJsonStringify in
// src/vs/workbench/contrib/orbit/common/orbitUpdateManifest.ts — this
// script signs with this copy, the app verifies with that one.
function canonicalOrbitJsonStringify(value) {
	if (Array.isArray(value)) {
		return `[${value.map((v) => canonicalOrbitJsonStringify(v === undefined ? null : v)).join(',')}]`;
	}
	if (value !== null && typeof value === 'object') {
		const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
		const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalOrbitJsonStringify(value[k])}`);
		return `{${entries.join(',')}}`;
	}
	return JSON.stringify(value);
}

function signingPayload(manifest) {
	const { version, commit, releasedAt, assets } = manifest;
	return canonicalOrbitJsonStringify({ version, commit, releasedAt, assets });
}

function signManifest(manifest, allowUnsigned) {
	const keyPem = process.env.ORBIT_UPDATE_SIGNING_KEY;
	if (!keyPem) {
		if (allowUnsigned) {
			console.warn('WARNING: ORBIT_UPDATE_SIGNING_KEY not set — writing an UNSIGNED manifest (--allow-unsigned). The app will refuse to auto-install from this manifest.');
			return manifest;
		}
		throw new Error(
			'ORBIT_UPDATE_SIGNING_KEY is not set. Refusing to publish an unsigned update manifest ' +
			'(the app will not auto-install from it, silently degrading every user to manual updates). ' +
			'Set the signing key, or pass --allow-unsigned for local/dev testing only.'
		);
	}
	const privateKey = crypto.createPrivateKey(keyPem);
	const payload = Buffer.from(signingPayload(manifest), 'utf8');
	const signature = crypto.sign(null, payload, privateKey).toString('base64');
	return { ...manifest, signature };
}

function releaseUrl(tag, version, platformKey) {
	const fileName = ARTIFACT_NAMES[platformKey](version);
	return `https://github.com/${REPO}/releases/download/${tag}/${fileName}`;
}

/**
 * Read per-platform sha256 checksums straight from a published GitHub release.
 * GitHub computes an asset digest server-side, so this avoids downloading the
 * installers just to hash them. Asset names must match ARTIFACT_NAMES exactly,
 * which is also what makes the mapping from asset to platform key unambiguous.
 */
function fetchReleaseDigests(tag, version) {
	let raw;
	try {
		raw = execFileSync('gh', ['release', 'view', tag, '--repo', REPO, '--json', 'assets'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe'],
		});
	} catch (error) {
		const detail = error.stderr ? String(error.stderr).trim() : error.message;
		if (/not found|HTTP 404/i.test(detail)) {
			const pending = new Error(`release ${tag} does not exist yet: ${detail}`);
			pending.notReady = true;
			throw pending;
		}
		throw new Error(`could not read release ${tag} (is it published, and is gh authenticated?): ${detail}`);
	}

	let assets;
	try {
		assets = JSON.parse(raw).assets;
	} catch (error) {
		throw new Error(`could not parse gh release view output for ${tag}: ${error.message}`);
	}
	if (!Array.isArray(assets)) {
		throw new Error(`gh release view ${tag} returned no asset list`);
	}

	const keyForAssetName = new Map();
	for (const [platformKey, nameForVersion] of Object.entries(ARTIFACT_NAMES)) {
		keyForAssetName.set(nameForVersion(version), platformKey);
	}

	const digests = {};
	for (const asset of assets) {
		const platformKey = keyForAssetName.get(asset.name);
		if (!platformKey) {
			continue;
		}
		const match = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || '');
		if (!match) {
			throw new Error(
				`release asset ${asset.name} has no sha256 digest (got "${asset.digest || 'none'}"). ` +
				`Pass --asset ${platformKey}=<local file> to hash a local copy instead.`
			);
		}
		digests[platformKey] = match[1].toLowerCase();
	}

	if (Object.keys(digests).length === 0) {
		throw new Error(`release ${tag} has no assets named like Aster-${version}-<platform>; nothing to checksum`);
	}
	return digests;
}

function parseArgs(argv) {
	const opts = {
		version: '',
		tag: '',
		commit: undefined,
		merge: false,
		allowUnsigned: false,
		signingKeyPath: '',
		fromRelease: '',
		requirePlatforms: [],
		refuseDowngrade: false,
		assets: {},
		digests: {},
	};

	for (let i = 2; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === '--merge') {
			opts.merge = true;
		} else if (arg === '--allow-unsigned') {
			opts.allowUnsigned = true;
		} else if (arg === '--refuse-downgrade') {
			opts.refuseDowngrade = true;
		} else if (arg === '--require-platforms') {
			opts.requirePlatforms = (argv[++i] || '').split(',').map(value => value.trim()).filter(Boolean);
		} else if (arg === '--signing-key') {
			opts.signingKeyPath = argv[++i];
		} else if (arg === '--from-release') {
			opts.fromRelease = argv[++i];
		} else if (arg === '--digest') {
			const pair = argv[++i] || '';
			const eq = pair.indexOf('=');
			if (eq === -1) {
				throw new Error(`Invalid --digest value "${pair}" (expected key=sha256)`);
			}
			opts.digests[pair.slice(0, eq)] = pair.slice(eq + 1);
		} else if (arg === '--version') {
			opts.version = argv[++i];
		} else if (arg === '--tag') {
			opts.tag = argv[++i];
		} else if (arg === '--commit') {
			opts.commit = argv[++i];
		} else if (arg === '--asset') {
			const pair = argv[++i];
			const eq = pair.indexOf('=');
			if (eq === -1) {
				throw new Error(`Invalid --asset value "${pair}" (expected key=path)`);
			}
			opts.assets[pair.slice(0, eq)] = pair.slice(eq + 1);
		} else {
			throw new Error(`Unknown argument: ${arg}`);
		}
	}

	if (!opts.version) {
		const product = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'product.json'), 'utf8'));
		opts.version = product.orbitVersion;
	}
	if (!opts.tag) {
		opts.tag = `v${opts.version.replace(/^v/i, '')}`;
	}

	return opts;
}

function loadExistingManifest(manifestPath) {
	if (!fs.existsSync(manifestPath)) {
		return { version: '', releasedAt: '', assets: {} };
	}
	return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

function compareVersions(left, right) {
	const a = left.split('.').map(Number);
	const b = right.split('.').map(Number);
	for (let i = 0; i < 3; i++) {
		const diff = (a[i] || 0) - (b[i] || 0);
		if (diff !== 0) {
			return diff;
		}
	}
	return 0;
}

function main() {
	const opts = parseArgs(process.argv);
	const root = process.cwd();
	const manifestPath = path.join(root, 'update', 'latest.json');
	const versionPattern = /^\d+\.\d+\.\d+$/;
	if (!versionPattern.test(opts.version)) {
		throw new Error(`Invalid release version "${opts.version}" (expected x.y.z)`);
	}
	if (opts.tag !== `v${opts.version}`) {
		throw new Error(`Release tag must be exactly v${opts.version}`);
	}

	if (opts.signingKeyPath) {
		const resolvedKeyPath = path.resolve(root, opts.signingKeyPath);
		if (!fs.existsSync(resolvedKeyPath)) {
			throw new Error(`Signing key not found: ${resolvedKeyPath}`);
		}
		process.env.ORBIT_UPDATE_SIGNING_KEY = fs.readFileSync(resolvedKeyPath, 'utf8');
	}

	if (opts.fromRelease) {
		if (opts.fromRelease !== opts.tag) {
			throw new Error(`--from-release must name the release being published (${opts.tag}), got ${opts.fromRelease}`);
		}
		let fetched;
		try {
			fetched = fetchReleaseDigests(opts.fromRelease, opts.version);
		} catch (error) {
			if (error.notReady) {
				notReady(error.message);
			}
			throw error;
		}
		for (const [platformKey, digest] of Object.entries(fetched)) {
			opts.digests[platformKey] ??= digest;
		}
	}

	if (opts.requirePlatforms.length) {
		const missing = opts.requirePlatforms.filter(platformKey => !opts.digests[platformKey]);
		if (missing.length) {
			notReady(`release ${opts.tag} is missing ${missing.join(', ')}`);
		}
	}
	if (opts.commit && !/^[0-9a-f]{7,40}$/i.test(opts.commit)) {
		throw new Error('Release commit must be a 7-40 character hexadecimal Git commit ID');
	}

	const existing = opts.merge ? loadExistingManifest(manifestPath) : { assets: {} };
	if (opts.refuseDowngrade && existing.version && compareVersions(existing.version, opts.version) > 0) {
		throw new Error(
			`update/latest.json already advertises ${existing.version}, which is newer than ${opts.version}; ` +
			'refusing to downgrade it (drop --refuse-downgrade if this is intentional)'
		);
	}
	// Never carry packages from an older release into a new version. Doing so
	// labels stale binaries as the new release and can downgrade installations.
	const assets = opts.merge && existing.version === opts.version ? { ...existing.assets } : {};

	for (const [platformKey, filePath] of Object.entries(opts.assets)) {
		if (!VALID_KEYS.has(platformKey)) {
			throw new Error(`Unknown platform key "${platformKey}". Valid: ${[...VALID_KEYS].join(', ')}`);
		}

		const resolved = path.resolve(root, filePath);
		if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
			throw new Error(`Asset file not found for ${platformKey}: ${resolved}`);
		}
		const expectedName = ARTIFACT_NAMES[platformKey](opts.version);
		if (path.basename(resolved) !== expectedName) {
			throw new Error(`Asset for ${platformKey} must be named ${expectedName}`);
		}

		assets[platformKey] = {
			url: releaseUrl(opts.tag, opts.version, platformKey),
			sha256: sha256(resolved),
		};
	}

	for (const [platformKey, digest] of Object.entries(opts.digests)) {
		if (!VALID_KEYS.has(platformKey)) {
			throw new Error(`Unknown platform key "${platformKey}". Valid: ${[...VALID_KEYS].join(', ')}`);
		}
		if (!/^[0-9a-f]{64}$/i.test(digest)) {
			throw new Error(`Invalid sha256 for ${platformKey}: "${digest}"`);
		}
		assets[platformKey] = {
			url: releaseUrl(opts.tag, opts.version, platformKey),
			sha256: digest.toLowerCase(),
		};
	}

	if (Object.keys(assets).length === 0) {
		throw new Error('No assets specified. Pass at least one --asset key=path, --digest key=sha256, or --from-release <tag>');
	}

	const manifest = {
		version: opts.version,
		releasedAt: new Date().toISOString().slice(0, 10),
		assets,
	};

	if (opts.commit) {
		manifest.commit = opts.commit;
	}

	const signedManifest = signManifest(manifest, opts.allowUnsigned);

	fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
	fs.writeFileSync(manifestPath, JSON.stringify(signedManifest, null, '\t') + '\n');
	console.log(`Updated ${manifestPath}`);
	console.log(JSON.stringify(signedManifest, null, 2));
}

main();

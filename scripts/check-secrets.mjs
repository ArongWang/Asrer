#!/usr/bin/env node
/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Aster contributors. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Minimal secret scanner, used to stop credentials from reaching this repository.
 *
 * Modes:
 *   node scripts/check-secrets.mjs                 scan tracked files in the working tree
 *   node scripts/check-secrets.mjs --staged        scan the staged index (used by the pre-commit hook)
 *   node scripts/check-secrets.mjs --all-history   scan every reachable commit
 *
 * Exits with code 1 when a credential is found. Findings are masked so that CI
 * logs and terminal scrollback cannot leak the secret a second time.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const MAX_BUFFER = 256 * 1024 * 1024;

/** Blobs larger than this are never scanned (assets, bundles, generated output). */
const MAX_SCAN_BYTES = 2 * 1024 * 1024;
/** Per-`git cat-file --batch` buffer; a batch that overflows is retried smaller. */
const MAX_BATCH_BUFFER = 32 * 1024 * 1024;

/** High-confidence credential shapes. Keep these tight enough to avoid false positives. */
const RULES = [
	{ id: 'openrouter-key', re: /\bsk-or-v1-[0-9a-f]{64}\b/g },
	{ id: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
	{ id: 'openai-key', re: /\bsk-(?:proj-)?[A-Za-z0-9]{32,}\b/g },
	{ id: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
	{ id: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/g },
	{ id: 'gitee-token', re: /\bgitee_[A-Za-z0-9]{20,}\b/g },
	{ id: 'slack-token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g },
	{ id: 'aws-access-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
	{ id: 'assigned-secret', re: /\b(?:api[_-]?key|secret|token|password|passwd|access[_-]?key)\b['"]?\s*[:=]\s*['"](?=[A-Za-z0-9_\-./+=]*\d)([A-Za-z0-9_\-./+=]{24,})['"]/gi },
];

/**
 * Rules that need more than one line of context: a bare PEM header shows up in
 * regexes, docs and signing helpers, while a real key always carries a base64 body.
 */
const BLOCK_RULES = [
	{ id: 'private-key', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----[\r\n]+[A-Za-z0-9+/=]{64}/g },
];

/** Lines that read a credential from the environment or are obvious placeholders. */
const ALLOWED_LINE = /(placeholder|example|dummy|sample|redacted|xxxx|<your|your[_-]?key|api[_-]?key\s*[:=]\s*['"]?\s*$|process\.env|import\.meta\.env|os\.environ|getenv|\$\{|\bpreview\b|sk-or-key)/i;

const SKIP_EXTENSIONS = new Set([
	'.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.icns', '.bmp', '.tiff',
	'.dmg', '.zip', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar',
	'.exe', '.dll', '.so', '.dylib', '.node', '.wasm', '.bin', '.jar', '.class',
	'.pdf', '.ttf', '.otf', '.woff', '.woff2', '.eot',
	'.mp3', '.mp4', '.mov', '.webm', '.wav', '.flac',
	'.vsix', '.snap', '.deb', '.rpm', '.AppImage', '.p12', '.pfx', '.keystore',
]);

const SKIP_PATHS = [
	/^node_modules\//, /\/node_modules\//,
	/^\.git\//, /^out\//, /^out-build\//, /^out-vscode\//, /^out-vscode-min\//,
	/\/dist\//, /^test_data\//, /^coverage\//,
	/(^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/,
];

const args = new Set(process.argv.slice(2));

/** Committed test vectors: sealed Copilot fixtures used by the upstream AgentHost tests. */
const ALLOWED_VALUE_PREFIXES = ['copilot-sealed.'];

function mask(secret) {
	if (secret.length <= 12) {
		return `${secret.slice(0, 3)}***`;
	}
	return `${secret.slice(0, 5)}***${secret.slice(-3)}`;
}

function skipPath(file) {
	if (SKIP_EXTENSIONS.has(file.slice(file.lastIndexOf('.')).toLowerCase())) {
		return true;
	}
	return SKIP_PATHS.some(pattern => pattern.test(file));
	return SKIP_PATHS.some(pattern => pattern.test(file));
}

/**
 * Test fixtures are spelled out on purpose: `aaaaaaa`, `ABCDEFGH...`, `1234567890`.
 * Real credentials do not contain long runs of consecutive characters.
 */
function isSequentialOrRepeated(value) {
	if (/(.)\1{7,}/.test(value)) {
		return true;
	}
	let run = 1;
	for (let index = 1; index < value.length; index++) {
		const step = value.charCodeAt(index) - value.charCodeAt(index - 1);
		const sequential = step === 1 || step === -1 || (step === 1 - 10 || step === 10 - 1);
		run = sequential ? run + 1 : 1;
		if (run >= 8) {
			return true;
		}
	}
	return false;
}

function entropy(value) {
	const counts = new Map();
	for (const char of value) {
		counts.set(char, (counts.get(char) ?? 0) + 1);
	}
	let bits = 0;
	for (const count of counts.values()) {
		const probability = count / value.length;
		bits -= probability * Math.log2(probability);
	}
	return bits;
}

/** Keys found through the generic `name: '<value>'` rule must also look random. */
function isPlausibleCredential(value) {
	return /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && entropy(value) >= 3.2;
}

function scanText(file, content, findings, context) {
	if (content.includes('\u0000')) {
		return;
	}
	const lines = content.split('\n');
	for (let index = 0; index < lines.length; index++) {
		const line = lines[index];
		if (ALLOWED_LINE.test(line)) {
			continue;
		}
		for (const rule of RULES) {
			rule.re.lastIndex = 0;
			let match;
			while ((match = rule.re.exec(line)) !== null) {
				const secret = match[1] ?? match[0];
				if (match[0].length === 0) {
					break;
				}
				if (ALLOWED_VALUE_PREFIXES.some(prefix => secret.startsWith(prefix))) {
					continue;
				}
				const plausible = rule.id === 'assigned-secret'
					? isPlausibleCredential(secret)
					: !isSequentialOrRepeated(secret);
				if (plausible) {
					findings.push({ context, file, line: index + 1, rule: rule.id, preview: mask(secret) });
				}
			}
		}
	}
	for (const rule of BLOCK_RULES) {
		rule.re.lastIndex = 0;
		let match;
		while ((match = rule.re.exec(content)) !== null) {
			const line = content.slice(0, match.index).split('\n').length;
			findings.push({ context, file, line, rule: rule.id, preview: '<pem block>' });
			if (match[0].length === 0) {
				break;
			}
		}
	}
}

function git(args, options = {}) {
	return execFileSync('git', args, { encoding: 'utf8', maxBuffer: MAX_BUFFER, ...options });
}

function scanWorkingTree(findings) {
	const files = git(['ls-files', '-z']).split('\u0000').filter(Boolean);
	for (const file of files) {
		if (skipPath(file)) {
			continue;
		}
		let content;
		try {
			content = readFileSync(join(ROOT, file), 'utf8');
		} catch {
			continue; // deleted in the working tree
		}
		scanText(file, content, findings, 'working tree');
	}
}

function scanStaged(findings) {
	const files = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']).split('\u0000').filter(Boolean);
	for (const file of files) {
		if (skipPath(file)) {
			continue;
		}
		let content;
		try {
			content = git(['show', `:${file}`]);
		} catch {
			continue;
		}
		scanText(file, content, findings, 'staged');
	}
}

/**
 * Parse the output of `git cat-file --batch` and scan each blob.
 * Offsets are byte offsets, so the buffer must not be decoded up front.
 */
function parseBatch(output, blobPaths, findings) {
	let cursor = 0;
	while (cursor < output.length) {
		const headerEnd = output.indexOf(0x0a, cursor);
		if (headerEnd < 0) {
			break;
		}
		const header = output.toString('utf8', cursor, headerEnd);
		const [, type, size] = header.split(' ');
		if (type !== 'blob') {
			cursor = headerEnd + 1; // `<object> missing` or a non-blob record
			continue;
		}
		const start = headerEnd + 1;
		const end = start + Number(size);
		const objectId = header.slice(0, header.indexOf(' '));
		scanText(blobPaths.get(objectId) ?? objectId, output.toString('utf8', start, end), findings, `history ${objectId.slice(0, 12)}`);
		cursor = end + 1; // records are separated by a single newline
	}
}

function scanHistory(findings) {
	// Collect every reachable blob once, keeping the first path it was ever seen at.
	// `git grep <all revs>` re-scans each tree per commit, which is far too slow here.
	const blobPaths = new Map();
	for (const raw of git(['rev-list', '--objects', '--all']).split('\n')) {
		const space = raw.indexOf(' ');
		if (space <= 0) {
			continue;
		}
		const objectId = raw.slice(0, space);
		const file = raw.slice(space + 1);
		if (!file || blobPaths.has(objectId) || skipPath(file)) {
			continue;
		}
		blobPaths.set(objectId, file);
	}
	if (blobPaths.size === 0) {
		return;
	}

	// Ask git for sizes first, so multi-megabyte assets never enter memory.
	const checks = git(['cat-file', '--batch-check'], { input: `${[...blobPaths.keys()].join('\n')}\n` });
	const candidates = [];
	for (const line of checks.split('\n')) {
		const [objectId, type, size] = line.split(' ');
		if (type !== 'blob') {
			continue;
		}
		const bytes = Number(size);
		if (!Number.isFinite(bytes) || bytes > MAX_SCAN_BYTES) {
			continue;
		}
		candidates.push(objectId);
	}

	let offset = 0;
	let batchSize = 100;
	while (offset < candidates.length) {
		const slice = candidates.slice(offset, offset + batchSize);
		try {
			const output = execFileSync('git', ['cat-file', '--batch'], {
				input: `${slice.join('\n')}\n`,
				maxBuffer: MAX_BATCH_BUFFER,
			});
			parseBatch(output, blobPaths, findings);
			offset += slice.length;
			batchSize = Math.min(100, batchSize + 10);
		} catch (error) {
			if (error.code === 'ENOBUFS' && slice.length > 1) {
				batchSize = Math.max(1, Math.floor(slice.length / 2));
				continue; // retry the same offset with a smaller batch
			}
			throw error;
		}
	}
}

const findings = [];
try {
	if (args.has('--staged')) {
		scanStaged(findings);
	} else if (args.has('--all-history')) {
		scanHistory(findings);
	} else {
		scanWorkingTree(findings);
	}
} catch (error) {
	// A broken scan must never look like a clean scan.
	process.stderr.write(`\ncheck-secrets: scan failed: ${error.message}\n`);
	process.exit(2);
}

const seen = new Set();
const unique = findings.filter(finding => {
	const key = `${finding.context}|${finding.file}|${finding.line}|${finding.rule}`;
	if (seen.has(key)) {
		return false;
	}
	seen.add(key);
	return true;
});

if (unique.length === 0) {
	process.stdout.write('check-secrets: no credentials found\n');
	process.exit(0);
}

process.stderr.write(`\ncheck-secrets: found ${unique.length} credential(s)\n\n`);
for (const finding of unique) {
	process.stderr.write(`  ${finding.file}:${finding.line}  [${finding.rule}] ${finding.preview}  (${finding.context})\n`);
}
process.stderr.write(`
Remove the credential, or read it from the environment / VS Code settings instead.
If the value is a placeholder, add "placeholder" to the line or an allow rule to
scripts/check-secrets.mjs. If a real credential was committed, revoke it first:
deleting the commit is not enough, it stays in git history.

`);
process.exit(1);

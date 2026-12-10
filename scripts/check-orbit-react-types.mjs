#!/usr/bin/env node
/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

/**
 * Type-checks the Aster React sources.
 *
 * `src/tsconfig.json` only includes `*.ts`, so nothing under `browser/react/src` used to be
 * type-checked: the React bundles are produced by esbuild, which happily compiles code that
 * references a symbol that no longer exists. That is how a stale
 * `accessor.get(IOpenAiCodexAuthService)` shipped and blanked the whole Settings page at
 * runtime. `src/tsconfig.react-check.json` closes that hole by adding `*.tsx` and JSX.
 *
 * Legacy backlog: about twenty React files were never type-checked and still carry errors
 * (unsafe casts through `never`, missing unions, unused narrowing). They are recorded in
 * `scripts/orbit-react-type-baseline.json` by file name so this check can be enforced for
 * everything else today. Burn the list down by fixing a file and running
 * `npm run check-react:update-baseline`; do not add entries by hand.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = path.join(repoRoot, 'scripts', 'orbit-react-type-baseline.json');
const tsconfig = path.join('src', 'tsconfig.react-check.json');
const updateBaseline = process.argv.includes('--update-baseline');

const ERROR_LINE = /^(?<file>.+?)\((?<line>\d+),(?<column>\d+)\): error (?<code>TS\d+): (?<message>.*)$/;

const tsc = spawnSync(
	process.execPath,
	['--max-old-space-size=8192', path.join('node_modules', 'typescript', 'bin', 'tsc'), '-p', tsconfig, '--pretty', 'false'],
	{ cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);

if (tsc.error) {
	console.error(`check-react: could not run TypeScript: ${tsc.error.message}`);
	process.exit(1);
}
if (tsc.status !== null && tsc.status !== 0 && tsc.status !== 2) {
	console.error(`check-react: TypeScript exited with ${tsc.status}`);
	console.error(tsc.stderr ?? '');
	process.exit(1);
}

const errors = (tsc.stdout ?? '')
	.split('\n')
	.map(line => ERROR_LINE.exec(line.trim()))
	.filter(Boolean)
	.map(match => ({
		file: path.relative(repoRoot, path.resolve(repoRoot, match.groups.file)).split(path.sep).join('/'),
		code: match.groups.code,
		message: match.groups.message,
	}));

const countsByFile = () => {
	const counts = {};
	for (const error of errors) counts[error.file] = (counts[error.file] ?? 0) + 1;
	return counts;
};

if (updateBaseline) {
	const counts = countsByFile();
	writeFileSync(
		baselinePath,
		JSON.stringify({
			$comment: 'React files that were never type-checked. Burn this list down; do not add entries by hand.',
			legacyFiles: Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))),
		}, null, '\t') + '\n',
	);
	console.log(`check-react: baseline updated with ${Object.keys(counts).length} legacy files (${errors.length} errors).`);
	process.exit(0);
}

const baseline = existsSync(baselinePath)
	? JSON.parse(readFileSync(baselinePath, 'utf8')).legacyFiles ?? {}
	: {};

const newErrors = errors.filter(error => !(error.file in baseline));
const knownErrors = errors.length - newErrors.length;

if (newErrors.length === 0) {
	console.log(`check-react: no new type errors (${knownErrors} known errors in ${Object.keys(baseline).length} legacy React files).`);
	process.exit(0);
}

console.error(`check-react: ${newErrors.length} new type error(s) outside the legacy baseline:\n`);
for (const error of newErrors) {
	console.error(`  ${error.file}\n    ${error.code}: ${error.message}`);
}
console.error('\nFix these. Only unfixable legacy debt may go into the baseline, via `npm run check-react:update-baseline`.');
process.exit(1);

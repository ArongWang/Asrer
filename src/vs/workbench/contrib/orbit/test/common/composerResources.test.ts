/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import { URI } from '../../../../../base/common/uri.js';
import {
	buildComposerChipHtml,
	composerResourceBasename,
	composerResourceFromSelection,
	composerResourceKey,
	composerResourcePathLabel,
	composerResourceToSelection,
	dedupeComposerUris,
	escapeComposerHtml,
	isResourceStagingSelection,
	addComposerResources,
	parseComposerResourceJson,
	parseComposerUriList,
	removeComposerResources,
	type ComposerResource,
} from '../../common/composerResources.js';
import { StagingSelectionItem } from '../../common/chatThreadServiceTypes.js';

const fileUri = URI.file('/repo/src/foo.ts');
const otherFileUri = URI.file('/repo/src/bar.ts');

const resource = (uri: URI, kind: ComposerResource['kind'] = 'file'): ComposerResource => ({
	kind,
	uri,
	name: composerResourceBasename(uri),
	pathLabel: `src/${composerResourceBasename(uri)}`,
});

suite('composerResources', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('basename ignores trailing slashes for folders', () => {
		assert.strictEqual(composerResourceBasename(URI.file('/repo/src/components')), 'components');
		assert.strictEqual(composerResourceBasename(URI.parse('file:///repo/src/components/')), 'components');
		assert.strictEqual(composerResourceBasename(URI.file('/repo/src/foo.ts')), 'foo.ts');
	});

	test('path label is workspace-relative and single-root does not add a prefix', () => {
		const folders = [{ name: 'app', uri: URI.file('/repo') }];
		assert.strictEqual(composerResourcePathLabel(fileUri, folders), 'src/foo.ts');
	});

	test('path label is qualified with the folder name in a multi-root workspace', () => {
		const folders = [
			{ name: 'app', uri: URI.file('/repo') },
			{ name: 'lib', uri: URI.file('/repo/lib') },
		];
		assert.strictEqual(composerResourcePathLabel(fileUri, folders), 'app/src/foo.ts');
		assert.strictEqual(composerResourcePathLabel(URI.file('/repo/lib/index.ts'), folders), 'lib/index.ts');
	});

	test('path label falls back to the absolute path outside every workspace folder', () => {
		const folders = [{ name: 'app', uri: URI.file('/repo') }];
		assert.strictEqual(composerResourcePathLabel(URI.file('/elsewhere/x.ts'), folders), '/elsewhere/x.ts');
	});

	test('uri lists skip comments and blank lines', () => {
		const raw = '# comment\r\nfile:///repo/src/foo.ts\r\n\r\nfile:///repo/src/bar.ts\n';
		const uris = parseComposerUriList(raw).map(uri => uri.toString());
		assert.deepStrictEqual(uris, ['file:///repo/src/foo.ts', 'file:///repo/src/bar.ts']);
	});

	test('uri lists tolerate malformed entries', () => {
		assert.deepStrictEqual(parseComposerUriList(null), []);
		assert.strictEqual(parseComposerUriList('not a uri').length, 0);
	});

	test('explorer JSON payloads accept both bare and object shapes', () => {
		const raw = JSON.stringify(['file:///repo/a.ts', { uri: 'file:///repo/b.ts' }]);
		assert.deepStrictEqual(
			parseComposerResourceJson(raw).map(uri => uri.toString()),
			['file:///repo/a.ts', 'file:///repo/b.ts'],
		);
		assert.deepStrictEqual(parseComposerResourceJson('{"uri":"file:///repo/a.ts"}'), []);
		assert.deepStrictEqual(parseComposerResourceJson(undefined), []);
	});

	test('dropped uris are deduped but keep drag order', () => {
		const uris = dedupeComposerUris([fileUri, otherFileUri, fileUri]);
		assert.deepStrictEqual(uris.map(uri => uri.toString()), [fileUri.toString(), otherFileUri.toString()]);
	});

	test('staging selections round-trip through resources', () => {
		const fileSelection: StagingSelectionItem = {
			type: 'File',
			uri: fileUri,
			language: 'typescript',
			state: { wasAddedAsCurrentFile: false },
		};
		const folderSelection: StagingSelectionItem = { type: 'Folder', uri: URI.file('/repo/src'), language: undefined, state: undefined };
		assert.ok(isResourceStagingSelection(fileSelection));
		assert.ok(isResourceStagingSelection(folderSelection));

		const fromFile = composerResourceFromSelection(fileSelection, 'src/foo.ts');
		assert.strictEqual(fromFile.kind, 'file');
		assert.strictEqual(fromFile.name, 'foo.ts');
		assert.strictEqual(fromFile.pathLabel, 'src/foo.ts');

		const backToFile = composerResourceToSelection(fromFile, 'typescript');
		assert.strictEqual(backToFile.type, 'File');
		assert.deepStrictEqual(backToFile.uri.toString(), fileUri.toString());

		const fromFolder = composerResourceFromSelection(folderSelection, 'src');
		assert.strictEqual(fromFolder.kind, 'folder');
		const backToFolder = composerResourceToSelection(fromFolder, '');
		assert.strictEqual(backToFolder.type, 'Folder');
	});

	test('key distinguishes kind and uri', () => {
		const file = resource(fileUri, 'file');
		const folder = resource(fileUri, 'folder');
		assert.notStrictEqual(composerResourceKey(file), composerResourceKey(folder));
		assert.strictEqual(composerResourceKey(file), composerResourceKey(resource(fileUri, 'file')));
	});

	test('adding resources keeps non-resource selections and earlier files', () => {
		const codeSelection: StagingSelectionItem = {
			type: 'CodeSelection',
			uri: fileUri,
			language: 'typescript',
			range: [0, 4],
			state: { wasAddedAsCurrentFile: false },
		};
		const existingFile: StagingSelectionItem = {
			type: 'File',
			uri: otherFileUri,
			language: 'typescript',
			state: { wasAddedAsCurrentFile: false },
		};
		const merged = addComposerResources([codeSelection, existingFile], [resource(fileUri)], () => 'typescript');
		assert.deepStrictEqual(merged.map(selection => selection.type), ['CodeSelection', 'File', 'File']);
		const mergedFile = merged[2] as Extract<StagingSelectionItem, { type: 'File' }>;
		assert.strictEqual(mergedFile.uri.toString(), fileUri.toString());
	});

	test('adding resources keeps earlier drops and ignores duplicates', () => {
		const first = addComposerResources([], [resource(fileUri)], () => 'typescript');
		assert.strictEqual(first.length, 1);

		const second = addComposerResources(first, [resource(fileUri), resource(otherFileUri)], () => 'typescript');
		assert.strictEqual(second.length, 2);
		assert.deepStrictEqual(
			second.map(selection => selection.type === 'File' ? selection.uri.toString() : ''),
			[fileUri.toString(), otherFileUri.toString()],
		);
	});

	test('removing a resource keeps unrelated selections', () => {
		const selections: StagingSelectionItem[] = [
			{ type: 'File', uri: fileUri, language: 'typescript', state: { wasAddedAsCurrentFile: false } },
			{ type: 'Folder', uri: URI.file('/repo/src'), language: undefined, state: undefined },
		];
		const remaining = removeComposerResources(selections, [resource(fileUri)]);
		assert.strictEqual(remaining.length, 1);
		assert.strictEqual(remaining[0].type, 'Folder');
	});

	test('chip markup is escaped and carries the resolved uri, not the label', () => {
		const html = buildComposerChipHtml(
			{ kind: 'file', uri: fileUri, name: 'a"<b>.ts', pathLabel: 'src/a"<b>.ts' },
			['file-icon', 'ext-ts'],
		);
		assert.ok(html.includes('data-chip-uri="file:///repo/src/foo.ts"'));
		assert.ok(html.includes('data-chip-kind="file"'));
		assert.ok(html.includes('contenteditable="false"'));
		assert.ok(!html.includes('a"<b>.ts'));
		assert.ok(html.includes('a&quot;&lt;b&gt;.ts'));
		assert.ok(html.includes('monaco-icon-label file-icon ext-ts'));
	});

	test('html escaping covers all five entities', () => {
		assert.strictEqual(escapeComposerHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
	});
});

/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { URI } from '../../../../../base/common/uri.js';
import {
	AGENT_RULES_FILE_NAME,
	MAX_WORKSPACE_INSTRUCTIONS_CHARS,
	WORKSPACE_INSTRUCTIONS_HEADER,
	WORKSPACE_INSTRUCTIONS_TRUNCATION_MARKER,
	WORKSPACE_RULES_FILE_NAME,
	collectWorkspaceInstructionSections,
	normalizeInstructionText,
	renderWorkspaceInstructions,
} from '../../common/workspaceInstructions.js';

/** Builds a reader backed by a path→content map, recording every requested URI. */
function readerFor(files: Record<string, string>, opts?: { failFor?: string[] }) {
	const requested: string[] = [];
	const readTextFile = async (uri: URI) => {
		const key = uri.fsPath;
		requested.push(key);
		if (opts?.failFor?.includes(key)) throw new Error(`EACCES: ${key}`);
		return key in files ? files[key] : null;
	};
	return { readTextFile, requested };
}

const root = URI.file('/repo');
const other = URI.file('/other');

suite('workspace instructions', () => {
	test('normalizes empty input, BOM and whitespace', () => {
		assert.strictEqual(normalizeInstructionText(undefined), undefined);
		assert.strictEqual(normalizeInstructionText(null), undefined);
		assert.strictEqual(normalizeInstructionText('   \n\t '), undefined);
		assert.strictEqual(normalizeInstructionText('\uFEFF'), undefined);
		assert.strictEqual(normalizeInstructionText('\uFEFF  use tabs\n'), 'use tabs');
	});

	test('injects nothing when both rule files and the global setting are absent', async () => {
		const { readTextFile } = readerFor({});
		const sections = await collectWorkspaceInstructionSections({
			globalInstructions: '',
			workspaceFolderUris: [root],
			readTextFile,
		});
		assert.deepStrictEqual(sections, []);
		assert.strictEqual(renderWorkspaceInstructions(sections), '', 'no header, no placeholder, no empty label');
	});

	test('injects nothing when no workspace folder is open and no global setting exists', async () => {
		const { readTextFile, requested } = readerFor({ [root.fsPath + '/' + AGENT_RULES_FILE_NAME]: 'nested must not be read' });
		const sections = await collectWorkspaceInstructionSections({
			globalInstructions: undefined,
			workspaceFolderUris: [],
			readTextFile,
		});
		assert.deepStrictEqual(sections, []);
		assert.deepStrictEqual(requested, [], 'no project folders means no rule files are read');
	});

	test('keeps the global setting when both files are absent', async () => {
		const { readTextFile } = readerFor({});
		const sections = await collectWorkspaceInstructionSections({
			globalInstructions: 'be concise',
			workspaceFolderUris: [root],
			readTextFile,
		});
		assert.deepStrictEqual(sections, [{ label: 'Global AI Instructions', content: 'be concise' }]);
		assert.strictEqual(renderWorkspaceInstructions(sections), `${WORKSPACE_INSTRUCTIONS_HEADER}\n\n[Global AI Instructions]\nbe concise`);
	});

	test('injects a single existing file with its path as the label', async () => {
		const asterulesPath = URI.joinPath(root, WORKSPACE_RULES_FILE_NAME).fsPath;
		const { readTextFile } = readerFor({ [asterulesPath]: 'use tabs' });
		const sections = await collectWorkspaceInstructionSections({
			globalInstructions: undefined,
			workspaceFolderUris: [root],
			readTextFile,
		});
		assert.deepStrictEqual(sections, [{ label: asterulesPath, content: 'use tabs' }]);
	});

	test('orders .asterrules before AGENTS.md per folder, folders in order', async () => {
		const readTextFile = async (uri: URI) => {
			const map: Record<string, string> = {
				[URI.joinPath(root, WORKSPACE_RULES_FILE_NAME).fsPath]: 'root rules',
				[URI.joinPath(root, AGENT_RULES_FILE_NAME).fsPath]: 'root agents',
				[URI.joinPath(other, WORKSPACE_RULES_FILE_NAME).fsPath]: 'other rules',
				[URI.joinPath(other, AGENT_RULES_FILE_NAME).fsPath]: 'other agents',
			};
			return map[uri.fsPath] ?? null;
		};
		const sections = await collectWorkspaceInstructionSections({
			globalInstructions: 'global',
			workspaceFolderUris: [root, other],
			readTextFile,
		});
		assert.deepStrictEqual(sections.map(s => s.content), ['global', 'root rules', 'root agents', 'other rules', 'other agents']);
	});

	test('skips whitespace-only and BOM-only files', async () => {
		const { readTextFile } = readerFor({
			[URI.joinPath(root, WORKSPACE_RULES_FILE_NAME).fsPath]: '   \n\n ',
			[URI.joinPath(root, AGENT_RULES_FILE_NAME).fsPath]: '\uFEFF   ',
		});
		const sections = await collectWorkspaceInstructionSections({
			globalInstructions: undefined,
			workspaceFolderUris: [root],
			readTextFile,
		});
		assert.deepStrictEqual(sections, []);
		assert.strictEqual(renderWorkspaceInstructions(sections), '');
	});

	test('strips the BOM from real content', async () => {
		const { readTextFile } = readerFor({ [URI.joinPath(root, AGENT_RULES_FILE_NAME).fsPath]: '\uFEFF# Rules\n\nuse tabs' });
		const sections = await collectWorkspaceInstructionSections({
			globalInstructions: undefined,
			workspaceFolderUris: [root],
			readTextFile,
		});
		assert.strictEqual(sections[0]?.content, '# Rules\n\nuse tabs');
	});

	test('reads each rule file once when the same folder is passed twice', async () => {
		const asterulesPath = URI.joinPath(root, WORKSPACE_RULES_FILE_NAME).fsPath;
		const { readTextFile, requested } = readerFor({ [asterulesPath]: 'rules' });
		await collectWorkspaceInstructionSections({
			globalInstructions: undefined,
			workspaceFolderUris: [root, root],
			readTextFile,
		});
		assert.deepStrictEqual(requested, [asterulesPath, URI.joinPath(root, AGENT_RULES_FILE_NAME).fsPath]);
	});

	test('one failing file does not drop the other file', async () => {
		const asterulesPath = URI.joinPath(root, WORKSPACE_RULES_FILE_NAME).fsPath;
		const agentsPath = URI.joinPath(root, AGENT_RULES_FILE_NAME).fsPath;
		const { readTextFile } = readerFor({ [asterulesPath]: 'rules', [agentsPath]: 'agents' }, { failFor: [asterulesPath] });
		const sections = await collectWorkspaceInstructionSections({
			globalInstructions: undefined,
			workspaceFolderUris: [root],
			readTextFile,
		});
		assert.deepStrictEqual(sections, [{ label: agentsPath, content: 'agents' }]);
	});

	test('renders a single header plus one label block per source', async () => {
		const rendered = renderWorkspaceInstructions([
			{ label: '/repo/.asterrules', content: 'rules' },
			{ label: '/repo/AGENTS.md', content: 'agents' },
		]);
		assert.strictEqual(rendered, `${WORKSPACE_INSTRUCTIONS_HEADER}\n\n[/repo/.asterrules]\nrules\n\n[/repo/AGENTS.md]\nagents`);
		assert.strictEqual(rendered.split(WORKSPACE_INSTRUCTIONS_HEADER).length - 1, 1, 'header appears once');
	});

	test('drops empty sections instead of emitting empty labels', () => {
		const rendered = renderWorkspaceInstructions([
			{ label: '/repo/.asterrules', content: '   ' },
			{ label: '/repo/AGENTS.md', content: 'agents' },
		]);
		assert.ok(rendered.includes('[/repo/AGENTS.md]'));
		assert.ok(!rendered.includes('[/repo/.asterrules]'));
	});

	test('falls back to a generic label when a section has no label', () => {
		const rendered = renderWorkspaceInstructions([{ label: '   ', content: 'text' }]);
		assert.ok(rendered.includes('[workspace instructions]'));
	});

	test('caps the total size and appends an explicit truncation marker', () => {
		const huge = 'x'.repeat(MAX_WORKSPACE_INSTRUCTIONS_CHARS * 2);
		const rendered = renderWorkspaceInstructions([{ label: '/repo/AGENTS.md', content: huge }]);
		assert.strictEqual(rendered.length, MAX_WORKSPACE_INSTRUCTIONS_CHARS);
		assert.ok(rendered.startsWith(WORKSPACE_INSTRUCTIONS_HEADER));
		assert.ok(rendered.endsWith(WORKSPACE_INSTRUCTIONS_TRUNCATION_MARKER));
	});

	test('does not add a truncation marker when everything fits', () => {
		const rendered = renderWorkspaceInstructions([{ label: '/repo/AGENTS.md', content: 'small' }]);
		assert.ok(!rendered.includes(WORKSPACE_INSTRUCTIONS_TRUNCATION_MARKER));
	});

	test('deleting a rule file stops injection on the next read (no caching)', async () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aster-rules-'));
		try {
			const rulesPath = path.join(dir, AGENT_RULES_FILE_NAME);
			fs.writeFileSync(rulesPath, '# Rules\nuse tabs');
			const readFromDisk = async (uri: URI) => {
				try { return fs.readFileSync(uri.fsPath, 'utf8'); } catch { return null; }
			};

			const first = await collectWorkspaceInstructionSections({
				globalInstructions: undefined,
				workspaceFolderUris: [URI.file(dir)],
				readTextFile: readFromDisk,
			});
			assert.strictEqual(first.length, 1, 'file is injected while it exists');

			fs.rmSync(rulesPath);
			const second = await collectWorkspaceInstructionSections({
				globalInstructions: undefined,
				workspaceFolderUris: [URI.file(dir)],
				readTextFile: readFromDisk,
			});
			assert.deepStrictEqual(second, [], 'deleted file is no longer injected');
			assert.strictEqual(renderWorkspaceInstructions(second), '');
		}
		finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});

	test('does not walk into subdirectories for rule files', async () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aster-rules-nested-'));
		try {
			fs.mkdirSync(path.join(dir, 'packages', 'app'), { recursive: true });
			fs.writeFileSync(path.join(dir, 'packages', 'app', AGENT_RULES_FILE_NAME), 'nested rules');
			const readFromDisk = async (uri: URI) => {
				try { return fs.readFileSync(uri.fsPath, 'utf8'); } catch { return null; }
			};

			const sections = await collectWorkspaceInstructionSections({
				globalInstructions: undefined,
				workspaceFolderUris: [URI.file(dir)],
				readTextFile: readFromDisk,
			});
			assert.deepStrictEqual(sections, [], 'only workspace-root rule files are read');
		}
		finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});

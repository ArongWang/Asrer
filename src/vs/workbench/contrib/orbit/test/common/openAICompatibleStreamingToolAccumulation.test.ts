/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Orbit Editor. All rights reserved.
 *  Licensed under the Apache License. See LICENSE.txt in the project root for license information.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import {
	applyOpenAICompatibleChatChunk,
	createOpenAICompatibleChatStreamState,
	OpenAICompatibleToolCallDelta,
} from '../../common/openAICompatibleStream.js';

/**
 * Exercises the real streaming tool-call accumulator used by
 * `_sendOpenAICompatibleChat` (`applyOpenAICompatibleChatChunk`).
 *
 * Regression for: "Invalid LLM output: path was null" — caused by fragmentation
 * of a single tool call into many entries when `type` on every chunk (GLM/zhipu)
 * was treated as a new-tool signal. Also regression for gateways that repeat the
 * tool name / id on every delta chunk.
 */

interface AccumulatedTool {
	name: string;
	id: string;
	paramsStr: string;
}

const accumulateStreamingToolCalls = (chunks: OpenAICompatibleToolCallDelta[]): AccumulatedTool[] => {
	const state = createOpenAICompatibleChatStreamState();
	for (const tool of chunks) {
		applyOpenAICompatibleChatChunk(state, { choices: [{ delta: { tool_calls: [tool] } }] });
	}
	return state.toolCalls.map(t => ({ name: t.name, id: t.id, paramsStr: t.arguments }));
};

suite('OpenAICompatibleStreamingToolAccumulation', () => {
	ensureNoDisposablesAreLeakedInTestSuite();


	suite('GLM/zhipu pattern (type on every chunk)', () => {

		test('accumulates a single tool call without fragmenting', () => {
			// GLM 5.2 sends type:'function' and the same id on EVERY delta chunk.
			// The old logic split on isExplicitStart, creating one tool entry per
			// chunk and losing the arguments. This is the "path was null" regression.
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: '' } },
				{ index: 0, id: 'call_1', type: 'function', function: { name: '', arguments: '{"' } },
				{ index: 0, id: 'call_1', type: 'function', function: { name: '', arguments: 'path' } },
				{ index: 0, id: 'call_1', type: 'function', function: { name: '', arguments: '":"/etc/hosts"}' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools.length, 1);
			assert.strictEqual(tools[0].name, 'Read');
			assert.strictEqual(tools[0].id, 'call_1');
			assert.strictEqual(tools[0].paramsStr, '{"path":"/etc/hosts"}');
		});

		test('does not duplicate the id when it is repeated on every chunk', () => {
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: '' } },
				{ index: 0, id: 'call_1', type: 'function', function: { name: '', arguments: '{"path":"/a"' } },
				{ index: 0, id: 'call_1', type: 'function', function: { name: '', arguments: '}' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools[0].id, 'call_1');
			assert.strictEqual(tools[0].paramsStr, '{"path":"/a"}');
		});

		test('does not duplicate a name repeated on every chunk', () => {
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: '{"path"' } },
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: ':"/a"}' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools.length, 1);
			assert.strictEqual(tools[0].name, 'Read');
			assert.strictEqual(tools[0].paramsStr, '{"path":"/a"}');
		});

		test('accumulates arguments sent as a single complete JSON object on one chunk', () => {
			// Some providers send the full arguments in one chunk.
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: '{"path":"/etc/hosts"}' } },
				{ index: 0, id: 'call_1', type: 'function', function: { name: '', arguments: '' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools.length, 1);
			assert.strictEqual(tools[0].paramsStr, '{"path":"/etc/hosts"}');
		});

		test('handles multiple parallel tool calls with type on every chunk', () => {
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: '{"path":"/a"}' } },
				{ index: 1, id: 'call_2', type: 'function', function: { name: 'Grep', arguments: '{"pattern":"x"}' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools.length, 2);
			assert.strictEqual(tools[0].name, 'Read');
			assert.strictEqual(tools[0].paramsStr, '{"path":"/a"}');
			assert.strictEqual(tools[1].name, 'Grep');
			assert.strictEqual(tools[1].paramsStr, '{"pattern":"x"}');
		});

		test('handles interleaved parallel tool call deltas', () => {
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: '{"' } },
				{ index: 1, id: 'call_2', type: 'function', function: { name: 'Grep', arguments: '{"' } },
				{ index: 0, id: 'call_1', type: 'function', function: { name: '', arguments: 'path":"/a"}' } },
				{ index: 1, id: 'call_2', type: 'function', function: { name: '', arguments: 'pattern":"x"}' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools.length, 2);
			assert.strictEqual(tools[0].name, 'Read');
			assert.strictEqual(tools[0].paramsStr, '{"path":"/a"}');
			assert.strictEqual(tools[1].name, 'Grep');
			assert.strictEqual(tools[1].paramsStr, '{"pattern":"x"}');
		});
	});

	suite('OpenAI standard pattern (type only on first chunk)', () => {

		test('accumulates a single tool call', () => {
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: '' } },
				{ index: 0, id: '', type: undefined, function: { name: '', arguments: '{"path":"/etc/hosts"}' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools.length, 1);
			assert.strictEqual(tools[0].name, 'Read');
			assert.strictEqual(tools[0].paramsStr, '{"path":"/etc/hosts"}');
		});
	});

	suite('name split across chunks', () => {

		test('accumulates "Rea" + "d" into "Read" without splitting', () => {
			// A tool name can arrive split across chunks. The conflicting-name
			// check uses startsWith so a prefix-compatible name update is treated
			// as a continuation, not a new tool.
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Rea', arguments: '' } },
				{ index: 0, id: '', type: undefined, function: { name: 'd', arguments: '{"path":"/a"}' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools.length, 1);
			assert.strictEqual(tools[0].name, 'Read');
			assert.strictEqual(tools[0].paramsStr, '{"path":"/a"}');
		});
	});

	suite('sequential tool calls at the same index', () => {

		test('splits when a genuinely different tool name arrives after args', () => {
			// After a complete Read call, the model emits a Grep call at the same
			// index. hasArgs is true and the name conflicts, so we split.
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: '{"path":"/a"}' } },
				{ index: 0, id: 'call_2', type: 'function', function: { name: 'Grep', arguments: '{"pattern":"x"}' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools.length, 2);
			assert.strictEqual(tools[0].name, 'Read');
			assert.strictEqual(tools[0].paramsStr, '{"path":"/a"}');
			assert.strictEqual(tools[1].name, 'Grep');
			assert.strictEqual(tools[1].paramsStr, '{"pattern":"x"}');
		});

		test('splits when id explicitly mismatches', () => {
			const chunks: OpenAICompatibleToolCallDelta[] = [
				{ index: 0, id: 'call_1', type: 'function', function: { name: 'Read', arguments: '{"path":"/a"}' } },
				{ index: 0, id: 'call_99', type: 'function', function: { name: '', arguments: '{"path":"/b"}' } },
			];
			const tools = accumulateStreamingToolCalls(chunks);
			assert.strictEqual(tools.length, 2);
			assert.strictEqual(tools[0].id, 'call_1');
			assert.strictEqual(tools[1].id, 'call_99');
		});
	});
});

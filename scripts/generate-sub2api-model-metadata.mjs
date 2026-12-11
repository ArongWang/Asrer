#!/usr/bin/env node
/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

/**
 * Projects the capability fields maintained by Sub2API into Aster's local model
 * metadata module. Run this by hand after updating the pinned source snapshot:
 *
 *   node scripts/generate-sub2api-model-metadata.mjs \
 *     --source-root /path/to/sub2api \
 *     --commit <full-git-sha> \
 *     --out src/vs/workbench/contrib/orbit/common/modelMetadata/sub2apiModelMetadata.ts
 *
 * The source tree must contain the two paths below. The updater reads files only;
 * it never contacts GitHub and never runs as part of the build.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const PRIMARY_SOURCE = 'backend/resources/model-pricing/model_prices_and_context_window.json'
const CODEX_SOURCE_FILES = [
	'backend/internal/pkg/openai/codex_gpt62_sol.json',
	'backend/internal/pkg/openai/codex_gpt62_astra.json',
	'backend/internal/pkg/openai/codex_gpt61_sol.json',
	'backend/internal/pkg/openai/codex_gpt61_terra.json',
]
const REASONING_BASE_LEVELS = ['low', 'medium', 'high']

const isPositiveInteger = value => typeof value === 'number' && Number.isInteger(value) && value > 0

const readFirstPositiveInteger = (entry, keys) => {
	for (const key of keys) {
		if (isPositiveInteger(entry[key])) return entry[key]
	}
	return undefined
}

const readReasoningLevels = value => {
	if (!Array.isArray(value)) return undefined
	return value.map(level => typeof level === 'string' ? level : level?.effort)
}

const projectReasoning = entry => {
	if (entry.supports_reasoning === false) {
		return { supportsReasoning: false, reasoningEfforts: [] }
	}
	if (entry.supports_reasoning !== true) return {}
	const levels = [
		...(entry.supports_none_reasoning_effort === true ? ['none'] : []),
		...(entry.supports_minimal_reasoning_effort === true ? ['minimal'] : []),
		...REASONING_BASE_LEVELS,
		...(entry.supports_xhigh_reasoning_effort === true ? ['xhigh'] : []),
		...(entry.supports_max_reasoning_effort === true ? ['max'] : []),
	]
	return { supportsReasoning: true, reasoningEfforts: levels }
}

const projectImages = entry => {
	if (typeof entry.supports_vision === 'boolean') return { supportsImages: entry.supports_vision }
	if (!Array.isArray(entry.supported_modalities)) return {}
	return { supportsImages: entry.supported_modalities.includes('image') }
}

export const projectSub2ApiModelMetadata = (primary, codexDescriptors) => {
	const metadata = {}
	for (const modelId of Object.keys(primary).sort()) {
		const entry = primary[modelId]
		const record = {
			...projectImages(entry),
			...projectReasoning(entry),
		}
		const contextWindow = readFirstPositiveInteger(entry, ['context_window'])
		const maxInputTokens = readFirstPositiveInteger(entry, ['max_input_tokens'])
		const maxOutputTokens = readFirstPositiveInteger(entry, ['max_output_tokens', 'max_tokens'])
		if (contextWindow !== undefined) record.contextWindow = contextWindow
		if (maxInputTokens !== undefined) record.maxInputTokens = maxInputTokens
		if (maxOutputTokens !== undefined) record.maxOutputTokens = maxOutputTokens
		metadata[modelId] = record
	}

	for (const descriptor of codexDescriptors) {
		const modelId = descriptor.slug
		const levels = readReasoningLevels(descriptor.supported_reasoning_levels)
		if (!modelId || levels === undefined) continue
		metadata[modelId] = {
			...metadata[modelId],
			supportsReasoning: true,
			reasoningEfforts: levels,
		}
	}

	for (const modelId of Object.keys(metadata)) {
		if (Object.keys(metadata[modelId]).length === 0) delete metadata[modelId]
	}

	return metadata
}

const renderRecord = (modelId, record) => {
	const fields = [
		record.contextWindow !== undefined ? `contextWindow: ${record.contextWindow}` : undefined,
		record.maxInputTokens !== undefined ? `maxInputTokens: ${record.maxInputTokens}` : undefined,
		record.maxOutputTokens !== undefined ? `maxOutputTokens: ${record.maxOutputTokens}` : undefined,
		record.supportsImages !== undefined ? `supportsImages: ${record.supportsImages}` : undefined,
		record.supportsReasoning !== undefined ? `supportsReasoning: ${record.supportsReasoning}` : undefined,
		record.reasoningEfforts !== undefined ? `reasoningEfforts: [${record.reasoningEfforts.map(level => `'${level}'`).join(', ')}]` : undefined,
	].filter(Boolean)
	return `\t'${modelId}': { ${fields.join(', ')} },`
}

export const renderSub2ApiModelMetadataModule = ({ commit, metadata }) => {
	const header = [
		"/*--------------------------------------------------------------------------------------",
		" *  Copyright 2025 Aster Editor. All rights reserved.",
		" *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.",
		" *--------------------------------------------------------------------------------------*/",
		"",
		"// Generated by scripts/generate-sub2api-model-metadata.mjs. Do not edit by hand.",
		"//",
		"// Source: https://github.com/Wei-Shaw/sub2api",
		`// Commit: ${commit}`,
		`// Models: ${Object.keys(metadata).length}`,
		`// Files: ${[PRIMARY_SOURCE, ...CODEX_SOURCE_FILES].join(', ')}`,
		'',
		'export type Sub2ApiModelMetadata = {',
		'\tcontextWindow?: number',
		'\tmaxInputTokens?: number',
		'\tmaxOutputTokens?: number',
		'\tsupportsImages?: boolean',
		'\tsupportsReasoning?: boolean',
		'\treasoningEfforts?: string[]',
		'}',
		'',
		'export const SUB2API_MODEL_METADATA_SOURCE = {',
		"\trepository: 'https://github.com/Wei-Shaw/sub2api',",
		`\tcommit: '${commit}',`,
		'\tfiles: [',
		...[PRIMARY_SOURCE, ...CODEX_SOURCE_FILES].map(file => `\t\t'${file}',`),
		'\t],',
		'\tgenerator: \'scripts/generate-sub2api-model-metadata.mjs\',',
		'} as const',
		'',
		'export const sub2apiModelMetadata: Readonly<Record<string, Sub2ApiModelMetadata>> = {',
	]
	const body = Object.keys(metadata).sort().map(modelId => renderRecord(modelId, metadata[modelId]))
	return [...header, ...body, '}', ''].join('\n')
}

const parseArgs = argv => {
	const args = {}
	for (let i = 0; i < argv.length; i += 2) {
		const key = argv[i]
		const value = argv[i + 1]
		args[key.replace(/^--/, '')] = value
	}
	return args
}

const main = () => {
	const { 'source-root': sourceRoot, commit, out } = parseArgs(process.argv.slice(2))
	if (!sourceRoot || !commit || !out) {
		throw new Error('Usage: generate-sub2api-model-metadata.mjs --source-root <dir> --commit <sha> --out <file>')
	}
	const primary = JSON.parse(readFileSync(join(sourceRoot, PRIMARY_SOURCE), 'utf8'))
	const codexDescriptors = CODEX_SOURCE_FILES.map(file => JSON.parse(readFileSync(join(sourceRoot, file), 'utf8')))
	const metadata = projectSub2ApiModelMetadata(primary, codexDescriptors)
	writeFileSync(out, renderSub2ApiModelMetadataModule({ commit, metadata }))
	console.log(`Wrote ${Object.keys(metadata).length} model records to ${out}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main()
}
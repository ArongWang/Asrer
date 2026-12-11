/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { remoteHttpEndpointPolicyError } from './networkSecurity.js';
import { sub2apiModelMetadata, type Sub2ApiModelMetadata } from './modelMetadata/sub2apiModelMetadata.js';
import type { ProviderName } from './orbitSettingsTypes.js';

/**
 * A model discovered from a provider's model-list endpoint.
 *
 * Every capability field is optional because most `/models` responses only return an `id`.
 * `undefined` means "the endpoint did not tell us", never "unsupported".
 */
export type FetchedProviderModel = {
	id: string;
	ownedBy?: string;
	contextWindow?: number;
	maxInputTokens?: number;
	maxOutputTokens?: number;
	supportsImages?: boolean;
	supportsReasoning?: boolean;
	supportsTools?: boolean;
	/** Reasoning effort values the model accepts, in ascending order. */
	reasoningEfforts?: string[];
	defaultReasoningEffort?: string;
	/** Reasoning budget (token count) bounds, for budget-style reasoning. */
	reasoningBudget?: { min?: number; max?: number; default?: number };
}

export type FetchProviderModelsResult = {
	models: FetchedProviderModel[];
	/** Endpoint that produced the list, for display in the settings UI. */
	url?: string;
}

export const ANTHROPIC_BASE_URL = 'https://api.anthropic.com'

/** The Anthropic SDK appends /v1/messages and /v1/models to this gateway prefix. */
export function anthropicBaseUrl(raw: string): string | undefined {
	if (remoteHttpEndpointPolicyError(raw, 'Anthropic base URL')) return undefined
	const url = new URL(raw)
	if (url.search || url.hash) return undefined
	const prefix = url.pathname.replace(/\/+$/, '').replace(/\/v1(?:\/(?:messages|models))?$/, '')
	return url.origin + prefix
}

const DEEPSEEK_BASE_URL = 'https://api.deepseek.com/v1'
const CCSWITCH_BASE_URL = 'https://ccswitch.top'

/** CCSwitch serves chat on `/responses` and publishes its catalog on `/models` (no version segment). */
const CCSWITCH_MODEL_LIST_URL = 'https://ccswitch.top/models'

/** Fixed base URLs for providers the user cannot point elsewhere. */
export function fixedBaseUrlOfProvider(providerName: ProviderName): string | undefined {
	if (providerName === 'deepseek') return DEEPSEEK_BASE_URL
	if (providerName === 'ccswitch') return CCSWITCH_BASE_URL
	return undefined
}

/**
 * Exact model-list URL for providers whose catalog path is known, bypassing the
 * `/v1/models` → `/models` probe. `undefined` means "derive it from the base URL".
 */
export function fixedModelListUrlOfProvider(providerName: ProviderName): string | undefined {
	if (providerName === 'ccswitch') return CCSWITCH_MODEL_LIST_URL
	return undefined
}

export function normalizeBaseUrl(raw: string): string {
	return raw.trim().replace(/\/+$/, '')
}

/** True when the URL already ends in an OpenAI-style version segment such as `/v1` or `/v4`. */
export function endsWithVersionSegment(url: string): boolean {
	const last = url.split('/').pop() ?? ''
	return /^v\d+$/.test(last.trim())
}

/**
 * Candidate model-list endpoints, in the order they should be tried.
 *
 * A 404/405 falls through to the next candidate; any other failure is reported as-is.
 */
export function modelListUrlCandidates(baseUrl: string): string[] {
	const base = normalizeBaseUrl(baseUrl)
	if (!base) return []

	const candidates: string[] = []
	if (endsWithVersionSegment(base)) {
		candidates.push(`${base}/models`)
	} else {
		candidates.push(`${base}/v1/models`)
	}
	candidates.push(`${base}/models`)

	return [...new Set(candidates)]
}

const DEFAULT_FETCH_TIMEOUT_MS = 20_000

/**
 * Fetch the raw model list from `baseUrl`, trying the candidate endpoints.
 * Returns the parsed payload and the URL that answered.
 */
export async function fetchModelListPayload(
	baseUrl: string,
	apiKey: string,
	opts: {
		headers?: Record<string, string>;
		/** Pin the catalog URL instead of probing candidates derived from `baseUrl`. */
		modelsUrl?: string;
		fetchImpl: (input: string, init: RequestInit) => Promise<Response>;
		timeoutMs?: number;
	},
): Promise<{ payload: unknown; url: string }> {
	const pinnedUrl = opts.modelsUrl?.trim()
	const candidates = pinnedUrl ? [pinnedUrl] : modelListUrlCandidates(baseUrl)
	if (candidates.length === 0) throw new Error('A base URL is required to fetch models.')

	const timeoutMs = opts.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS
	let lastError: string | undefined

	for (const url of candidates) {
		const controller = new AbortController()
		const timer = setTimeout(() => controller.abort(), timeoutMs)
		try {
			const response = await opts.fetchImpl(url, {
				method: 'GET',
				headers: {
					...opts.headers,
					Authorization: `Bearer ${apiKey}`,
					Accept: 'application/json',
				},
				signal: controller.signal,
			})

			if (response.status === 404 || response.status === 405) {
				lastError = `HTTP ${response.status} from ${url}`
				continue
			}
			if (response.status === 401 || response.status === 403) {
				throw new Error(`Invalid API key (HTTP ${response.status}).`)
			}
			if (!response.ok) {
				const text = (await response.text().catch(() => '')).slice(0, 300)
				throw new Error(`Model list request failed (HTTP ${response.status}). ${text}`.trim())
			}

			return { payload: await response.json(), url }
		} catch (error) {
			if (error instanceof Error && error.name === 'AbortError') {
				throw new Error(`Model list request timed out after ${Math.round(timeoutMs / 1000)}s.`)
			}
			throw error
		} finally {
			clearTimeout(timer)
		}
	}

	throw new Error(`Could not find a model list endpoint. ${lastError ?? ''}`.trim())
}

const toPositiveInt = (value: unknown): number | undefined => {
	const n = typeof value === 'string' ? Number(value) : value
	return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : undefined
}

const firstPositiveInt = (entry: Record<string, unknown>, keys: string[]): number | undefined => {
	for (const key of keys) {
		const value = toPositiveInt(entry[key])
		if (value) return value
	}
	return undefined
}

const readStrings = (value: unknown): string[] | undefined => {
	if (!Array.isArray(value)) return undefined
	const strings = value
		.map(item => {
			if (typeof item === 'string') return item.trim()
			if (item && typeof item === 'object') {
				const record = item as Record<string, unknown>
				const candidate = record.effort ?? record.level ?? record.name ?? record.id
				return typeof candidate === 'string' ? candidate.trim() : ''
			}
			return ''
		})
		.filter(item => item.length > 0)
	return [...new Set(strings)]
}

const readModalities = (entry: Record<string, unknown>): string[] | undefined => {
	const candidates = [
		entry.input_modalities,
		entry.inputModalities,
		(entry.modalities as { input?: unknown } | undefined)?.input,
		entry.input,
	]
	for (const candidate of candidates) {
		const strings = readStrings(candidate)
		if (strings) return strings
	}
	return undefined
}

const readBoolean = (value: unknown): boolean | undefined => typeof value === 'boolean' ? value : undefined

function parseModelEntry(raw: unknown): FetchedProviderModel | null {
	if (!raw || typeof raw !== 'object') return null
	const entry = raw as Record<string, unknown>

	const id = [entry.id, entry.slug, entry.model, entry.name]
		.map(value => typeof value === 'string' ? value.trim() : '')
		.find(value => value.length > 0)
	if (!id) return null

	const modalities = readModalities(entry)
	const declaredImages = readBoolean(entry.supportsImages ?? entry.supports_images ?? entry.supports_image ?? entry.vision)
	const supportsImages = declaredImages ?? (modalities ? modalities.some(m => m.toLowerCase() === 'image') : undefined)
	const declaredTools = readBoolean(entry.supportsTools ?? entry.supports_tools ?? entry.tool_call ?? entry.function_calling)

	const reasoningEfforts = readStrings(entry.supported_reasoning_efforts ?? entry.supportedReasoningEfforts ?? entry.supported_reasoning_levels)
	const declaredReasoning = readBoolean(entry.supports_reasoning ?? entry.supportsReasoning)
	const defaultReasoningEffortRaw = entry.default_reasoning_level ?? entry.defaultReasoningEffort ?? entry.default_reasoning_effort
	const defaultReasoningEffort = typeof defaultReasoningEffortRaw === 'string' && defaultReasoningEffortRaw.trim()
		? defaultReasoningEffortRaw.trim()
		: undefined

	const budgetMin = firstPositiveInt(entry, ['reasoning_budget_min', 'min_reasoning_tokens'])
	const budgetMax = firstPositiveInt(entry, ['reasoning_budget_max', 'max_reasoning_tokens'])
	const budgetDefault = firstPositiveInt(entry, ['reasoning_budget_default', 'default_reasoning_tokens'])
	const reasoningBudget = (budgetMin || budgetMax || budgetDefault)
		? { min: budgetMin, max: budgetMax, default: budgetDefault }
		: undefined

	const ownedBy = typeof entry.owned_by === 'string' ? entry.owned_by : undefined

	return {
		id,
		ownedBy,
		contextWindow: firstPositiveInt(entry, ['context_window', 'contextWindow', 'context_length', 'contextLength', 'max_context_window', 'maxContextWindow']),
		maxInputTokens: firstPositiveInt(entry, ['max_input_tokens', 'maxInputTokens', 'input_token_limit']),
		maxOutputTokens: firstPositiveInt(entry, ['max_output_tokens', 'maxOutputTokens', 'max_completion_tokens', 'max_tokens']),
		supportsImages,
		supportsReasoning: declaredReasoning,
		supportsTools: declaredTools,
		reasoningEfforts,
		defaultReasoningEffort,
		reasoningBudget,
	}
}

/** OpenAI-style `{ data: [...] }` and catalog-style `{ models: [...] }` payloads. */
export function parseModelListPayload(payload: unknown): FetchedProviderModel[] {
	const container = payload as Record<string, unknown> | null | undefined
	const entries = Array.isArray(container?.data)
		? container!.data as unknown[]
		: Array.isArray(container?.models)
			? container!.models as unknown[]
			: Array.isArray(payload)
				? payload as unknown[]
				: []

	const byId = new Map<string, FetchedProviderModel>()
	for (const entry of entries) {
		const model = parseModelEntry(entry)
		if (!model) continue
		// Duplicate ids are common in gateway payloads; keep the richest entry.
		const existing = byId.get(model.id)
		byId.set(model.id, existing ? { ...existing, ...stripUndefined(model) } : model)
	}

	return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id))
}

function stripUndefined<T extends object>(value: T): Partial<T> {
	return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>
}

/**
 * Fills capability fields the provider omitted with Sub2API's local metadata.
 * An exact model id wins. When it is absent, the closest record whose id shares a
 * complete token prefix (for example claude-fable-5 -> claude-fable-5-2) is used.
 * API values win whenever the field is present, including `false`, `0` and empty
 * reasoning-level arrays.
 */
export function applySub2ApiModelMetadata(
	models: FetchedProviderModel[],
	metadata: Readonly<Record<string, Sub2ApiModelMetadata>> = sub2apiModelMetadata,
): FetchedProviderModel[] {
	return models.map(model => {
		const known = findSub2ApiModelMetadata(model.id, metadata)
		if (!known) return model

		const supportsReasoning = model.supportsReasoning ?? known.supportsReasoning
		const reasoningEfforts = supportsReasoning === false
			? []
			: model.reasoningEfforts ?? known.reasoningEfforts

		return {
			...model,
			contextWindow: model.contextWindow ?? known.contextWindow,
			maxInputTokens: model.maxInputTokens ?? known.maxInputTokens,
			maxOutputTokens: model.maxOutputTokens ?? known.maxOutputTokens,
			supportsImages: model.supportsImages ?? known.supportsImages,
			supportsReasoning,
			reasoningEfforts,
		}
	})
}

const modelIdTokens = (modelId: string) => modelId.toLowerCase().split(/[-._:/]+/).filter(token => token.length > 0)

const isTokenPrefix = (prefix: string[], value: string[]) =>
	prefix.length <= value.length && prefix.every((token, i) => token === value[i])

/**
 * Exact ids win. Otherwise pick the record with the longest shared token prefix;
 * ties prefer the closest token count, then the record carrying more capabilities,
 * then the shorter id, then lexical order. Matching is deterministic.
 */
export function findSub2ApiModelMetadata(
	modelId: string,
	metadata: Readonly<Record<string, Sub2ApiModelMetadata>> = sub2apiModelMetadata,
): Sub2ApiModelMetadata | undefined {
	const exact = metadata[modelId]
	if (exact) return exact

	const targetTokens = modelIdTokens(modelId)
	if (targetTokens.length === 0) return undefined

	let best: { id: string; record: Sub2ApiModelMetadata; shared: number; extra: number; fields: number } | undefined
	for (const [candidateId, record] of Object.entries(metadata)) {
		const candidateTokens = modelIdTokens(candidateId)
		if (!isTokenPrefix(targetTokens, candidateTokens) && !isTokenPrefix(candidateTokens, targetTokens)) continue

		const shared = Math.min(targetTokens.length, candidateTokens.length)
		const extra = Math.abs(targetTokens.length - candidateTokens.length)
		const fields = Object.keys(record).length
		const candidate = { id: candidateId, record, shared, extra, fields }
		if (!best) { best = candidate; continue }
		const better = candidate.shared !== best.shared ? candidate.shared > best.shared
			: candidate.extra !== best.extra ? candidate.extra < best.extra
				: candidate.fields !== best.fields ? candidate.fields > best.fields
					: candidate.id.length !== best.id.length ? candidate.id.length < best.id.length
						: candidate.id.localeCompare(best.id) < 0
		if (better) best = candidate
	}
	return best?.record
}

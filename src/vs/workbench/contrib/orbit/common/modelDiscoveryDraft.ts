/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { getModelCapabilities, type ModelOverrides } from './modelCapabilities.js'
import type { FetchedProviderModel } from './modelDiscovery.js'
import type { OverridesOfModel, ProviderName } from './orbitSettingsTypes.js'

export type ImagesCapability = 'unknown' | 'yes' | 'no'

export type ModelDraftValues = {
	contextWindow: string
	maxInputTokens: string
	maxOutputTokens: string
	images: ImagesCapability
	supportsReasoning: boolean
	reasoningEfforts: string
	defaultReasoningEffort: string
	canTurnOffReasoning: boolean
	canIOReasoning: boolean
}

export type ModelDraft = ModelDraftValues & {
	modelName: string
	selected: boolean
	expanded: boolean
	/** Values as first shown, so untouched fields are not persisted as overrides. */
	initial: ModelDraftValues
	/** Capabilities the endpoint itself declared — authoritative even if untouched. */
	declared: { contextWindow: boolean; maxInputTokens: boolean; maxOutputTokens: boolean; images: boolean; reasoning: boolean }
	/** Effort levels reported for a provider whose requests use a thinking budget. */
	declaredReasoningLevels: string
}

const effortsToText = (values: string[] | undefined, fallback: string | undefined) => {
	if (values && values.length > 0) return values.join(', ')
	return fallback ?? ''
}

export const draftFromFetchedModel = (
	model: FetchedProviderModel,
	existingOverrides: Partial<ModelOverrides> | undefined,
	providerName: ProviderName,
): ModelDraft => {
	// `getModelCapabilities` takes the per-provider override bag, not one model's overrides.
	const overridesOfModel = existingOverrides
		? { [providerName]: { [model.id]: existingOverrides } } as OverridesOfModel
		: undefined
	const capability = getModelCapabilities(providerName, model.id, overridesOfModel)
	const reasoning = capability.reasoningCapabilities || false
	const slider = reasoning ? reasoning.reasoningSlider : undefined

	// Endpoint metadata beats Aster's static guess; an explicit user override beats both.
	const contextWindow = model.contextWindow ?? capability.contextWindow
	const maxInputTokens = model.maxInputTokens ?? capability.maxInputTokens
	const maxOutputTokens = model.maxOutputTokens ?? capability.maxOutputTokens
	const images: ImagesCapability = model.supportsImages === undefined
		? capability.supportsImages === undefined ? 'unknown' : capability.supportsImages ? 'yes' : 'no'
		: model.supportsImages ? 'yes' : 'no'
	const usesThinkingBudget = providerName === 'anthropic' || slider?.type === 'budget_slider'
	const supportsReasoning = model.supportsReasoning
		?? (model.reasoningEfforts !== undefined || !!model.reasoningBudget || !!reasoning)

	const values: ModelDraftValues = {
		contextWindow: contextWindow ? String(contextWindow) : '',
		maxInputTokens: maxInputTokens ? String(maxInputTokens) : '',
		maxOutputTokens: maxOutputTokens ? String(maxOutputTokens) : '',
		images,
		supportsReasoning,
		reasoningEfforts: usesThinkingBudget ? ''
			: model.reasoningEfforts?.length
				? effortsToText(model.reasoningEfforts, model.defaultReasoningEffort)
				: slider?.type === 'effort_slider' ? effortsToText(slider.values, slider.default) : '',
		defaultReasoningEffort: usesThinkingBudget ? ''
			: model.defaultReasoningEffort ?? (slider?.type === 'effort_slider' ? slider.default : ''),
		canTurnOffReasoning: reasoning ? reasoning.canTurnOffReasoning : true,
		canIOReasoning: reasoning ? reasoning.canIOReasoning : true,
	}

	return {
		modelName: model.id,
		selected: true,
		expanded: false,
		...values,
		initial: { ...values },
		declared: {
			contextWindow: model.contextWindow !== undefined,
			maxInputTokens: model.maxInputTokens !== undefined,
			maxOutputTokens: model.maxOutputTokens !== undefined,
			images: model.supportsImages !== undefined,
			reasoning: !usesThinkingBudget && (
				model.supportsReasoning !== undefined || model.reasoningEfforts !== undefined || model.reasoningBudget !== undefined
			),
		},
		declaredReasoningLevels: usesThinkingBudget && model.reasoningEfforts?.length
			? model.reasoningEfforts.join(', ')
			: '',
	}
}

/**
 * Persist only what the endpoint declared or the user changed. A field left untouched keeps
 * Aster's static/fallback heuristic instead of being frozen into a per-model override.
 */
export const overridesFromDraft = (draft: ModelDraft): Partial<ModelOverrides> | undefined => {
	const overrides: Partial<ModelOverrides> = {}

	const contextWindow = Number(draft.contextWindow.trim())
	const contextWindowChanged = draft.declared.contextWindow || draft.contextWindow !== draft.initial.contextWindow
	if (contextWindowChanged && Number.isFinite(contextWindow) && contextWindow > 0) {
		overrides.contextWindow = Math.round(contextWindow)
	}

	const maxInputTokens = Number(draft.maxInputTokens.trim())
	const maxInputTokensChanged = draft.declared.maxInputTokens || draft.maxInputTokens !== draft.initial.maxInputTokens
	if (maxInputTokensChanged && Number.isFinite(maxInputTokens) && maxInputTokens > 0) {
		overrides.maxInputTokens = Math.round(maxInputTokens)
	}

	const maxOutputTokens = Number(draft.maxOutputTokens.trim())
	const maxOutputTokensChanged = draft.declared.maxOutputTokens || draft.maxOutputTokens !== draft.initial.maxOutputTokens
	if (maxOutputTokensChanged && Number.isFinite(maxOutputTokens) && maxOutputTokens > 0) {
		overrides.maxOutputTokens = Math.round(maxOutputTokens)
	}

	const imagesChanged = draft.declared.images || draft.images !== draft.initial.images
	if (imagesChanged && draft.images !== 'unknown') {
		overrides.supportsImages = draft.images === 'yes'
	}

	const reasoningChanged = draft.declared.reasoning
		|| draft.supportsReasoning !== draft.initial.supportsReasoning
		|| draft.reasoningEfforts !== draft.initial.reasoningEfforts
		|| draft.defaultReasoningEffort !== draft.initial.defaultReasoningEffort
		|| draft.canTurnOffReasoning !== draft.initial.canTurnOffReasoning
		|| draft.canIOReasoning !== draft.initial.canIOReasoning

	if (reasoningChanged) {
		if (draft.supportsReasoning) {
			const values = draft.reasoningEfforts.split(',').map(v => v.trim()).filter(v => v.length > 0)
			const defaultEffort = draft.defaultReasoningEffort.trim() || values[0]
			overrides.reasoningCapabilities = {
				supportsReasoning: true,
				canTurnOffReasoning: draft.canTurnOffReasoning,
				canIOReasoning: draft.canIOReasoning,
				...(values.length > 0 && defaultEffort
					? { reasoningSlider: { type: 'effort_slider' as const, values, default: defaultEffort } }
					: {}),
			}
		} else {
			overrides.reasoningCapabilities = false
		}
	}

	return Object.keys(overrides).length > 0 ? overrides : undefined
}
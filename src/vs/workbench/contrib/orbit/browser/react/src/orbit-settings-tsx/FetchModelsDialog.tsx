/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Download, Loader2, X } from 'lucide-react'
import { VoidButtonBgDarken, VoidSwitch } from '../util/inputs.js'
import { useAccessor, useSettingsState } from '../util/services.js'
import { t } from '../../../../common/orbitI18n.js'
import { displayInfoOfProviderName, type ProviderName } from '../../../../common/orbitSettingsTypes.js'
import type { ModelOverrides } from '../../../../common/modelCapabilities.js'
import type { OverridesOfModel } from '../../../../common/orbitSettingsTypes.js'
import { getModelCapabilities } from '../../../../common/modelCapabilities.js'
import type { FetchedProviderModel } from '../../../../common/modelDiscovery.js'
import type { ImportedProviderModel } from '../../../../common/orbitSettingsService.js'

type ImagesCapability = 'unknown' | 'yes' | 'no'

type ModelDraftValues = {
	contextWindow: string
	images: ImagesCapability
	supportsReasoning: boolean
	reasoningEfforts: string
	defaultReasoningEffort: string
	canTurnOffReasoning: boolean
	canIOReasoning: boolean
}

type ModelDraft = ModelDraftValues & {
	modelName: string
	selected: boolean
	expanded: boolean
	/** Values as first shown, so untouched fields are not persisted as overrides. */
	initial: ModelDraftValues
	/** Capabilities the endpoint itself declared — authoritative even if untouched. */
	declared: { contextWindow: boolean; images: boolean; reasoning: boolean }
}

const effortsToText = (values: string[] | undefined, fallback: string | undefined) => {
	if (values && values.length > 0) return values.join(', ')
	return fallback ?? ''
}

const draftFromFetchedModel = (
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
	const images: ImagesCapability = model.supportsImages === undefined
		? capability.supportsImages === undefined ? 'unknown' : capability.supportsImages ? 'yes' : 'no'
		: model.supportsImages ? 'yes' : 'no'
	const supportsReasoning = model.reasoningEfforts !== undefined || !!model.reasoningBudget || !!reasoning

	const values: ModelDraftValues = {
		contextWindow: contextWindow ? String(contextWindow) : '',
		images,
		supportsReasoning,
		reasoningEfforts: model.reasoningEfforts?.length
			? effortsToText(model.reasoningEfforts, model.defaultReasoningEffort)
			: slider?.type === 'effort_slider' ? effortsToText(slider.values, slider.default) : '',
		defaultReasoningEffort: model.defaultReasoningEffort
			?? (slider?.type === 'effort_slider' ? slider.default : ''),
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
			images: model.supportsImages !== undefined,
			reasoning: model.reasoningEfforts !== undefined || model.reasoningBudget !== undefined,
		},
	}
}

/**
 * Persist only what the endpoint declared or the user changed. A field left untouched keeps
 * Aster's static/fallback heuristic instead of being frozen into a per-model override.
 */
const overridesFromDraft = (draft: ModelDraft): Partial<ModelOverrides> | undefined => {
	const overrides: Partial<ModelOverrides> = {}

	const contextWindow = Number(draft.contextWindow.trim())
	const contextWindowChanged = draft.declared.contextWindow || draft.contextWindow !== draft.initial.contextWindow
	if (contextWindowChanged && Number.isFinite(contextWindow) && contextWindow > 0) {
		overrides.contextWindow = Math.round(contextWindow)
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

const ModelAdvancedFields = ({
	draft,
	onChange,
}: {
	draft: ModelDraft
	onChange: (patch: Partial<ModelDraftValues>) => void
}) => (
	<div className='@@fetch-models-advanced'>
		<label className='@@fetch-models-field'>
			<span>{t('settings.providers.fetchModels.contextWindow')}</span>
			<input
				type='number'
				min={1}
				value={draft.contextWindow}
				placeholder={t('settings.providers.fetchModels.unknown')}
				onChange={e => onChange({ contextWindow: e.target.value })}
				className='@@fetch-models-input'
			/>
		</label>
		<label className='@@fetch-models-field'>
			<span>{t('settings.providers.fetchModels.images')}</span>
			<select
				value={draft.images}
				onChange={e => onChange({ images: e.target.value as ImagesCapability })}
				className='@@fetch-models-input'
			>
				<option value='unknown'>{t('settings.providers.fetchModels.imagesUnknown')}</option>
				<option value='yes'>{t('settings.providers.fetchModels.imagesYes')}</option>
				<option value='no'>{t('settings.providers.fetchModels.imagesNo')}</option>
			</select>
		</label>
		<div className='@@fetch-models-field @@fetch-models-field--switch'>
			<span>{t('settings.providers.fetchModels.reasoning')}</span>
			<VoidSwitch size='sm' value={draft.supportsReasoning} onChange={v => onChange({ supportsReasoning: v })} />
		</div>
		{draft.supportsReasoning ? (
			<>
				<label className='@@fetch-models-field'>
					<span>{t('settings.providers.fetchModels.efforts')}</span>
					<input
						type='text'
						value={draft.reasoningEfforts}
						placeholder='low, medium, high'
						onChange={e => onChange({ reasoningEfforts: e.target.value })}
						className='@@fetch-models-input'
					/>
				</label>
				<label className='@@fetch-models-field'>
					<span>{t('settings.providers.fetchModels.defaultEffort')}</span>
					<input
						type='text'
						value={draft.defaultReasoningEffort}
						placeholder='medium'
						onChange={e => onChange({ defaultReasoningEffort: e.target.value })}
						className='@@fetch-models-input'
					/>
				</label>
				<div className='@@fetch-models-field @@fetch-models-field--switch'>
					<span>{t('settings.providers.fetchModels.canToggle')}</span>
					<VoidSwitch size='sm' value={draft.canTurnOffReasoning} onChange={v => onChange({ canTurnOffReasoning: v })} />
				</div>
				<div className='@@fetch-models-field @@fetch-models-field--switch'>
					<span>{t('settings.providers.fetchModels.showsReasoning')}</span>
					<VoidSwitch size='sm' value={draft.canIOReasoning} onChange={v => onChange({ canIOReasoning: v })} />
				</div>
			</>
		) : null}
	</div>
)

export const FetchModelsDialog = ({
	providerName,
	onClose,
}: {
	providerName: ProviderName
	onClose: () => void
}) => {
	const accessor = useAccessor()
	const settingsState = useSettingsState()
	const llmMessageService = accessor.get('ILLMMessageService')
	const settingsStateService = accessor.get('IVoidSettingsService')

	const [phase, setPhase] = useState<'loading' | 'list' | 'error'>('loading')
	const [error, setError] = useState('')
	const [drafts, setDrafts] = useState<ModelDraft[]>([])
	const [saving, setSaving] = useState(false)

	useEffect(() => {
		let cancelled = false
		void (async () => {
			try {
				const result = await llmMessageService.fetchProviderModels(providerName)
				if (cancelled) return
				if (result.models.length === 0) {
					setError(t('settings.providers.fetchModels.empty'))
					setPhase('error')
					return
				}
				setDrafts(result.models.map(model => draftFromFetchedModel(
					model,
					settingsState.overridesOfModel?.[providerName]?.[model.id],
					providerName,
				)))
				setPhase('list')
			} catch (e) {
				if (cancelled) return
				setError(e instanceof Error ? e.message : String(e))
				setPhase('error')
			}
		})()
		return () => { cancelled = true }
		// Fetch once per open; re-fetching on settings churn would fight the user's edits.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	const selectedCount = useMemo(() => drafts.filter(d => d.selected).length, [drafts])
	const allSelected = drafts.length > 0 && selectedCount === drafts.length

	const updateDraft = (modelName: string, patch: Partial<ModelDraftValues>) => {
		setDrafts(prev => prev.map(d => d.modelName === modelName ? { ...d, ...patch } : d))
	}

	const onConfirm = async () => {
		const entries: ImportedProviderModel[] = drafts
			.filter(d => d.selected)
			.map(d => ({ modelName: d.modelName, capabilities: overridesFromDraft(d) }))
		if (entries.length === 0) return
		setSaving(true)
		try {
			await settingsStateService.importProviderModels(providerName, entries)
			onClose()
		} finally {
			setSaving(false)
		}
	}

	return (
		<div
			className='fixed inset-0 bg-black/50 flex items-center justify-center z-[9999999]'
			onMouseDown={onClose}
		>
			<div
				className='@@fetch-models-dialog'
				onMouseDown={e => e.stopPropagation()}
			>
				<div className='@@fetch-models-header'>
					<div>
						<h3 className='@@fetch-models-title'>{t('settings.providers.fetchModels.title')}</h3>
						<div className='@@fetch-models-subtitle'>
							{t('settings.providers.fetchModels.subtitle', { provider: displayInfoOfProviderName(providerName).title })}
						</div>
					</div>
					<button type='button' onClick={onClose} className='@@fetch-models-close' aria-label={t('settings.providers.fetchModels.cancel')}>
						<X className='size-4' />
					</button>
				</div>

				{phase === 'loading' ? (
					<div className='@@fetch-models-status'>
						<Loader2 className='size-4 animate-spin' />
						<span>{t('settings.providers.fetchModels.loading')}</span>
					</div>
				) : phase === 'error' ? (
					<div className='@@fetch-models-status @@fetch-models-status--error'>{error}</div>
				) : (
					<>
						<div className='@@fetch-models-toolbar'>
							<label className='@@fetch-models-selectall'>
								<input
									type='checkbox'
									checked={allSelected}
									onChange={e => setDrafts(prev => prev.map(d => ({ ...d, selected: e.target.checked })))}
								/>
								<span>{t('settings.providers.fetchModels.selectAll', { count: drafts.length })}</span>
							</label>
							<span>{t('settings.providers.fetchModels.selected', { count: selectedCount })}</span>
						</div>
						<div className='@@fetch-models-list'>
							{drafts.map(draft => (
								<div key={draft.modelName} className='@@fetch-models-row'>
									<div className='@@fetch-models-row-main'>
										<input
											type='checkbox'
											checked={draft.selected}
											onChange={e => setDrafts(prev => prev.map(d => d.modelName === draft.modelName ? { ...d, selected: e.target.checked } : d))}
											aria-label={draft.modelName}
										/>
										<span className='@@fetch-models-name' title={draft.modelName}>{draft.modelName}</span>
										<button
											type='button'
											className='@@fetch-models-expand'
											onClick={() => setDrafts(prev => prev.map(d => d.modelName === draft.modelName ? { ...d, expanded: !d.expanded } : d))}
											aria-expanded={draft.expanded}
										>
											{t('settings.providers.fetchModels.advanced')}
											<ChevronDown className={`size-3 transition-transform${draft.expanded ? ' rotate-180' : ''}`} />
										</button>
									</div>
									{draft.expanded ? (
										<ModelAdvancedFields
											draft={draft}
											onChange={patch => updateDraft(draft.modelName, patch)}
										/>
									) : null}
								</div>
							))}
						</div>
					</>
				)}

				<div className='@@fetch-models-footer'>
					<VoidButtonBgDarken className='px-3 py-1' onClick={onClose}>
						{t('settings.providers.fetchModels.cancel')}
					</VoidButtonBgDarken>
					<VoidButtonBgDarken
						className='px-3 py-1'
						disabled={phase !== 'list' || selectedCount === 0 || saving}
						onClick={() => void onConfirm()}
					>
						{saving ? t('settings.providers.fetchModels.saving') : t('settings.providers.fetchModels.confirm', { count: selectedCount })}
					</VoidButtonBgDarken>
				</div>
			</div>
		</div>
	)
}

/** The "fetch models" trigger shown in each provider panel. */
export const FetchModelsButton = ({ providerName }: { providerName: ProviderName }) => {
	const settingsState = useSettingsState()
	const [open, setOpen] = useState(false)

	const configured = settingsState.settingsOfProvider[providerName]._didFillInProviderSettings
	const canFetch = providerName === 'openAICompatible'
		? !!settingsState.settingsOfProvider.openAICompatible.endpoint.trim() && !!settingsState.settingsOfProvider.openAICompatible.apiKey.trim()
		: configured

	return (
		<>
			<VoidButtonBgDarken
				className='w-fit px-3 py-1 text-xs mt-2'
				disabled={!canFetch}
				onClick={() => setOpen(true)}
			>
				<span className='flex items-center gap-1.5'>
					<Download className='size-3' />
					{t('settings.providers.fetchModels.button')}
				</span>
			</VoidButtonBgDarken>
			{open ? <FetchModelsDialog providerName={providerName} onClose={() => setOpen(false)} /> : null}
		</>
	)
}

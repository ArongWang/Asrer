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
import type { ImportedProviderModel } from '../../../../common/orbitSettingsService.js'
import { draftFromFetchedModel, overridesFromDraft, type ImagesCapability, type ModelDraft, type ModelDraftValues } from '../../../../common/modelDiscoveryDraft.js'

const ModelAdvancedFields = ({
	draft,
	onChange,
}: {
	draft: ModelDraft
	onChange: (patch: Partial<ModelDraftValues>) => void
}) => (
	<div className='@@fetch-models-advanced'>
		<label className='@@fetch-models-field'>
			<span>{t('settings.providers.fetchModels.maxInputTokens')}</span>
			<input
				type='number'
				min={1}
				value={draft.maxInputTokens}
				placeholder={t('settings.providers.fetchModels.unknown')}
				onChange={e => onChange({ maxInputTokens: e.target.value })}
				className='@@fetch-models-input'
			/>
		</label>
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
			<span>{t('settings.providers.fetchModels.maxOutputTokens')}</span>
			<input
				type='number'
				min={1}
				value={draft.maxOutputTokens}
				placeholder={t('settings.providers.fetchModels.unknown')}
				onChange={e => onChange({ maxOutputTokens: e.target.value })}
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
		{draft.declaredReasoningLevels ? (
			<div className='@@fetch-models-field'>
				<span>{t('settings.providers.fetchModels.declaredReasoningLevels')}</span>
				<span className='@@fetch-models-readonly'>{draft.declaredReasoningLevels}</span>
			</div>
		) : null}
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

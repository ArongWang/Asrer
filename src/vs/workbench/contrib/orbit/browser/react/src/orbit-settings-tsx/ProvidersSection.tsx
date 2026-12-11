/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useCallback, useState } from 'react'
import { ChevronDown, Eye, EyeOff } from 'lucide-react'
import {
	ProviderName,
	SettingName,
	customSettingNamesOfProvider,
	displayInfoOfProviderName,
	displayInfoOfSettingName,
	fetchableProviderNames,
	isProviderNameDisabled,
	providerNames,
	subTextMdOfProviderName,
} from '../../../../common/orbitSettingsTypes.js'
import ErrorBoundary from '../sidebar-tsx/ErrorBoundary.js'
import { VoidSimpleInputBox } from '../util/inputs.js'
import { useAccessor, useSettingsState } from '../util/services.js'
import { ChatMarkdownRender } from '../markdown/ChatMarkdownRender.js'
import { WarningBox } from './WarningBox.js'
import { t } from '../../../../common/orbitI18n.js'
import { anthropicBaseUrl } from '../../../../common/modelDiscovery.js'
import { FetchModelsButton } from './FetchModelsDialog.js'

const isFetchableProvider = (providerName: ProviderName) => (fetchableProviderNames as readonly string[]).includes(providerName)

const providerStatusLabel = (isConfigured: boolean): string =>
	isConfigured ? t('settings.providers.status.configured') : t('settings.providers.status.notConfigured')

const providerSubtitle = (providerName: ProviderName): string => {
	if (providerName === 'anthropic') return t('settings.providers.subtitle.anthropic')
	if (providerName === 'openAICompatible') return t('settings.providers.subtitle.openAICompatible')
	if (providerName === 'deepseek') return t('settings.providers.subtitle.apiKey')
	return t('settings.providers.subtitle.ccswitch')
}

const ProviderSetting = ({ providerName, settingName, subTextMd }: { providerName: ProviderName, settingName: SettingName, subTextMd: React.ReactNode }) => {
	const { title: settingTitle, placeholder, isPasswordField } = displayInfoOfSettingName(providerName, settingName)

	const accessor = useAccessor()
	const voidSettingsService = accessor.get('IVoidSettingsService')
	const settingsState = useSettingsState()
	const [showValue, setShowValue] = useState(false)

	const rawSettingValue = settingsState.settingsOfProvider[providerName][settingName]
	const settingValue = typeof rawSettingValue === 'string' ? rawSettingValue : ''

	// Hooks must run unconditionally — compute the invalid case as a flag and bail AFTER the hooks
	// below (the previous early-return-before-useCallback broke the rules of hooks).
	const isInvalidValue = typeof rawSettingValue !== 'string'

	const handleChangeValue = useCallback((newVal: string) => {
		// Trim leading/trailing whitespace on API keys/endpoints — a pasted key with a trailing
		// newline is the single most common cause of confusing "invalid key" auth failures.
		const cleaned = isPasswordField ? newVal.replace(/^\s+|\s+$/g, '') : newVal
		voidSettingsService.setSettingOfProvider(providerName, settingName, cleaned)
	}, [voidSettingsService, providerName, settingName, isPasswordField])

	if (isInvalidValue) {
		console.log('Error: Provider setting had a non-string value.')
		return null
	}

	// Warn about interior whitespace (another common paste artifact) without mutating the value.
	const hasInteriorWhitespace = isPasswordField && /\S\s+\S/.test(settingValue)

	// Custom Headers must be a JSON object — surface bad JSON at save time instead of failing at
	// request time. Non-blocking hint; the value is still persisted (the runtime guard handles it).
	const hasInvalidHeadersJson = settingName === 'headersJSON' && settingValue.trim().length > 0 && (() => {
		try {
			const parsed = JSON.parse(settingValue)
			return typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)
		} catch {
			return true
		}
	})()

	return (
		<ErrorBoundary>
			<div className='@@provider-field'>
				<div className="relative">
					<VoidSimpleInputBox
						value={settingValue}
						onChangeValue={handleChangeValue}
						onBlur={providerName === 'anthropic' && settingName === 'endpoint' ? e => {
							const value = e.currentTarget.value
							const normalized = anthropicBaseUrl(value)
							if (normalized && normalized !== value) handleChangeValue(normalized)
						} : undefined}
						placeholder={`${settingTitle} (${placeholder})`}
						passwordBlur={isPasswordField && !showValue}
						compact={true}
						className="pr-10"
						style={{
							background: 'var(--void-bg-3)',
							borderColor: 'var(--void-border-2)',
						}}
					/>
					{isPasswordField && settingValue && (
						<button
							onClick={() => setShowValue(!showValue)}
							className="absolute right-3 top-1/2 -translate-y-1/2 text-void-fg-3 hover:text-void-fg-2 transition-colors"
							type="button"
						>
							{showValue ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
						</button>
					)}
				</div>
				{hasInteriorWhitespace ? (
					<div className='@@provider-field-hint' style={{ color: 'var(--vscode-editorWarning-foreground, #cca700)' }}>
						{t('settings.providers.field.spacesWarning')}
					</div>
				) : null}
				{hasInvalidHeadersJson ? (
					<div className='@@provider-field-hint' style={{ color: 'var(--vscode-editorError-foreground, #f14c4c)' }}>
						{t('settings.providers.field.headersWarning')}
					</div>
				) : null}
				{subTextMd ? (
					<div className='@@provider-field-hint'>
						{subTextMd}
					</div>
				) : null}
			</div>
		</ErrorBoundary>
	)
}

const ProviderAccordionPanel = ({ providerName }: { providerName: ProviderName }) => {
	const voidSettingsState = useSettingsState()
	const needsModel = isProviderNameDisabled(providerName, voidSettingsState) === 'addModel'
	const settingNames = customSettingNamesOfProvider(providerName)
	const { title: providerTitle } = displayInfoOfProviderName(providerName)

	return (
		<div className='@@provider-panel-fields'>
			{settingNames.map((settingName, i) => (
				<ProviderSetting
					key={settingName}
					providerName={providerName}
					settingName={settingName}
					subTextMd={i !== settingNames.length - 1 ? null
						: <ChatMarkdownRender string={subTextMdOfProviderName(providerName)} chatMessageLocation={undefined} />}
				/>
			))}
			{isFetchableProvider(providerName) ? <FetchModelsButton providerName={providerName} /> : null}
			{needsModel && (
				<div className="mt-2">
					<WarningBox className="pl-0" text={t('settings.providers.warning.addModel', { provider: providerTitle })} />
				</div>
			)}
		</div>
	)
}

const ProviderAccordionItem = ({
	providerName,
	isOpen,
	onToggle,
}: {
	providerName: ProviderName
	isOpen: boolean
	onToggle: () => void
}) => {
	const voidSettingsState = useSettingsState()

	const { title: providerTitle } = displayInfoOfProviderName(providerName)
	const isConfigured = !!voidSettingsState.settingsOfProvider[providerName]._didFillInProviderSettings
	const statusLabel = providerStatusLabel(isConfigured)

	return (
		<div className={`@@provider-accordion${isOpen ? ' @@provider-accordion--open' : ''}${isConfigured ? ' @@provider-accordion--connected' : ''}`}>
			<button
				type="button"
				className="@@provider-accordion-trigger"
				onClick={onToggle}
				aria-expanded={isOpen}
			>
				<div className="@@provider-accordion-leading">
					<div className="@@provider-accordion-title">{providerTitle}</div>
					<div className="@@provider-accordion-subtitle">{providerSubtitle(providerName)}</div>
				</div>
				<div className={`@@provider-accordion-status${isConfigured ? ' @@provider-accordion-status--connected' : ''}`}>
					<span className="@@provider-accordion-status-dot" aria-hidden="true" />
					<span className="@@provider-accordion-status-label">{statusLabel}</span>
				</div>
				<ChevronDown className="@@provider-accordion-chevron" size={14} aria-hidden="true" />
			</button>
			{isOpen && (
				<div className="@@provider-accordion-panel">
					<ProviderAccordionPanel providerName={providerName} />
				</div>
			)}
		</div>
	)
}

const ProviderAccordionList = ({
	providerNames,
	expanded,
	onToggle,
}: {
	providerNames: readonly ProviderName[]
	expanded: Set<ProviderName>
	onToggle: (providerName: ProviderName) => void
}) => (
	<div className="@@provider-accordion-list">
		{providerNames.map((providerName) => (
			<ProviderAccordionItem
				key={providerName}
				providerName={providerName}
				isOpen={expanded.has(providerName)}
				onToggle={() => onToggle(providerName)}
			/>
		))}
	</div>
)

export const ProvidersSection = () => {
	const [expanded, setExpanded] = useState<Set<ProviderName>>(() => new Set())

	const toggleProvider = useCallback((providerName: ProviderName) => {
		setExpanded((prev) => {
			const next = new Set(prev)
			if (next.has(providerName)) {
				next.delete(providerName)
			} else {
				next.add(providerName)
			}
			return next
		})
	}, [])

	return (
		<>
			<div className='@@settings-page-header'>
				<h2 className='@@settings-page-title'>{t('settings.providers.title')}</h2>
				<div className='@@settings-page-desc'>
					{t('settings.providers.description')}
				</div>
			</div>

			<div className="@@providers-sections">
				<section className="@@provider-section">
					<div className="@@provider-section-header">
						<h3 className="@@provider-section-title">{t('settings.providers.section.cloud.title')}</h3>
						<div className="@@provider-section-desc">{t('settings.providers.section.cloud.description')}</div>
					</div>
					<ProviderAccordionList providerNames={providerNames} expanded={expanded} onToggle={toggleProvider} />
				</section>
			</div>
		</>
	)
}

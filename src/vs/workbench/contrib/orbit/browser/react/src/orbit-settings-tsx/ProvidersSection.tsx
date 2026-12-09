/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Eye, EyeOff, RefreshCw } from 'lucide-react'
import ErrorBoundary from '../sidebar-tsx/ErrorBoundary.js'
import { VoidButtonBgDarken, VoidSimpleInputBox } from '../util/inputs.js'
import { useAccessor, useOpenAiCodexAuthState, useSettingsState, useXAiGrokAuthState, useClinePassAuthState } from '../util/services.js'
import { ChatMarkdownRender } from '../markdown/ChatMarkdownRender.js'
import { WarningBox } from './WarningBox.js'
import { isWindows } from '../../../../../../../base/common/platform.js'
import type { XAiGrokUsage } from '../../../../common/xAiGrokAuthService.js'
import {
	ProviderName,
	SettingName,
	customSettingNamesOfProvider,
	displayInfoOfProviderName,
	displayInfoOfSettingName,
	isProviderNameDisabled,
	localProviderNames,
	nonlocalProviderNames,
	subTextMdOfProviderName,
} from '../../../../common/orbitSettingsTypes.js'
import {
	VOID_OPENAI_CODEX_SIGN_IN_ACTION_ID,
	VOID_OPENAI_CODEX_SIGN_OUT_ACTION_ID,
	VOID_CLINE_PASS_SIGN_IN_ACTION_ID,
	VOID_CLINE_PASS_SIGN_OUT_ACTION_ID,
	VOID_XAI_GROK_DEVICE_SIGN_IN_ACTION_ID,
	VOID_XAI_GROK_SIGN_IN_ACTION_ID,
	VOID_XAI_GROK_SIGN_OUT_ACTION_ID,
} from '../../../actionIDs.js';
import { t } from '../../../../common/orbitI18n.js';

const cloudProviderNames: ProviderName[] = [...nonlocalProviderNames]

type ProviderSectionGroup = {
	id: string
	title: string
	description?: React.ReactNode
	providerNames: readonly ProviderName[]
	footer?: React.ReactNode
}

const providerStatusLabel = (
	providerName: ProviderName,
	isConfigured: boolean,
	codexAuthenticated: boolean,
	xAiAuthenticated: boolean,
	clinePassAuthenticated: boolean,
): string => {
	if (providerName === 'openAICodex') {
		return codexAuthenticated ? t('settings.providers.status.connected') : t('settings.providers.status.notConnected')
	}
	if (providerName === 'xAISuperGrok') {
		return xAiAuthenticated ? t('settings.providers.status.connected') : t('settings.providers.status.notConnected')
	}
	if (providerName === 'clinePass') {
		return clinePassAuthenticated ? t('settings.providers.status.connected') : t('settings.providers.status.notConnected')
	}
	return isConfigured ? t('settings.providers.status.configured') : t('settings.providers.status.notConfigured')
}

const providerSubtitle = (providerName: ProviderName): string => {
	if (providerName === 'openAICodex') {
		return t('settings.providers.subtitle.codex')
	}
	if (providerName === 'xAISuperGrok') {
		return t('settings.providers.subtitle.superGrok')
	}
	if (providerName === 'clinePass') {
		return t('settings.providers.subtitle.clinePass')
	}
	if ((localProviderNames as readonly string[]).includes(providerName)) {
		return t('settings.providers.subtitle.local')
	}
	if (providerName === 'openAICompatible') {
		return t('settings.providers.subtitle.openAICompatible')
	}
	if (providerName === 'openRouter') {
		return t('settings.providers.subtitle.openRouter')
	}
	if (providerName === 'awsBedrock') {
		return t('settings.providers.subtitle.awsBedrock')
	}
	if (providerName === 'googleVertex') {
		return t('settings.providers.subtitle.googleVertex')
	}
	if (providerName === 'microsoftAzure') {
		return t('settings.providers.subtitle.microsoftAzure')
	}
	return t('settings.providers.subtitle.apiKey')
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

const OpenAICodexProviderPanel = () => {
	const authState = useOpenAiCodexAuthState()
	const accessor = useAccessor()
	const commandService = accessor.get('ICommandService')

	return (
		<div className='@@provider-auth-panel'>
			<p className='@@provider-auth-desc'>
				{t('settings.providers.codex.desc')}
			</p>
			{authState.isAuthenticated ? (
				<div className='@@provider-auth-row'>
					<span className='@@settings-profile-name'>{authState.email ?? t('settings.providers.codex.signedIn')}</span>
					<VoidButtonBgDarken
						className='px-3 py-1 text-xs shrink-0'
						onClick={() => commandService.executeCommand(VOID_OPENAI_CODEX_SIGN_OUT_ACTION_ID)}
					>
						{t('settings.providers.codex.signOut')}
					</VoidButtonBgDarken>
				</div>
			) : (
				<VoidButtonBgDarken
					className='w-full px-3 py-1.5 text-xs'
					onClick={() => commandService.executeCommand(VOID_OPENAI_CODEX_SIGN_IN_ACTION_ID)}
				>
					{t('settings.providers.codex.signIn')}
				</VoidButtonBgDarken>
			)}
		</div>
	)
}

const ClinePassAuthPanel = () => {
	const authState = useClinePassAuthState()
	const accessor = useAccessor()
	const commandService = accessor.get('ICommandService')

	return (
		<div className='@@provider-auth-panel'>
			<p className='@@provider-auth-desc'>
				{t('settings.providers.clinePass.desc')}
			</p>
			{authState.isAuthenticated ? (
				<div className='@@provider-auth-row'>
					<span className='@@settings-profile-name'>{authState.email ?? authState.displayName ?? t('settings.providers.codex.signedIn')}</span>
					<VoidButtonBgDarken
						className='px-3 py-1 text-xs shrink-0'
						onClick={() => commandService.executeCommand(VOID_CLINE_PASS_SIGN_OUT_ACTION_ID)}
					>
						{t('settings.providers.codex.signOut')}
					</VoidButtonBgDarken>
				</div>
			) : (
				<VoidButtonBgDarken
					className='w-full px-3 py-1.5 text-xs'
					onClick={() => commandService.executeCommand(VOID_CLINE_PASS_SIGN_IN_ACTION_ID)}
				>
					{t('settings.providers.clinePass.signIn')}
				</VoidButtonBgDarken>
			)}
			<div className='@@provider-field-hint' style={{ marginTop: 8 }}>
				{authState.isAuthenticated
					? t('settings.providers.clinePass.manage')
					: <a href="https://app.cline.bot/dashboard/subscription?personal=true" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--void-accent, #4a90d9)' }}>{t('settings.providers.clinePass.subscribe')}</a>
				}
			</div>
		</div>
	)
}

const XAiSuperGrokProviderPanel = () => {
	const authState = useXAiGrokAuthState()
	const accessor = useAccessor()
	const commandService = accessor.get('ICommandService')
	const authService = accessor.get('IXAiGrokAuthService')
	const [usage, setUsage] = useState<XAiGrokUsage>()
	const [usageError, setUsageError] = useState<string>()
	const [isLoadingUsage, setIsLoadingUsage] = useState(false)
	const usageRequest = useRef(0)

	const loadUsage = useCallback(async (forceRefresh = false) => {
		const request = ++usageRequest.current
		setIsLoadingUsage(true)
		setUsageError(undefined)
		try {
			const nextUsage = await authService.getUsage(forceRefresh)
			if (request === usageRequest.current) setUsage(nextUsage)
		} catch (error) {
			if (request === usageRequest.current) {
				setUsage(undefined)
				setUsageError(error instanceof Error ? error.message : t('settings.providers.superGrok.errorFallback'))
			}
		} finally {
			if (request === usageRequest.current) setIsLoadingUsage(false)
		}
	}, [authService])

	useEffect(() => {
		if (!authState.isAuthenticated) {
			usageRequest.current++
			setUsage(undefined)
			setUsageError(undefined)
			setIsLoadingUsage(false)
			return
		}
		void loadUsage()
	}, [authState.isAuthenticated, loadUsage])

	const formatReset = (value: string) => {
		const date = new Date(value)
		if (!Number.isFinite(date.getTime())) return undefined
		return date.toLocaleString(undefined, {
			month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
		})
	}
	const monthlyPercent = usage
		? Math.min(100, Math.max(0, Math.round((usage.monthly.used / usage.monthly.limit) * 100)))
		: 0
	const weeklyPercent = usage?.weekly
		? Math.min(100, Math.max(0, Math.round(usage.weekly.usedPercent)))
		: 0
	const monthlyReset = usage ? formatReset(usage.monthly.resetsAt) : undefined
	const weeklyReset = usage?.weekly ? formatReset(usage.weekly.resetsAt) : undefined

	return (
		<div className='@@provider-auth-panel'>
			<p className='@@provider-auth-desc'>
				{t('settings.providers.superGrok.desc')}
			</p>
			{authState.isAuthenticated ? (
				<div className='flex flex-col gap-3'>
					<div className='@@provider-auth-row'>
						<span className='@@settings-profile-name'>{authState.email ?? t('settings.providers.superGrok.connected')}</span>
						<VoidButtonBgDarken
							className='px-3 py-1 text-xs shrink-0'
							disabled={authState.isAuthorizing}
							onClick={() => commandService.executeCommand(VOID_XAI_GROK_SIGN_OUT_ACTION_ID)}
						>
							{t('settings.providers.codex.signOut')}
						</VoidButtonBgDarken>
					</div>
					<div className='@@provider-usage' aria-live='polite'>
						<div className='@@provider-usage-heading'>
							<span>{t('settings.providers.superGrok.usage')}</span>
							<button
								type='button'
								className='@@provider-usage-refresh'
								disabled={isLoadingUsage}
								onClick={() => void loadUsage(true)}
								aria-label={t('settings.providers.superGrok.refreshLabel')}
								title={t('settings.providers.superGrok.refreshUsage')}
							>
								<RefreshCw size={13} className={isLoadingUsage ? 'animate-spin' : undefined} />
							</button>
						</div>
						{usage ? (
							<>
								<div className='@@provider-usage-row'>
									<span>{t('settings.providers.superGrok.monthlyCredits')}</span>
									<strong>{usage.monthly.used.toLocaleString()} / {usage.monthly.limit.toLocaleString()} · {monthlyPercent}%</strong>
								</div>
								<div className='@@provider-usage-track' aria-hidden='true'>
									<span style={{ width: `${monthlyPercent}%` }} />
								</div>
								<div className='@@provider-usage-reset'>{monthlyReset ? t('settings.providers.superGrok.resets', { time: monthlyReset }) : t('settings.providers.superGrok.resetUnavailable')}</div>
								{usage.weekly && (
									<div className='@@provider-usage-row @@provider-usage-row--weekly'>
										<span>{t('settings.providers.superGrok.weeklyLimit')}</span>
										<strong>{weeklyReset ? t('settings.providers.superGrok.weeklyUsed', { percent: weeklyPercent, time: weeklyReset }) : t('settings.providers.superGrok.weeklyUsedNoReset', { percent: weeklyPercent })}</strong>
									</div>
								)}
							</>
						) : (
							<div className='@@provider-usage-status'>
								{isLoadingUsage ? t('settings.providers.superGrok.loading') : usageError ?? t('settings.providers.superGrok.unavailable')}
							</div>
						)}
					</div>
				</div>
	) : (
			<div className='flex flex-col gap-2'>
				{isWindows && (
					<p className='@@provider-auth-desc'>
						{t('settings.providers.superGrok.windowsWarning')}
					</p>
				)}
				<VoidButtonBgDarken
					className='w-full px-3 py-1.5 text-xs'
					disabled={authState.isAuthorizing}
					onClick={() => commandService.executeCommand(VOID_XAI_GROK_SIGN_IN_ACTION_ID)}
				>
					{authState.isAuthorizing ? t('settings.providers.superGrok.waiting') : t('settings.providers.superGrok.signInBrowser')}
				</VoidButtonBgDarken>
				<VoidButtonBgDarken
					className='w-full px-3 py-1.5 text-xs'
					disabled={authState.isAuthorizing}
					onClick={() => commandService.executeCommand(VOID_XAI_GROK_DEVICE_SIGN_IN_ACTION_ID)}
				>
					{isWindows ? t('settings.providers.superGrok.deviceCodeRecommended') : t('settings.providers.superGrok.deviceCode')}
				</VoidButtonBgDarken>
			</div>
		)}
		</div>
	)
}

const ProviderAccordionPanel = ({ providerName }: { providerName: ProviderName }) => {
	const voidSettingsState = useSettingsState()
	const needsModel = isProviderNameDisabled(providerName, voidSettingsState) === 'addModel'
	const settingNames = customSettingNamesOfProvider(providerName)
	const { title: providerTitle } = displayInfoOfProviderName(providerName)

	if (providerName === 'openAICodex') {
		return <OpenAICodexProviderPanel />
	}
	if (providerName === 'xAISuperGrok') {
		return <XAiSuperGrokProviderPanel />
	}
	if (providerName === 'clinePass') {
		return <ClinePassAuthPanel />
	}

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
			{needsModel && (
				<div className="mt-2">
					{providerName === 'ollama' ? (
						<WarningBox className="pl-0" text={t('settings.providers.warning.installOllama')} />
					) : (
						<WarningBox className="pl-0" text={t('settings.providers.warning.addModel', { provider: providerTitle })} />
					)}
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
	const authState = useOpenAiCodexAuthState()
	const xAiAuthState = useXAiGrokAuthState()
	const clinePassAuthState = useClinePassAuthState()

	const { title: providerTitle } = displayInfoOfProviderName(providerName)
	const isConfigured = voidSettingsState.settingsOfProvider[providerName]._didFillInProviderSettings
	const isConnected = providerName === 'openAICodex'
		? authState.isAuthenticated
		: providerName === 'xAISuperGrok'
			? xAiAuthState.isAuthenticated
		: providerName === 'clinePass'
			? clinePassAuthState.isAuthenticated
		: !!isConfigured

	const statusLabel = providerStatusLabel(providerName, !!isConfigured, authState.isAuthenticated, xAiAuthState.isAuthenticated, clinePassAuthState.isAuthenticated)

	return (
		<div className={`@@provider-accordion${isOpen ? ' @@provider-accordion--open' : ''}${isConnected ? ' @@provider-accordion--connected' : ''}`}>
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
				<div className={`@@provider-accordion-status${isConnected ? ' @@provider-accordion-status--connected' : ''}`}>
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

const LocalSetupCollapsible = () => {
	const [open, setOpen] = useState(false)

	return (
		<div className="@@provider-local-setup">
			<button
				type="button"
				className="@@provider-local-setup-trigger"
				onClick={() => setOpen((v) => !v)}
				aria-expanded={open}
			>
				<span>{t('settings.providers.localSetup.title')}</span>
				<ChevronDown className={`@@provider-local-setup-chevron${open ? ' @@provider-local-setup-chevron--open' : ''}`} size={14} />
			</button>
			{open && (
				<div className="@@provider-local-setup-panel">
					<div className='prose-p:my-0 prose-ol:list-decimal prose-p:py-0 prose-ol:my-0 prose-ol:py-0 prose-span:my-0 prose-span:py-0 text-void-fg-3 text-sm list-decimal select-text'>
						<div><ChatMarkdownRender string={t('settings.providers.localSetup.heading')} chatMessageLocation={undefined} /></div>
						<div className='pl-6'><ChatMarkdownRender string={t('settings.providers.localSetup.step1')} chatMessageLocation={undefined} /></div>
						<div className='pl-6'><ChatMarkdownRender string={t('settings.providers.localSetup.step2')} chatMessageLocation={undefined} /></div>
						<div className='pl-6'><ChatMarkdownRender string={t('settings.providers.localSetup.step3')} chatMessageLocation={undefined} /></div>
						<div className='pl-6'><ChatMarkdownRender string={t('settings.providers.localSetup.autoDetect')} chatMessageLocation={undefined} /></div>
					</div>
				</div>
			)}
		</div>
	)
}

const ProviderSectionGroup = ({
	title,
	description,
	providerNames,
	footer,
	expanded,
	onToggle,
}: ProviderSectionGroup & {
	expanded: Set<ProviderName>
	onToggle: (providerName: ProviderName) => void
}) => (
	<section className="@@provider-section">
		<div className="@@provider-section-header">
			<h3 className="@@provider-section-title">{title}</h3>
			{description ? <div className="@@provider-section-desc">{description}</div> : null}
		</div>
		{footer}
		<ProviderAccordionList providerNames={providerNames} expanded={expanded} onToggle={onToggle} />
	</section>
)

export const ProvidersSection = () => {
	const sections = useMemo<ProviderSectionGroup[]>(() => [
		{
			id: 'cloud',
			title: t('settings.providers.section.cloud.title'),
			description: t('settings.providers.section.cloud.description'),
			providerNames: cloudProviderNames,
		},
		{
			id: 'local',
			title: t('settings.providers.section.local.title'),
			description: t('settings.providers.section.local.description'),
			providerNames: localProviderNames,
			footer: <LocalSetupCollapsible />,
		},
	], [])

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
				{sections.map((section) => (
					<ProviderSectionGroup
						key={section.id}
						title={section.title}
						description={section.description}
						providerNames={section.providerNames}
						footer={section.footer}
						expanded={expanded}
						onToggle={toggleProvider}
					/>
				))}
			</div>
		</>
	)
}

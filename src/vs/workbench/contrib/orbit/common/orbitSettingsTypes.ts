
/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { defaultModelsOfProvider, defaultProviderSettings, ModelOverrides } from './modelCapabilities.js';
import { ToolApprovalType } from './toolsServiceTypes.js';
import { VoidSettingsState } from './orbitSettingsService.js'
import { SemanticEmbeddingProvider } from './semanticRetrievalTypes.js';
import type { ExecutionTargetId } from './runner/runnerTypes.js';
import { parseExecutionTargetId } from './runner/runnerTypes.js';

/** Validate / coerce a stored executionTarget value. */
export function normalizeExecutionTargetSetting(value: unknown): ExecutionTargetId {
	return parseExecutionTargetId(typeof value === 'string' ? value : undefined);
}


type UnionOfKeys<T> = T extends T ? keyof T : never;



export type ProviderName = keyof typeof defaultProviderSettings
export const providerNames = Object.keys(defaultProviderSettings) as ProviderName[]

/** Providers that can fetch their model list from the configured endpoint. */
export const fetchableProviderNames = ['deepseek', 'openAICompatible', 'ccswitch', 'anthropic'] as const satisfies ProviderName[]
export type FetchableProviderName = typeof fetchableProviderNames[number]

type CustomSettingName = UnionOfKeys<typeof defaultProviderSettings[ProviderName]>
type CustomProviderSettings<providerName extends ProviderName> = {
	[k in CustomSettingName]: k extends keyof typeof defaultProviderSettings[providerName] ? string : undefined
}
export const customSettingNamesOfProvider = (providerName: ProviderName) => {
	return Object.keys(defaultProviderSettings[providerName]) as CustomSettingName[]
}



export type VoidStatefulModelInfo = { // <-- STATEFUL
	modelName: string,
	type: 'default' | 'autodetected' | 'custom';
	isHidden: boolean, // whether or not the user is hiding it (switched off)
}



type CommonProviderSettings = {
	_didFillInProviderSettings: boolean | undefined, // undefined initially, computed when user types in all fields
	models: VoidStatefulModelInfo[],
}

export type SettingsAtProvider<providerName extends ProviderName> = CustomProviderSettings<providerName> & CommonProviderSettings

// part of state
export type SettingsOfProvider = {
	[providerName in ProviderName]: SettingsAtProvider<providerName>
}


export type SettingName = keyof SettingsAtProvider<ProviderName>

type DisplayInfoForProviderName = {
	title: string,
	desc?: string,
}

export const displayInfoOfProviderName = (providerName: ProviderName): DisplayInfoForProviderName => {
	if (providerName === 'anthropic') return { title: 'Anthropic' }
	if (providerName === 'deepseek') {
		return { title: 'DeepSeek', }
	}
	else if (providerName === 'openAICompatible') {
		return { title: 'OpenAI-Compatible', }
	}
	else if (providerName === 'ccswitch') {
		return { title: 'CCSwitch', }
	}

	throw new Error(`descOfProviderName: Unknown provider name: "${providerName}"`)
}

export const subTextMdOfProviderName = (providerName: ProviderName): string => {

	if (providerName === 'anthropic') return 'Use an Anthropic Messages API endpoint, such as `https://api.anthropic.com`.'
	if (providerName === 'deepseek') return 'Get your [API Key here](https://platform.deepseek.com/api_keys).'
	if (providerName === 'openAICompatible') return `Use any provider that's OpenAI-compatible (use this for llama.cpp and more).`
	if (providerName === 'ccswitch') return 'Get your API key at [ccswitch.top](https://ccswitch.top). Requests go to `https://ccswitch.top/responses`.'

	throw new Error(`subTextMdOfProviderName: Unknown provider name: "${providerName}"`)
}

type DisplayInfo = {
	title: string;
	placeholder: string;
	isPasswordField?: boolean;
}
export const displayInfoOfSettingName = (providerName: ProviderName, settingName: SettingName): DisplayInfo => {
	if (settingName === 'apiKey') {
		return {
			title: 'API Key',

			// **Please follow this convention**:
			// The word "key..." here is a placeholder for the hash. For example, sk-key means the key will look like sk-abcdefg123...
			placeholder: providerName === 'deepseek' ? 'sk-key...' :
				'sk-key...',

			isPasswordField: true,
		}
	}
	else if (settingName === 'endpoint') {
		return {
			title: 'Base URL',
			placeholder: providerName === 'anthropic' ? defaultProviderSettings.anthropic.endpoint : 'https://my-website.com/v1',
		}
	}
	else if (settingName === 'headersJSON') {
		return { title: 'Custom Headers', placeholder: '{ "X-Request-Id": "..." }' }
	}
	else if (settingName === '_didFillInProviderSettings') {
		return {
			title: '(never)',
			placeholder: '(never)',
		}
	}
	else if (settingName === 'models') {
		return {
			title: '(never)',
			placeholder: '(never)',
		}
	}

	throw new Error(`displayInfo: Unknown setting name: "${settingName}"`)
}


const defaultCustomSettings: Record<CustomSettingName, undefined> = {
	apiKey: undefined,
	endpoint: undefined,
	headersJSON: undefined,
}


const modelInfoOfDefaultModelNames = (defaultModelNames: string[]): { models: VoidStatefulModelInfo[] } => {
	return {
		models: defaultModelNames.map((modelName, i) => ({
			modelName,
			type: 'default',
			isHidden: defaultModelNames.length >= 10, // hide all models if there are a ton of them, and make user enable them individually
		}))
	}
}

// used when waiting and for a type reference
export const defaultSettingsOfProvider: SettingsOfProvider = {
	anthropic: {
		...defaultCustomSettings,
		...defaultProviderSettings.anthropic,
		...modelInfoOfDefaultModelNames(defaultModelsOfProvider.anthropic),
		_didFillInProviderSettings: undefined,
	},
	deepseek: {
		...defaultCustomSettings,
		...defaultProviderSettings.deepseek,
		...modelInfoOfDefaultModelNames(defaultModelsOfProvider.deepseek),
		_didFillInProviderSettings: undefined,
	},
	openAICompatible: {
		...defaultCustomSettings,
		...defaultProviderSettings.openAICompatible,
		...modelInfoOfDefaultModelNames(defaultModelsOfProvider.openAICompatible),
		_didFillInProviderSettings: undefined,
	},
	ccswitch: {
		...defaultCustomSettings,
		...defaultProviderSettings.ccswitch,
		...modelInfoOfDefaultModelNames(defaultModelsOfProvider.ccswitch),
		_didFillInProviderSettings: undefined,
	},
}


export type ModelSelection = { providerName: ProviderName, modelName: string }

export const modelSelectionsEqual = (m1: ModelSelection, m2: ModelSelection) => {
	return m1.modelName === m2.modelName && m1.providerName === m2.providerName
}

// this is a state
export const featureNames = ['Chat', 'Ctrl+K', 'Autocomplete', 'Apply', 'SCM'] as const
export type ModelSelectionOfFeature = Record<(typeof featureNames)[number], ModelSelection | null>
export type FeatureName = keyof ModelSelectionOfFeature

export const displayInfoOfFeatureName = (featureName: FeatureName) => {
	// editor:
	if (featureName === 'Autocomplete')
		return 'Autocomplete'
	else if (featureName === 'Ctrl+K')
		return 'Quick Edit'
	// sidebar:
	else if (featureName === 'Chat')
		return 'Chat'
	else if (featureName === 'Apply')
		return 'Apply'
	// source control:
	else if (featureName === 'SCM')
		return 'Commit Message Generator'
	else
		throw new Error(`Feature Name ${featureName} not allowed`)
}


// the models of these can be refreshed (in theory all can, but not all should)




// use this in isFeatuerNameDissbled
export const isProviderNameDisabled = (providerName: ProviderName, settingsState: VoidSettingsState) => {

	const settingsAtProvider = settingsState.settingsOfProvider[providerName]

	const isDisabled = settingsAtProvider.models.length === 0
	if (isDisabled) {
		return !settingsAtProvider._didFillInProviderSettings ? 'notFilledIn' : 'addModel'
	}
	return false
}

export const isFeatureNameDisabled = (featureName: FeatureName, settingsState: VoidSettingsState) => {
	// if has a selected provider, check if it's enabled
	const selectedProvider = settingsState.modelSelectionOfFeature[featureName]

	if (selectedProvider) {
		const { providerName } = selectedProvider
		return isProviderNameDisabled(providerName, settingsState)
	}

	// if there are any models they can turn on, tell them that
	const canTurnOnAModel = !!providerNames.find(providerName => settingsState.settingsOfProvider[providerName].models.filter(m => m.isHidden).length !== 0)
	if (canTurnOnAModel) return 'needToEnableModel'

	// if there are any providers filled in, then they just need to add a model
	const anyFilledIn = !!providerNames.find(providerName => settingsState.settingsOfProvider[providerName]._didFillInProviderSettings)
	if (anyFilledIn) return 'addModel'

	return 'addProvider'
}







export type ChatMode = 'agent' | 'plan' | 'normal'

/**
 * Language used by the Aster Settings page. A user choice persisted in
 * `globalSettings.settingsLanguage`; it never follows the OS locale and never changes the
 * editor UI language.
 */
export type SettingsPageLanguage = 'en' | 'zh'

export type GlobalSettings = {
	aiInstructions: string;
	enableAutocomplete: boolean;
	syncApplyToChat: boolean;
	syncSCMToChat: boolean;
	enableFastApply: boolean;
	chatMode: ChatMode;
	/** Language of the Aster Settings page only (Settings → General → Language). */
	settingsLanguage: SettingsPageLanguage;
	autoApprove: { [approvalType in ToolApprovalType]?: boolean };
	showInlineSuggestions: boolean;
	includeToolLintErrors: boolean;
	isOnboardingComplete: boolean;
	disableSystemMessage: boolean;
	autoAcceptLLMChanges: boolean;
	enableAgentCompletionSound: boolean;
	enableAgentCompletionNotification: boolean;
	disabledSkills: string[];
	disabledAgentTypes: string[];
	mcpToolTimeoutMs: number;
	/**
	 * Built-in browser automation (the `orbit-ide-browser` MCP server). When
	 * enabled, agents get Cursor-parity browser tools (navigate, snapshot,
	 * click, type, CDP) over the integrated native browser. When disabled, the
	 * built-in server reports offline and its tools are hidden from the agent.
	 */
	browserAutomationEnabled: boolean;
	semanticSearchEnabled: boolean;
	semanticEmbeddingProvider: SemanticEmbeddingProvider;
	semanticEmbeddingEndpoint: string;
	semanticEmbeddingModel: string;
	semanticEmbeddingApiKey: string;
	/**
	 * Where agent tasks execute.
	 * - `local` (default) — in-process ChatThreadService (unchanged)
	 * - `runner:<id>` — paired self-hosted runner (remote agent loop)
	 * Never labeled "Cloud" in the UI.
	 */
	executionTarget: ExecutionTargetId;
	/** Preferred remote base branch per sanitized repository URL. Does not switch the local worktree. */
	runnerBranchByRepository: Record<string, string>;
}

export const defaultGlobalSettings: GlobalSettings = {
	aiInstructions: '',
	enableAutocomplete: false,
	syncApplyToChat: true,
	syncSCMToChat: true,
	enableFastApply: true,
	chatMode: 'agent',
	settingsLanguage: 'en',
	autoApprove: {},
	showInlineSuggestions: true,
	includeToolLintErrors: true,
	isOnboardingComplete: false,
	disableSystemMessage: false,
	autoAcceptLLMChanges: false,
	enableAgentCompletionSound: true, // enabled by default
	enableAgentCompletionNotification: true, // enabled by default
	disabledSkills: [],
	disabledAgentTypes: [],
	mcpToolTimeoutMs: 60_000,
	browserAutomationEnabled: true,
	semanticSearchEnabled: false,
	semanticEmbeddingProvider: 'ollama',
	semanticEmbeddingEndpoint: 'http://localhost:11434',
	semanticEmbeddingModel: 'nomic-embed-text',
	semanticEmbeddingApiKey: '',
	executionTarget: 'local',
	runnerBranchByRepository: {},
}

export type GlobalSettingName = keyof GlobalSettings
export const globalSettingNames = Object.keys(defaultGlobalSettings) as GlobalSettingName[]












export type ModelSelectionOptions = {
	reasoningEnabled?: boolean;
	reasoningBudget?: number;
	reasoningEffort?: string;
}

export type OptionsOfModelSelection = {
	[featureName in FeatureName]: Partial<{
		[providerName in ProviderName]: {
			[modelName: string]: ModelSelectionOptions | undefined
		}
	}>
}





export type OverridesOfModel = {
	[providerName in ProviderName]: {
		[modelName: string]: Partial<ModelOverrides> | undefined
	}
}


const overridesOfModel = {} as OverridesOfModel
for (const providerName of providerNames) { overridesOfModel[providerName] = {} }
export const defaultOverridesOfModel = overridesOfModel



export interface MCPUserStateOfName {
	[serverName: string]: MCPUserState | undefined;
}

export interface MCPUserState {
	isOn: boolean;
}

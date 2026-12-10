/*---------------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License. See LICENSE.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import React, { useCallback, useMemo } from 'react';
import { FeatureName } from '../../../../../../common/orbitSettingsTypes.js';
import { getModelCapabilities } from '../../../../../../common/modelCapabilities.js';
import { useAccessor, useSettingsState } from '../../../util/services.js';
import { VoidCustomDropdownBox } from '../../../util/inputs.js';

const nameOfEffort: Record<string, string> = {
	'minimal': 'Minimal',
	'low': 'Low',
	'medium': 'Medium',
	'high': 'High',
	'xhigh': 'Extra high',
	'max': 'Max',
}

const detailOfEffort: Record<string, string> = {
	'minimal': 'Fastest, least reasoning',
	'low': 'Light reasoning',
	'medium': 'Balanced reasoning (model default)',
	'high': 'More reasoning before answering',
	'xhigh': 'Heavy reasoning, slower',
	'max': 'Maximum reasoning, slowest',
}

/**
 * Reasoning-effort selector shown next to the model name in the chat input.
 *
 * Only renders when the *selected* model declares an effort slider, and writes the
 * choice into `optionsOfModelSelection`, which `chatThreadService` already forwards to
 * the provider as `modelSelectionOptions` (→ `reasoning.effort` on the wire).
 */
export const ReasoningEffortDropdown = ({ featureName, className }: { featureName: FeatureName, className: string }) => {
	const accessor = useAccessor()
	const voidSettingsService = accessor.get('IVoidSettingsService')
	const settingsState = useSettingsState()

	const selection = settingsState.modelSelectionOfFeature[featureName]
	const overridesOfModel = settingsState.overridesOfModel

	const slider = useMemo(() => {
		if (!selection) return null
		const capabilities = getModelCapabilities(selection.providerName, selection.modelName, overridesOfModel)
		const reasoning = capabilities.reasoningCapabilities
		if (!reasoning || !reasoning.supportsReasoning) return null
		const slider = reasoning.reasoningSlider
		if (!slider || slider.type !== 'effort_slider') return null
		return slider
	}, [selection, overridesOfModel])

	const values = slider?.values
	const currentValue = useMemo(() => {
		if (!selection || !slider) return undefined
		const stored = settingsState.optionsOfModelSelection?.[featureName]?.[selection.providerName]?.[selection.modelName]?.reasoningEffort
		return stored && slider.values.includes(stored) ? stored : slider.default
	}, [settingsState.optionsOfModelSelection, featureName, selection, slider])

	const onChangeOption = useCallback((effort: string) => {
		if (!selection) return
		voidSettingsService.setOptionsOfModelSelection(featureName, selection.providerName, selection.modelName, { reasoningEffort: effort })
	}, [voidSettingsService, featureName, selection])

	if (!slider || !values || !currentValue) return null

	return (
		<VoidCustomDropdownBox
			className={`${className} hover:text-void-fg-2 transition-colors`}
			options={values}
			selectedOption={currentValue}
			onChangeOption={onChangeOption}
			getOptionDisplayName={(val) => nameOfEffort[val] ?? val}
			getOptionDropdownName={(val) => nameOfEffort[val] ?? val}
			getOptionDropdownDetail={(val) => detailOfEffort[val] ?? ''}
			getOptionsEqual={(a, b) => a === b}
			showCheckmarkOnSelected
			matchInputWidth={false}
			offsetPx={-3}
			opacity={60}
		/>
	)
}

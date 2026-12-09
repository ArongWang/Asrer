/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

export type AsterSettingsTab = 'models' | 'localProviders' | 'providers' | 'featureOptions' | 'mcp' | 'general' | 'skills' | 'agents' | 'all'

let pendingSettingsTab: AsterSettingsTab | null = null

export const setPendingAsterSettingsTab = (tab: AsterSettingsTab) => {
	pendingSettingsTab = tab
}

export const consumePendingAsterSettingsTab = (): AsterSettingsTab | null => {
	const tab = pendingSettingsTab
	pendingSettingsTab = null
	if (tab === 'localProviders') {
		return 'providers'
	}
	return tab
}

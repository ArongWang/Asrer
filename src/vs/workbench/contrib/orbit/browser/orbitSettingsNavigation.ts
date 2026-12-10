/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

export type AsterSettingsTab = 'models' | 'providers' | 'featureOptions' | 'mcp' | 'general' | 'skills' | 'agents' | 'all'

let pendingSettingsTab: AsterSettingsTab | null = null

export const setPendingAsterSettingsTab = (tab: AsterSettingsTab) => {
	pendingSettingsTab = tab
}

export const consumePendingAsterSettingsTab = (): AsterSettingsTab | null => {
	const tab = pendingSettingsTab
	pendingSettingsTab = null
	return tab
}

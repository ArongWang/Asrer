/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

export type AsterCustomizeTab = 'mcp' | 'skills' | 'agents' | 'rules'
export type AsterCustomizeScope = 'user' | 'workspace'
export type AsterCustomizeView = 'manage' | 'marketplace'

export type PendingAsterCustomizeState = {
	tab?: AsterCustomizeTab
	scope?: AsterCustomizeScope
	view?: AsterCustomizeView
}

let pendingCustomizeState: PendingAsterCustomizeState | null = null

export const setPendingAsterCustomize = (state: PendingAsterCustomizeState) => {
	// merge so callers can set individual fields without clobbering others
	pendingCustomizeState = { ...(pendingCustomizeState ?? {}), ...state }
}

export const consumePendingAsterCustomize = (): PendingAsterCustomizeState | null => {
	const state = pendingCustomizeState
	pendingCustomizeState = null
	return state
}

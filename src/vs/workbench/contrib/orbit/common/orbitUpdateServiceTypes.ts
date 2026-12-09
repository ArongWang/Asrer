/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

export type AsterUpdateAction = 'install' | 'downloading' | 'openRelease';

export type VoidCheckUpdateRespose = {
	message: string;
	action?: AsterUpdateAction;
	version?: string;
} | {
	message: null;
} | null;
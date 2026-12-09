/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { createDecorator, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { IProductService } from '../../../../platform/product/common/productService.js';
import { localize2 } from '../../../../nls.js';
import { registerAction2, Action2 } from '../../../../platform/actions/common/actions.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';

/**
 * Usage-analytics surface kept for source compatibility.
 *
 * Aster ships no analytics and no telemetry. The PostHog sender, its machine
 * identifiers, its `void-channel-metrics` IPC channel, and its 15-minute
 * heartbeat were removed; this service is a purely local no-op so that feature
 * code keeps its existing call sites. Nothing in here performs network I/O.
 */
export interface IMetricsService {
	readonly _serviceBrand: undefined;
	capture(event: string, params: Record<string, any>): void;
	setOptOut(val: boolean): void;
	getDebuggingProperties(): Promise<object>;
}

export const IMetricsService = createDecorator<IMetricsService>('metricsService');

export class MetricsService implements IMetricsService {

	readonly _serviceBrand: undefined;

	constructor(
		@IProductService private readonly _productService: IProductService,
	) { }

	/** No analytics are collected, so there is nothing to send. */
	capture(_event: string, _params: Record<string, any>): void { }

	/** No analytics are collected, so there is nothing to opt out of. */
	setOptOut(_val: boolean): void { }

	/** Local build information for "Aster: Log Debug Info". Never leaves the app. */
	async getDebuggingProperties(): Promise<object> {
		const { nameLong, version, commit, quality } = this._productService
		return { nameLong, version, commit, quality }
	}
}

registerSingleton(IMetricsService, MetricsService, InstantiationType.Eager);


// debugging action
registerAction2(class extends Action2 {
	constructor() {
		super({
			id: 'voidDebugInfo',
			f1: true,
			title: localize2('voidMetricsDebug', 'Aster: Log Debug Info'),
		});
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		const metricsService = accessor.get(IMetricsService)
		const notifService = accessor.get(INotificationService)

		const debugProperties = await metricsService.getDebuggingProperties()
		console.log('Debug info:', debugProperties)
		notifService.info(`Aster Debug info:\n${JSON.stringify(debugProperties, null, 2)}`)
	}
})
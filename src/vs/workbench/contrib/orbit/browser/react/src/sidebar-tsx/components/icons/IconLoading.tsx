/*---------------------------------------------------------------------------------------------
 *  Copyright 2025 Glass Devtools, Inc. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------------*/

import React, { useEffect, useState } from 'react';
import { TextShimmer } from '../../../util/TextShimmer.js';

interface IconLoadingProps {
	className?: string;
	duration?: number;
	spread?: number;
	/** Optional label before animated dots. Omit for ellipsis-only (e.g. after "Transferring"). */
	label?: string;
}

export const IconLoading = ({
	className = '',
	duration = 2.5,
	spread = 2,
	label,
}: IconLoadingProps) => {
	const [dotCount, setDotCount] = useState(1);

	useEffect(() => {
		const intervalId = setInterval(() => {
			setDotCount((prev) => (prev >= 3 ? 1 : prev + 1));
		}, 400);
		return () => clearInterval(intervalId);
	}, []);

	const text = label ? `${label}${'.'.repeat(dotCount)}` : '.'.repeat(dotCount);

	return (
		<span
			className={`inline-flex items-center justify-center font-medium text-[0.675rem] tracking-wide ${className}`}
			style={{ color: 'var(--vscode-descriptionForeground)' }}
		>
			<TextShimmer duration={duration} spread={spread}>
				{text}
			</TextShimmer>
		</span>
	);
};
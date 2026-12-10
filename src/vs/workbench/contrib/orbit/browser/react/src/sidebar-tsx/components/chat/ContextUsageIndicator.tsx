/*---------------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License. See LICENSE.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FeatureName } from '../../../../../../common/orbitSettingsTypes.js';
import { getModelCapabilities } from '../../../../../../common/modelCapabilities.js';
import { useAccessor, useSettingsState, useChatThreadsState, useChatThreadsStreamState } from '../../../util/services.js';

const RING_SIZE = 14;
const RING_STROKE = 2;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Warn thresholds for the context ring (fraction of the model's context window). */
const WARN_FRACTION = 0.6;
const DANGER_FRACTION = 0.85;

/** Panel geometry (px): narrow text panel, anchored above the ring and kept on screen. */
const PANEL_WIDTH = 220;
const PANEL_GAP = 8;
const HIDE_DELAY_MS = 150;

const formatTokens = (tokens: number): string => Math.round(tokens).toLocaleString();
const formatCompactTokens = (tokens: number): string => {
	if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(tokens >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
	if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(tokens >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k`;
	return formatTokens(tokens);
};
const formatRate = (tokensPerSecond: number): string =>
	`${tokensPerSecond >= 10 ? Math.round(tokensPerSecond) : Math.round(tokensPerSecond * 10) / 10} tok/s`;

const ringColorFor = (fraction: number): string => {
	if (fraction >= DANGER_FRACTION) return 'var(--vscode-errorForeground, #f14c4c)';
	if (fraction >= WARN_FRACTION) return 'var(--void-warning, #cca700)';
	return 'var(--void-fg-3)';
};

/**
 * Circular context-window indicator for the chat composer.
 *
 * Hover / focus / click opens a narrow, text-only detail panel (context used & limit, usage %,
 * the previous completed reply's tok/s, compaction count and current turn).
 *
 * The panel is portal-rendered into the React root (`.void-scope`) and positioned with inline
 * `position: fixed` styles. It cannot live inside the composer (which clips overflow), and the
 * project's Tailwind utilities are scoped under `.void-scope`, so a body-level portal would lose
 * its z-index/background/border styling.
 */
export const ContextUsageIndicator = ({ featureName, threadId, className }: {
	featureName: FeatureName;
	threadId?: string;
	className?: string;
}) => {
	const accessor = useAccessor();
	const chatThreadsService = accessor.get('IChatThreadService');
	const settingsState = useSettingsState();
	const threadsState = useChatThreadsState();

	// Stream notifications re-render the panel, while the service caps the context estimate
	// at one refresh every five seconds. This lets the ring grow without updating per token.
	useChatThreadsStreamState(threadId ?? '');

	const [open, setOpen] = useState(false);
	// Portal into the React root (`.void-scope`), not <body>: the Tailwind classes are scoped
	// under `.void-scope`, so a body-level portal loses z-index/background/border styling.
	const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
	const [panelPos, setPanelPos] = useState<{ right: number; bottom: number } | null>(null);
	const anchorEl = useRef<HTMLElement | null>(null);
	const hideTimer = useRef<number | undefined>(undefined);

	const anchorRef = useCallback((el: HTMLElement | null) => {
		anchorEl.current = el;
		if (el) setPortalHost((el.closest('.void-scope') as HTMLElement | null) ?? el.ownerDocument.body);
	}, []);

	const cancelHideTimer = useCallback(() => {
		if (hideTimer.current !== undefined) {
			clearTimeout(hideTimer.current);
			hideTimer.current = undefined;
		}
	}, []);

	const cancelHide = useCallback(() => {
		cancelHideTimer();
		setOpen(true);
	}, [cancelHideTimer]);

	const scheduleHide = useCallback(() => {
		cancelHideTimer();
		hideTimer.current = window.setTimeout(() => setOpen(false), HIDE_DELAY_MS);
	}, [cancelHideTimer]);

	useEffect(() => () => cancelHideTimer(), [cancelHideTimer]);

	// Position the panel above the ring, clamped to the viewport so it can never be cut off.
	useEffect(() => {
		if (!open) { setPanelPos(null); return; }
		const win = portalHost?.ownerDocument.defaultView;
		const update = () => {
			const el = anchorEl.current;
			if (!win || !el) return;
			const rect = el.getBoundingClientRect();
			const next = {
				right: Math.max(PANEL_GAP, win.innerWidth - rect.right),
				bottom: Math.max(PANEL_GAP, win.innerHeight - rect.top + PANEL_GAP),
			};
			setPanelPos(next);
		};
		update();
		win?.addEventListener('resize', update);
		win?.addEventListener('scroll', update, true);
		return () => {
			win?.removeEventListener('resize', update);
			win?.removeEventListener('scroll', update, true);
		};
	}, [open, portalHost]);

	// No thread → nothing to describe (e.g. Quick Edit and message-edit composers).
	if (!threadId) return null;

	const selection = settingsState.modelSelectionOfFeature[featureName];
	const capabilities = selection
		? getModelCapabilities(selection.providerName, selection.modelName, settingsState.overridesOfModel)
		: undefined;
	const contextWindow = capabilities?.contextWindow;
	const usage = chatThreadsService.getThreadContextTokens(threadId);
	const speed = chatThreadsService.getThreadGenerationSpeed(threadId);
	const thread = threadsState.allThreads[threadId];
	const currentTurn = thread?.messages.reduce((count, message) => count + (message.role === 'user' ? 1 : 0), 0) ?? 0;
	const compactionCount = thread?.compaction?.compactionCount ?? 0;
	const hasContextInfo = usage !== undefined || (contextWindow !== undefined && contextWindow > 0);
	const hasSpeedInfo = speed !== undefined;
	if (!hasContextInfo && !hasSpeedInfo) return null;

	const fraction = usage && contextWindow && contextWindow > 0
		? Math.min(1, Math.max(0, usage.tokens / contextWindow))
		: 0;
	const strokeColor = ringColorFor(fraction);
	const dashOffset = RING_CIRCUMFERENCE * (1 - fraction);
	const percent = usage && contextWindow && contextWindow > 0
		? Math.round((usage.tokens / contextWindow) * 100)
		: undefined;
	const isChinese = settingsState.globalSettings.settingsLanguage?.toLowerCase().startsWith('zh') ?? false;

	const rows = [
		{ label: isChinese ? '上下文占用' : 'Context used', value: usage ? `${formatCompactTokens(usage.tokens)} tokens` : '—' },
		{ label: isChinese ? '上下文上限' : 'Context limit', value: contextWindow && contextWindow > 0 ? `${formatCompactTokens(contextWindow)} tokens` : '—' },
		{ label: isChinese ? '占用比例' : 'Usage', value: percent === undefined ? '—' : `${percent}%` },
		{ label: isChinese ? '上次回复速度' : 'Last reply speed', value: speed && speed > 0 ? `~${formatRate(speed)}` : '—' },
		{ label: isChinese ? '压缩次数' : 'Compactions', value: formatTokens(compactionCount) },
		{ label: isChinese ? '当前轮次' : 'Current turn', value: formatTokens(currentTurn) },
		{
			label: isChinese ? '数据来源' : 'Source',
			value: usage?.source === 'provider'
				? (isChinese ? '模型上报' : 'Provider')
				: usage?.source === 'mixed'
					? (isChinese ? '上报 + 实时估算' : 'Provider + live estimate')
					: usage?.source === 'estimated'
						? (isChinese ? '消息长度估算' : 'Estimated')
						: '—',
		},
	];
	const accessibleLabel = percent === undefined
		? `${isChinese ? '上下文占用' : 'Context used'}: ${rows[0].value}`
		: `${isChinese ? '上下文占用' : 'Context used'}: ${rows[0].value} (${percent}%)`;

	return (
		<>
			<span
				ref={anchorRef}
				className={`inline-flex items-center justify-center shrink-0 cursor-default outline-none rounded-full text-void-fg-3 hover:text-void-fg-2 focus-visible:ring-1 focus-visible:ring-[var(--vscode-focusBorder)] transition-colors ${className ?? ''}`}
				style={{ width: RING_SIZE + 4, height: RING_SIZE + 4 }}
				role='img'
				aria-label={`${accessibleLabel}. ${isChinese ? '悬浮或点击查看详情。' : 'Hover or click for details.'}`}
				tabIndex={0}
				onMouseEnter={cancelHide}
				onMouseLeave={scheduleHide}
				onFocus={cancelHide}
				onBlur={scheduleHide}
				onClick={() => (open ? setOpen(false) : cancelHide())}
				onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}
			>
				<svg
					width={RING_SIZE}
					height={RING_SIZE}
					viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
					aria-hidden='true'
					focusable='false'
				>
					<circle
						cx={RING_SIZE / 2}
						cy={RING_SIZE / 2}
						r={RING_RADIUS}
						fill='none'
						stroke='currentColor'
						strokeOpacity={0.3}
						strokeWidth={RING_STROKE}
					/>
					{fraction > 0 && (
						<circle
							cx={RING_SIZE / 2}
							cy={RING_SIZE / 2}
							r={RING_RADIUS}
							fill='none'
							stroke={strokeColor}
							strokeWidth={RING_STROKE}
							strokeLinecap='round'
							strokeDasharray={RING_CIRCUMFERENCE}
							strokeDashoffset={dashOffset}
							transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
						/>
					)}
				</svg>
			</span>
			{open && portalHost && panelPos && createPortal(
				<div
					role='status'
					onMouseEnter={cancelHide}
					onMouseLeave={scheduleHide}
					style={{
						// Inline styles on purpose: the portal lives outside the scoped Tailwind
						// stylesheet, so utility classes would not apply.
						position: 'fixed',
						right: panelPos.right,
						bottom: panelPos.bottom,
						width: PANEL_WIDTH,
						zIndex: 999999,
						boxSizing: 'border-box',
						padding: '10px 12px',
						borderRadius: 8,
						border: '1px solid var(--void-border-3, var(--vscode-editorWidget-border, rgba(128,128,128,.45)))',
						background: 'var(--void-bg-3, var(--vscode-editorWidget-background, #1e1e1e))',
						color: 'var(--void-fg-1, var(--vscode-foreground, #ccc))',
						boxShadow: '0 8px 24px rgba(0,0,0,.35)',
						fontSize: 11,
						lineHeight: '16px',
						pointerEvents: 'auto',
					}}
				>
					{rows.map((row, index) => (
						<div
							key={row.label}
							style={{
								display: 'flex',
								alignItems: 'baseline',
								justifyContent: 'space-between',
								gap: 12,
								paddingTop: index === 3 ? 6 : 0,
								marginTop: index === 3 ? 6 : 0,
								borderTop: index === 3 ? '1px solid var(--void-border-3, rgba(128,128,128,.3))' : 'none',
							}}
						>
							<span style={{ color: 'var(--void-fg-3, var(--vscode-descriptionForeground, #999))' }}>{row.label}</span>
							<span style={{ fontVariantNumeric: 'tabular-nums', textAlign: 'right', whiteSpace: 'nowrap' }}>{row.value}</span>
						</div>
					))}
				</div>,
				portalHost,
			)}
		</>
	);
};

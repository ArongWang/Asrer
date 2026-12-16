/*---------------------------------------------------------------------------------------------
 *  Copyright 2025 Glass Devtools, Inc. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------------*/

import React from 'react';
import { FeatureName } from '../../../../../../common/orbitSettingsTypes.js';
import { StagingSelectionItem } from '../../../../../../common/chatThreadServiceTypes.js';
import { ModelDropdown } from '../../../orbit-settings-tsx/ModelDropdown.js';
import { IconX } from '../icons/IconX.js';
import { ButtonStop } from '../buttons/ButtonStop.js';
import { ButtonSubmit } from '../buttons/ButtonSubmit.js';
import { ChatModeDropdown } from './ChatModeDropdown.js';
import { ReasoningEffortDropdown } from './ReasoningEffortDropdown.js';
import { ContextUsageIndicator } from './ContextUsageIndicator.js';
import { SelectedFiles } from '../files/SelectedFiles.js';

interface VoidChatAreaProps {
	// Required
	children: React.ReactNode; // This will be the input component

	// Form controls
	onSubmit: () => void;
	onAbort: () => void;
	isStreaming: boolean;
	isDisabled?: boolean;
	hasMessageToSubmit?: boolean;
	divRef?: React.RefObject<HTMLDivElement | null>;

	// UI customization
	className?: string;
	showModelDropdown?: boolean;
	showSelections?: boolean;
	showProspectiveSelections?: boolean;
	loadingIcon?: React.ReactNode;

	selections?: StagingSelectionItem[]
	setSelections?: (s: StagingSelectionItem[]) => void
	// selections?: any[];
	// onSelectionsChange?: (selections: any[]) => void;

	onClickAnywhere?: () => void;
	// Optional close button
	onClose?: () => void;
	// Browser action, available for local chat threads
	browserButton?: React.ReactNode;
	// Drag and drop handlers for images
	onDragEnter?: (e: React.DragEvent) => void;
	onDragOver?: (e: React.DragEvent) => void;
	onDragLeave?: (e: React.DragEvent) => void;
	onDrop?: (e: React.DragEvent) => void;
	isDragOver?: boolean;

	featureName: FeatureName;
	// Thread whose live context usage / output speed feeds the composer's context ring.
	threadId?: string;
}

export const VoidChatArea: React.FC<VoidChatAreaProps> = ({
	children,
	onSubmit,
	onAbort,
	onClose,
	onClickAnywhere,
	divRef,
	isStreaming = false,
	isDisabled = false,
	hasMessageToSubmit = false,
	className = '',
	showModelDropdown = true,
	showSelections = false,
	showProspectiveSelections = false,
	selections,
	setSelections,
	featureName,
	threadId,
	loadingIcon,
	browserButton,
	onDragEnter,
	onDragOver,
	onDragLeave,
	onDrop,
	isDragOver = false,
}) => {
	return (
		<div
			ref={divRef}
			className={`
				@@void-chat-area
				flex flex-col p-2 relative text-left shrink-0
				rounded-md
				bg-[var(--void-chat-input-bg,var(--vscode-input-background))]
				text-[var(--vscode-input-foreground)]
				transition-all duration-200
				border ${isDragOver ? 'border-void-border-1 border-2 border-dashed bg-void-bg-2-alt/50 ring-2 ring-void-border-1/30' : 'border-[var(--void-sidebar-surface-border)]'} hover:border-[var(--void-sidebar-surface-border-hover)]
				max-h-[25vh] overflow-hidden
				${className}
			`}
			onClick={(e) => {
				onClickAnywhere?.()
			}}
			onDragEnter={onDragEnter}
			onDragOver={onDragOver}
			onDragLeave={onDragLeave}
			onDrop={onDrop}
		>
			{/* Scrollable content */}
			<div className="flex flex-col gap-2 min-h-0 overflow-y-auto pr-1 grow">
				{/* Selections section */}
				{showSelections && selections && setSelections && (
					<SelectedFiles
						type='staging'
						selections={selections}
						setSelections={setSelections}
						showProspectiveSelections={showProspectiveSelections}
					/>
				)}
				{/* Input section */}
				<div className="relative w-full">
					{children}
					{/* Close button (X) if onClose is provided */}
					{onClose && (
						<button
							type="button"
							className='absolute -top-1 -right-1 cursor-pointer z-10 p-0.5 hover:bg-white/10 rounded transition-colors'
							onClick={onClose}
							aria-label="Close"
						>
							<IconX
								size={12}
								className="stroke-[2] opacity-80 text-void-fg-3 hover:brightness-95"
							/>
						</button>
					)}
				</div>
			</div>
			{/* Keep actions visible while the editor scrolls or the model name shrinks. */}
			<div className='@@void-composer-controls-row flex items-center justify-between gap-1 shrink-0 pt-2'>
				{showModelDropdown && (
					<div className='@@void-composer-controls flex items-center gap-1 min-w-0 whitespace-nowrap'>
						{featureName === 'Chat' && (
							<ChatModeDropdown className='@@void-composer-mode text-xs rounded-full bg-[var(--void-pill-card-bg)] hover:bg-[var(--void-pill-card-bg-hover)]' />
						)}
						<ModelDropdown
							featureName={featureName}
							className='@@void-composer-model text-root'
						/>
						<ReasoningEffortDropdown
							featureName={featureName}
							className='@@void-composer-effort text-xs'
						/>
					</div>
				)}
				<div className='@@void-composer-actions flex items-center gap-1 shrink-0 ml-auto'>
					{showModelDropdown && threadId && (
						<span className='@@void-composer-context inline-flex items-center justify-center'>
							<ContextUsageIndicator featureName={featureName} threadId={threadId} />
						</span>
					)}
					{browserButton}
					{isStreaming && loadingIcon}
					{isStreaming ? (
						<>
							<ButtonStop onClick={onAbort} />
							{hasMessageToSubmit && <ButtonSubmit
								onClick={onSubmit}
								disabled={isDisabled}
								tooltip='Send message — adds it to the queue'
							/>}
						</>
					) : (
						<ButtonSubmit
							onClick={onSubmit}
							disabled={isDisabled}
						/>
					)}
				</div>
			</div>
		</div>
	);
};

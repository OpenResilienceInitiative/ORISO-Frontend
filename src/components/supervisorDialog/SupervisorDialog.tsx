import * as React from 'react';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { OrisoPersonSelect } from '../form/OrisoPersonSelect';
import { FilterChip } from '../displayFilter/FilterChip';
import type { AvatarChoice } from '../../utils/avatarChoice';
import { OrisoTextarea } from '../form/OrisoTextarea';
import { OrisoTextField } from '../form/OrisoTextField';
import { ReactComponent as SupervisionIcon } from '../../resources/img/icons/supervision_nocirc_400_24px.svg';
import { ReactComponent as HandoverIcon } from '../../resources/img/icons/case_handover_200_24px.svg';
// The reason chips are FilterChips. Their look ships with the list styles,
// which sit in another lazy chunk; load them here so the dialog never shows
// bare buttons (seen in Storybook, 1 Dec 2026).
import '../sessionsList/sessionsList.styles.scss';
import '../displayFilter/displayFilter.styles.scss';
import './supervisorDialog.styles.scss';

export type SupervisorDialogMode = 'add' | 'change' | 'handover';

export interface SupervisorDialogReason {
	code: string;
	label: string;
	disabled?: boolean;
	hint?: string;
}

export interface SupervisorDialogPerson {
	id: string;
	name: string;
	/** Second line in the picker: username, counselling centre or role. */
	detail?: string;
	/** Searched but not shown, e.g. the e-mail address. */
	keywords?: string[];
	avatar?: {
		userId?: string;
		username?: string;
		choice?: AvatarChoice | null;
	};
}

export interface SupervisorDialogCopy {
	title: Record<SupervisorDialogMode, string>;
	description: Record<SupervisorDialogMode, string>;
	currentHeading: string;
	noneYet: string;
	personLabel: Record<SupervisorDialogMode, string>;
	reasonLabel: Record<SupervisorDialogMode, string>;
	reasonPlaceholder: string;
	reasonError: string;
	reasonEmptyOption: string;
	explanation: Record<SupervisorDialogMode, string>;
	handoverPending: string;
	confirm: Record<SupervisorDialogMode, string>;
	cancel: string;
	close: string;
	emptyOption: string;
}

export interface SupervisorDialogProps {
	'mode': SupervisorDialogMode;
	'copy': SupervisorDialogCopy;
	'current'?: SupervisorDialogPerson[];
	'candidates': SupervisorDialogPerson[];
	/** #2783: says why the person list is empty, instead of an empty list. */
	'emptyHint'?: string;
	'reasons'?: SupervisorDialogReason[];
	'selectedId'?: string;
	'reason'?: string;
	'reasonRequired'?: boolean;
	'explanationField'?: {
		label: string;
		value: string;
		required: boolean;
		onChange: (value: string) => void;
	};
	'busy'?: boolean;
	/** Shown inside the dialog: a page-level alert would sit behind the modal. */
	'error'?: string;
	'onSelect': (id: string) => void;
	'onReasonChange': (reason: string) => void;
	'onConfirm': () => void;
	'onClose': () => void;
	'reachableOutside'?: HTMLElement | null;
	'data-testid'?: string;
}

export const SupervisorDialog = ({
	mode,
	copy,
	current = [],
	candidates,
	emptyHint,
	reasons = [],
	selectedId = '',
	reason = '',
	reasonRequired = true,
	explanationField,
	busy = false,
	error,
	onSelect,
	onReasonChange,
	onConfirm,
	onClose,
	reachableOutside,
	'data-testid': testId = 'supervisor-dialog'
}: SupervisorDialogProps) => {
	const missingReason = reasonRequired && !reason.trim();
	const field = mode === 'handover' && reason ? explanationField : undefined;
	const missingExplanation = field?.required && !field.value.trim();
	const canConfirm =
		Boolean(selectedId) && !missingReason && !missingExplanation && !busy;
	const [showReasonError, setShowReasonError] = React.useState(false);
	const selectedReason = reasons.find((entry) => entry.code === reason);

	return (
		<M3Dialog
			title={copy.title[mode]}
			description={copy.description[mode]}
			icon={
				mode === 'handover' ? (
					<HandoverIcon aria-hidden="true" focusable="false" />
				) : (
					<SupervisionIcon aria-hidden="true" focusable="false" />
				)
			}
			onClose={onClose}
			reachableOutside={reachableOutside}
			closeLabel={copy.close}
			data-testid={testId}
			className="supervisorDialog"
			actions={[
				{
					label: copy.cancel,
					onClick: onClose,
					testId: `${testId}-cancel`
				},
				{
					label: copy.confirm[mode],
					onClick: () => {
						if (missingReason) {
							setShowReasonError(true);
							return;
						}
						onConfirm();
					},
					primary: true,
					disabled: !canConfirm,
					testId: `${testId}-confirm`
				}
			]}
		>
			<p
				className="supervisorDialog__explanation"
				data-testid={`${testId}-explanation`}
			>
				{copy.explanation[mode]}
			</p>
			{error && (
				<p
					className="supervisorDialog__error"
					role="alert"
					data-testid={`${testId}-error`}
				>
					{error}
				</p>
			)}

			{mode !== 'handover' && (
				<section className="supervisorDialog__section">
					<h3 className="supervisorDialog__heading">
						{copy.currentHeading}
					</h3>
					{current.length === 0 ? (
						<p className="supervisorDialog__empty">
							{copy.noneYet}
						</p>
					) : (
						<ul className="supervisorDialog__people">
							{current.map((person) => (
								<li
									key={person.id}
									className="supervisorDialog__person"
								>
									<span className="supervisorDialog__personName">
										{person.name}
									</span>
									{person.detail && (
										<span className="supervisorDialog__personDetail">
											{person.detail}
										</span>
									)}
								</li>
							))}
						</ul>
					)}
				</section>
			)}

			<section className="supervisorDialog__section">
				<OrisoPersonSelect
					label={copy.personLabel[mode]}
					value={selectedId}
					options={candidates.map((person) => ({
						id: person.id,
						name: person.name,
						secondary: person.detail,
						keywords: person.keywords,
						avatar: person.avatar
					}))}
					onChange={onSelect}
					{...(emptyHint && candidates.length === 0
						? { helperText: emptyHint, noOptionsText: emptyHint }
						: {})}
					data-testid={`${testId}-person`}
				/>
			</section>

			<section className="supervisorDialog__section">
				{mode === 'handover' ? (
					<fieldset
						className="supervisorDialog__reasons"
						aria-describedby={
							showReasonError && missingReason
								? `${testId}-reason-error`
								: undefined
						}
						data-testid={`${testId}-reason`}
					>
						<legend className="supervisorDialog__reasonLabel">
							{copy.reasonLabel[mode]}
						</legend>
						<div className="supervisorDialog__reasonChips">
							{reasons.map((entry) => (
								<FilterChip
									key={entry.code}
									view="text"
									label={entry.label}
									active={reason === entry.code}
									disabled={entry.disabled}
									onClick={() => {
										setShowReasonError(false);
										onReasonChange(
											reason === entry.code
												? ''
												: entry.code
										);
									}}
									data-cy={`${testId}-reason-${entry.code}`}
								/>
							))}
						</div>
						{selectedReason?.hint && (
							<p className="supervisorDialog__reasonHint">
								{selectedReason.hint}
							</p>
						)}
						{showReasonError && missingReason && (
							<p
								id={`${testId}-reason-error`}
								className="supervisorDialog__reasonError"
								role="alert"
							>
								{copy.reasonError}
							</p>
						)}
					</fieldset>
				) : (
					<OrisoTextField
						label={copy.reasonLabel[mode]}
						placeholder={copy.reasonPlaceholder}
						value={reason}
						multiline
						minRows={3}
						error={showReasonError && missingReason}
						helperText={
							showReasonError && missingReason
								? copy.reasonError
								: undefined
						}
						onChange={(event) => {
							setShowReasonError(false);
							onReasonChange(event.target.value);
						}}
						inputProps={{ 'data-testid': `${testId}-reason` }}
					/>
				)}
			</section>

			{field && (
				<div className="supervisorDialog__section">
					<OrisoTextarea
						label={field.label}
						value={field.value}
						required={field.required}
						disabled={busy}
						onChange={(event) => field.onChange(event.target.value)}
						minRows={3}
						fullWidth
					/>
				</div>
			)}

			{mode === 'handover' && (
				<p className="supervisorDialog__pending">
					{copy.handoverPending}
				</p>
			)}
		</M3Dialog>
	);
};

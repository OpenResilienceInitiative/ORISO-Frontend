import * as React from 'react';
import sanitizeHtml from 'sanitize-html';
import type { TooltipRenderProps } from 'react-joyride';
import { useTranslation } from 'react-i18next';
import { Button, BUTTON_TYPES } from '../button/Button';
import './productTour.styles.scss';
import { ReactComponent as CloseIcon } from '../../resources/img/icons/x.svg';
import { usePracticeActive } from '../../practice/usePracticeActive';
import { PerspectivePreviewDialog } from '../../practice/preview/PerspectivePreviewDialog';
import {
	PERSPECTIVE_SCENES,
	type PerspectiveSceneId,
	sceneList
} from '../../practice/preview/perspectiveScenes';
import PhoneIphoneOutlinedIcon from '@mui/icons-material/PhoneIphoneOutlined';
import { observePracticeCardBlockSize } from '../../practice/practiceCardBlockSize';

/**
 * Frontend-styled Joyride tooltip. Titles and contents arrive as i18n keys
 * (set by mapStepsToJoyride) and are translated here; step copy may contain
 * static markup like <br /> from the translation bundles, matching the
 * legacy intro.js rendering.
 */
export const ProductTourTooltip = ({
	index,
	size,
	isLastStep,
	step,
	controls,
	tooltipProps,
	onSkipStep
}: TooltipRenderProps & { onSkipStep?: () => void }) => {
	const { t: translate } = useTranslation();
	// In practice the tour's X is the only exit (P0 Übungen): practice
	// dialogs keep this tooltip reachable outside their focus trap.
	const isPracticing = usePracticeActive();
	// While practising, a practice dialog keeps clear of this card on narrow
	// screens; it needs the card's height for that.
	const cardRef = React.useRef<HTMLDivElement>(null);
	React.useEffect(() => {
		const card = cardRef.current;
		return isPracticing && card
			? observePracticeCardBlockSize(card)
			: undefined;
	}, [isPracticing]);

	// A self-advancing step finishes through the user's own action, so it has
	// no Next; Back and close stay. `hideBack` marks the step after an action
	// that cannot be undone.
	const showNext = !step.data?.advanceOn;
	const showBack = index > 0 && !step.data?.hideBack;
	const showSkipStep = step.data?.skipTo && onSkipStep;

	// Optional: how the other side sees this step (P0 Übungen).
	// SAFETY: `data` is the tour step's own `TourStep['data']`; its
	// `perspective` field is typed there, joyride only passes it through.
	const perspective = step.data?.perspective as
		| PerspectiveSceneId
		| readonly PerspectiveSceneId[]
		| undefined;
	const firstScene = perspective ? sceneList(perspective)[0] : undefined;
	const [showPerspective, setShowPerspective] = React.useState(false);

	const nextLabel = isLastStep
		? translate('walkthrough.step.done')
		: translate('walkthrough.step.next');

	return (
		<div
			ref={cardRef}
			className="productTourTooltip"
			role="alertdialog"
			aria-label={translate(String(step.title))}
			{...tooltipProps}
			data-practice-controls={isPracticing ? '' : undefined}
			aria-modal={
				showNext && !step.disableFocusTrap
					? tooltipProps['aria-modal']
					: undefined
			}
		>
			<div className="productTourTooltip__header">
				<h2 className="productTourTooltip__title">
					{translate(String(step.title))}
				</h2>
				<button
					type="button"
					className="productTourTooltip__close"
					onClick={() => controls.skip('button_close')}
					aria-label={translate('walkthrough.close')}
				>
					<CloseIcon aria-hidden="true" focusable="false" />
				</button>
			</div>
			<div
				className="productTourTooltip__content"
				dangerouslySetInnerHTML={{
					// Step copy comes from the i18n bundles, but harden the
					// surface anyway: only inline formatting survives.
					__html: sanitizeHtml(translate(String(step.content)), {
						allowedTags: ['br', 'b', 'strong', 'i', 'em'],
						allowedAttributes: {}
					})
				}}
			/>
			{perspective && firstScene && PERSPECTIVE_SCENES[firstScene] && (
				<>
					<button
						type="button"
						className="productTourTooltip__perspective"
						onClick={() => setShowPerspective(true)}
						data-testid="tour-perspective-open"
					>
						<PhoneIphoneOutlinedIcon
							fontSize="small"
							aria-hidden="true"
						/>
						{translate(
							`practice.preview.heading.${PERSPECTIVE_SCENES[firstScene].perspective}`
						)}
					</button>
					<PerspectivePreviewDialog
						open={showPerspective}
						scene={perspective}
						onClose={() => setShowPerspective(false)}
						// Practice: the step's X (the way out) stays
						// reachable by keyboard while the preview is open.
						reachableOutside={
							showPerspective
								? document.querySelector<HTMLElement>(
										'[data-practice-controls]'
									)
								: null
						}
					/>
				</>
			)}
			{(showBack || showNext || showSkipStep) && (
				<div className="productTourTooltip__actions">
					{showBack && (
						<Button
							item={{
								label: translate('walkthrough.step.prev'),
								type: BUTTON_TYPES.SECONDARY
							}}
							buttonHandle={() => controls.prev()}
							className="productTourTooltip__back"
						/>
					)}
					{showSkipStep && (
						<Button
							item={{
								label: translate('walkthrough.step.skipStep'),
								type: BUTTON_TYPES.SECONDARY
							}}
							buttonHandle={onSkipStep}
						/>
					)}
					{showNext && (
						<Button
							item={{
								label: nextLabel,
								type: BUTTON_TYPES.PRIMARY
							}}
							buttonHandle={() => controls.next()}
							className="productTourTooltip__next"
						/>
					)}
				</div>
			)}
			<div className="productTourTooltip__footer">
				<span
					className="productTourTooltip__progress"
					aria-live="polite"
				>
					{`${translate('walkthrough.step.step')} ${index + 1} ${translate(
						'walkthrough.step.of'
					)} ${size}`}
				</span>
				<div className="productTourTooltip__bullets" aria-hidden="true">
					{Array.from({ length: size }, (_, bulletIndex) => (
						<span
							key={bulletIndex}
							className={
								bulletIndex === index
									? 'productTourTooltip__bullet productTourTooltip__bullet--active'
									: 'productTourTooltip__bullet'
							}
						/>
					))}
				</div>
			</div>
		</div>
	);
};

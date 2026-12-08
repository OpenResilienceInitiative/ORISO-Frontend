import * as React from 'react';
import { useMemo } from 'react';
import { Box, Collapse, Typography } from '@mui/material';
import CenterFocusStrongRoundedIcon from '@mui/icons-material/CenterFocusStrongRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import HowToRegRoundedIcon from '@mui/icons-material/HowToRegRounded';
import ChatBubbleRoundedIcon from '@mui/icons-material/ChatBubbleRounded';
import CakeRoundedIcon from '@mui/icons-material/CakeRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import QuizRoundedIcon from '@mui/icons-material/QuizRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import { SvgIconComponent } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { IconStepper } from '../../stepper/molecules/IconStepper';
import { CompactStepRow } from '../../stepper/molecules/CompactStepRow';
import { stepperColors } from '../../stepper/stepperDesign';
import { transitionMotion } from '../../transition/transitionMotion';
import { useReducedMotion } from '../../transition/useReducedMotion';
import {
	RegistrationSelectionChip,
	RegistrationSelectionChips
} from '../selectionChips/RegistrationSelectionChips';

const CANONICAL_STEPS: {
	name: string;
	labelKey: string;
	Icon: SvgIconComponent;
}[] = [
	{
		name: 'topic-selection',
		labelKey: 'registration.md3.stepNames.focus',
		Icon: CenterFocusStrongRoundedIcon
	},
	{
		name: 'zipcode',
		labelKey: 'registration.md3.stepNames.postcode',
		Icon: PlaceRoundedIcon
	},
	{
		name: 'agency-selection',
		labelKey: 'registration.md3.stepNames.agency',
		Icon: ApartmentRoundedIcon
	},
	{
		name: 'age',
		labelKey: 'registration.age.headline',
		Icon: CakeRoundedIcon
	},
	{
		name: 'state',
		labelKey: 'registration.state.headline',
		Icon: PublicRoundedIcon
	},
	{
		name: 'account-data',
		labelKey: 'registration.md3.stepNames.register',
		Icon: HowToRegRoundedIcon
	},
	{
		name: 'request',
		labelKey: 'registration.md3.stepNames.request',
		Icon: ChatBubbleRoundedIcon
	}
];

export interface RegistrationHeaderProps {
	currentStepName: string;
	visibleStepNames?: string[];
	clickableStepNames?: string[];
	onStepClick?: (stepName: string) => void;
	/** Picks so far. Rendered in the header on mobile only. */
	chips?: RegistrationSelectionChip[];
	/**
	 * Break out of the page column so the header spans the full viewport, the
	 * way it does on the real registration page. Storybook turns this off, so
	 * the header stays inside its preview frame.
	 */
	fullBleed?: boolean;
	/**
	 * `auto` (default) picks the presentation from the viewport: compact row
	 * below `sm`, icon stepper from `sm` up. `compact` / `stepper` force one,
	 * which is what Storybook and the unit tests need — MUI breakpoints follow
	 * the browser viewport, not the frame a story is rendered into.
	 */
	layout?: 'auto' | 'compact' | 'stepper';
	/**
	 * Every step is done (the account is being created): the stepper shows the
	 * finished state instead of an active step.
	 */
	completed?: boolean;
	/**
	 * Fold the header away. The band stays mounted — it is the same element
	 * before and after — and only its height gives way, so what sits below
	 * moves up instead of jumping.
	 */
	collapsed?: boolean;
	/**
	 * Steps of a journey's check-in that are not platform steps (questions, ratings): their name
	 * and the label to show (ORISO-Frontend#2333). They take their place from `visibleStepNames`.
	 */
	customSteps?: { name: string; label: string; kind?: CustomStepKind }[];
}

/** What a journey step asks for; each kind has its own icon in the stepper (Frank, 2026-11-20). */
export type CustomStepKind = 'question' | 'rating' | 'panel';

const CUSTOM_STEP_ICON: Record<CustomStepKind, SvgIconComponent> = {
	question: QuizRoundedIcon,
	rating: StarRoundedIcon,
	panel: InfoRoundedIcon
};

/** Above this many steps the desktop stepper scrolls sideways, with arrows over its edges. */
export const MAX_VISIBLE_STEPS = 5;

/**
 * Sticky registration header.
 *
 * Mobile (`xs`): a 40 pt progress row plus, when something is picked, a 38 pt
 * chip row — 78 pt total against the ~150 pt the icon stepper used to eat out
 * of a 784 pt screen. The chips move up here from the footer, which is why the
 * "AUSGEWÄHLT" bar is gone below.
 *
 * Desktop (`sm` and up): the icon stepper stays — there is room for it and it
 * is the surface the counsellors already know. What changed is the dead space
 * around it and the doubled rule underneath: one divider, default outline tone.
 */
export const RegistrationHeader = ({
	currentStepName,
	visibleStepNames,
	clickableStepNames = [],
	onStepClick,
	chips = [],
	fullBleed = true,
	layout = 'auto',
	completed = false,
	collapsed = false,
	customSteps = []
}: RegistrationHeaderProps) => {
	const { t } = useTranslation();
	const reducedMotion = useReducedMotion();

	const visibleSteps = useMemo(() => {
		if (!visibleStepNames?.length) {
			return CANONICAL_STEPS;
		}
		// The caller's order wins: a journey places its own steps between the platform's.
		return visibleStepNames.flatMap((name) => {
			const canonical = CANONICAL_STEPS.find(
				(step) => step.name === name
			);
			const custom = customSteps.find((step) => step.name === name);
			if (canonical) {
				return [
					custom ? { ...canonical, label: custom.label } : canonical
				];
			}
			// The label is the editor's text already: never a translation key.
			return custom
				? [
						{
							name,
							labelKey: '',
							label: custom.label,
							Icon: CUSTOM_STEP_ICON[custom.kind ?? 'question']
						}
					]
				: [];
		});
	}, [visibleStepNames, customSteps]);

	const steps = useMemo(
		() =>
			visibleSteps.map((step) => ({
				name: step.name,
				label: ('label' in step && step.label
					? step.label
					: t(step.labelKey)) as string,
				icon: <step.Icon />
			})),
		[visibleSteps, t]
	);

	const currentIndex = Math.max(
		steps.findIndex(({ name }) => name === currentStepName),
		0
	);

	const compactDisplay =
		layout === 'compact'
			? 'block'
			: layout === 'stepper'
				? 'none'
				: { xs: 'block', sm: 'none' };
	const stepperDisplay =
		layout === 'stepper'
			? 'block'
			: layout === 'compact'
				? 'none'
				: { xs: 'none', sm: 'block' };

	return (
		<Box
			className="registrationStepperSticky"
			data-cy="registration-header"
			sx={{
				position: fullBleed ? 'sticky' : 'relative',
				// The 72px offset exists to tuck the band under the in-flow
				// sticky header row — and that row only renders from `lg` up
				// (StageLayout hides it below $fromXLarge). Everywhere below
				// lg nothing sits above the band, so it pins flush at 0;
				// offsetting it there left a 72px gap that list rows scrolled
				// through (the sliced-content screenshot). This theme's `md`
				// is 600px, not MUI's 900 — which is how the gap covered the
				// whole 600–1199 range.
				top: fullBleed ? { xs: 0, lg: '72px' } : undefined,
				zIndex: 68,
				boxSizing: 'border-box',
				// Follow the registration column (60vw on desktop) rather than
				// breaking out with 100vw: that width counts the classic scrollbar,
				// so pairing it with a centering margin pushed the whole document
				// sideways (#1174). The band still pads itself: it spans the whole
				// column, and #1174 zeroed that column's padding — the px it dropped
				// here could not be missed on pre-dev, where this component is not
				// wired in and renders nowhere.
				width: '100%',
				maxWidth: '100%',
				px: { xs: 2, sm: 3, lg: 4 },
				// Opaque, token-true surface: rows scrolling underneath must not
				// shine through a header. Same token the StageLayout header row
				// paints with, so the two read as one surface. This is the point of
				// #1167 and #1174 never meant to touch it — the translucent
				// rgba/backdrop-filter pair it still carried is the old value.
				backgroundColor: 'var(--m3-background, #fff)'
			}}
		>
			<Collapse
				in={!collapsed}
				timeout={reducedMotion ? 0 : transitionMotion.stepMs}
			>
				<Box
					sx={{
						// One rule, default outline tone. The previous header
						// stacked a border plus a margin band below it, which
						// read as two lines with dead space between them.
						// The band's own padding and rule sit inside the fold so
						// a collapsed header leaves nothing behind.
						borderBottom: `1px solid ${stepperColors.outline}`,
						// No bottom margin: the gap to the step content belongs
						// to the page, not to the header (#1179).
						pt:
							layout === 'compact'
								? 0
								: layout === 'stepper'
									? 1.5
									: { xs: 0, sm: 1.5 },
						pb:
							layout === 'compact'
								? 0
								: layout === 'stepper'
									? 1.5
									: { xs: 0, sm: 1.5 }
					}}
				>
					{/* Mobile: compact row + chips */}
					<Box
						sx={{
							display: compactDisplay,
							width: '100%',
							maxWidth: '780px',
							mx: 'auto'
						}}
					>
						<CompactStepRow
							current={
								completed ? steps.length : currentIndex + 1
							}
							total={steps.length}
							label={
								steps[
									completed ? steps.length - 1 : currentIndex
								]?.label ?? ''
							}
						/>
						{chips.length > 0 && (
							<Box
								sx={{
									borderTop: `1px solid ${stepperColors.surfaceContainer}`
								}}
							>
								<RegistrationSelectionChips
									chips={chips}
									placement="header"
									// Not shown in the row; it gives each chip
									// its context for screen readers.
									selectedPrefix={t(
										'registration.selectedLabel'
									)}
									emptyLabel=""
								/>
							</Box>
						)}
					</Box>

					{/* Desktop: the icon stepper */}
					<Box
						sx={{
							display: stepperDisplay,
							width: '100%',
							maxWidth: '780px',
							mx: 'auto'
						}}
					>
						<Typography
							sx={{
								fontSize: 12,
								fontWeight: 700,
								letterSpacing: 1.2,
								textTransform: 'uppercase',
								color: stepperColors.onSurfaceVariant,
								mb: 0.75
							}}
						>
							{t('registration.headline')}
						</Typography>
						<IconStepper
							steps={steps}
							currentStepName={currentStepName}
							clickableStepNames={clickableStepNames}
							onStepClick={onStepClick}
							completed={completed}
							ariaLabel={t('registration.headline')}
							stateLabel={(state) =>
								t(`registration.stepState.${state}`)
							}
							maxVisible={MAX_VISIBLE_STEPS}
							scrollLabels={{
								back: t('registration.stepScroll.back'),
								forward: t('registration.stepScroll.forward')
							}}
						/>
					</Box>
				</Box>
			</Collapse>
		</Box>
	);
};

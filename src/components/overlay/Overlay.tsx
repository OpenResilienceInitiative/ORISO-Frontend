import * as React from 'react';
import { v4 as uuid } from 'uuid';
import { useContext, useEffect, useState, FC } from 'react';
import { createPortal } from 'react-dom';
import { ButtonItem, Button } from '../button/Button';
import { Text } from '../text/Text';
import { Headline, HeadlineLevel } from '../headline/Headline';
import { ReactComponent as XIcon } from '../../resources/img/icons/x.svg';
import clsx from 'clsx';
import FocusTrap from 'focus-trap-react';
import './overlay.styles';
import { useTranslation } from 'react-i18next';
import { ModalContext } from '../../globalState/context/ModalContext';
import { OVERLAY_TYPES } from '../../globalState/interfaces/AppConfig/OverlaysConfigInterface';
import { LoadingIndicator } from '../loadingIndicator/LoadingIndicator';
import {
	shouldActivateOverlayFocusTrap,
	useForeignModalFocusRelease,
	useForeignMuiModalOpen
} from './useForeignMuiModalOpen';
import { useFloatingSnackbarPresence } from '../m3Snackbar/M3Snackbar';
import { subscribeToTourEvent } from '../productTour/tourEvents';
import { PRACTICE_TOUR_EVENTS } from '../../practice/practiceTourEvents';

export const OVERLAY_FUNCTIONS = {
	CLOSE: 'CLOSE',
	CLOSE_SUCCESS: 'CLOSE_SUCCESS',
	REDIRECT: 'REDIRECT',
	REDIRECT_WITH_BLUR: 'REDIRECT_WITH_BLUR',
	REDIRECT_TO_URL: 'REDIRECT_TO_URL',
	LOGOUT: 'LOGOUT',
	DEACTIVATE_ABSENCE: 'DEACTIVATE_ABSENCE',
	COPY_LINK: 'COPY_LINK',
	STOP_GROUP_CHAT: 'STOP_GROUP_CHAT',
	LEAVE_GROUP_CHAT: 'LEAVE_GROUP_CHAT',
	DELETE_ACCOUNT: 'DELETE_ACCOUNT',
	DELETE_EMAIL: 'DELETE_EMAIL',
	NEXT_STEP: 'NEXT_STEP',
	PREV_STEP: 'PREV_STEP',
	DELETE_SESSION: 'DELETE_SESSION',
	ARCHIVE: 'ARCHIVE',
	CONFIRM_EDIT: 'CONFIRM_EDIT',
	ASSIGN: 'ASSIGN',
	REASSIGN: 'REASSIGN',
	FINISH_ANONYMOUS_CHAT: 'FINISH_ANONYMOUS_CHAT'
};

export const OVERLAY_RESET_TIME = 10000;

export interface OverlayItem {
	buttonSet?: ButtonItem[];
	copy?: string;
	headline?: string;
	headlineStyleLevel?: HeadlineLevel;
	illustrationBackground?: 'error' | 'neutral' | 'info' | 'large';
	illustrationStyle?: 'small' | 'large';
	nestedComponent?: React.ReactNode;
	svg?: React.FunctionComponent<
		React.SVGProps<SVGSVGElement> & { title?: string }
	>;
	handleNextStep?: (callback: Function) => void;
	handleOverlay?: Function;
	showCloseButton?: boolean;
	step?: {
		icon: React.FunctionComponent<
			React.SVGProps<SVGSVGElement> & { title?: string }
		>;
		label: string;
	};
}

type OverlayProps = {
	className?: string;
	item?: OverlayItem;
	handleOverlay?: Function;
	handleOverlayClose?: Function;
	items?: OverlayItem[];
	showHeadlinePrefix?: boolean;
	name?: OVERLAY_TYPES;
	forceActiveFocusTrap?: boolean;
	loading?: boolean;
	/** Let the learner use the tour controls while this confirmation is open. */
	onPracticeStepSkip?: () => void;
};

export const Overlay: FC<OverlayProps> = ({ name, ...overlayProps }) => {
	const overlay = document.getElementById('overlay');
	const { overlays, addOverlay, removeOverlay } = useContext(ModalContext);
	const [unique, setUnique] = useState(null);

	useEffect(() => {
		const unique = uuid();

		addOverlay({
			id: unique,
			name: name
		});
		setUnique(unique);

		return () => {
			removeOverlay(unique);
		};
	}, [addOverlay, name, removeOverlay]);

	if (
		!unique ||
		overlays.findIndex((overlay) => overlay.id === unique) !== 0
	) {
		return null;
	}

	return (
		overlay && createPortal(<OverlayContent {...overlayProps} />, overlay)
	);
};

const OverlayContent: FC<Omit<OverlayProps, 'name'>> = (props) => {
	const { t: translate } = useTranslation();
	// A standing notice would sit above the dialog and swallow clicks on its buttons.
	useFloatingSnackbarPresence(true);
	const [activeStep, setActiveStep] = useState<number>(0);
	const [container, setContainer] = useState<HTMLDivElement | null>(null);
	const { onPracticeStepSkip } = props;
	const practiceControls = onPracticeStepSkip
		? document.querySelector<HTMLElement>('[data-practice-controls]')
		: null;
	const practiceScope =
		practiceControls && container
			? [container, practiceControls]
			: undefined;
	// Derived during render: a copy synced by an effect showed the previous
	// item for one commit after every change (e.g. a late error alert).
	const activeOverlay: OverlayItem = props.item ?? props.items[activeStep];
	const foreignModalOpen = useForeignMuiModalOpen();
	const { trapOptions: foreignModalTrapOptions, containerRef } =
		useForeignModalFocusRelease(foreignModalOpen);

	useEffect(() => {
		if (!practiceControls || !onPracticeStepSkip) return undefined;
		return subscribeToTourEvent(
			PRACTICE_TOUR_EVENTS.stepSkipped,
			onPracticeStepSkip
		);
	}, [onPracticeStepSkip, practiceControls]);

	useEffect(() => {
		document.querySelector('.app')?.classList.add('app--blur');

		return () => {
			document.querySelector('.app')?.classList.remove('app--blur');
		};
	}, []);

	const handleButtonClick = (
		buttonFunction: string,
		buttonArgs?: { [key: string]: any }
	) => {
		if (buttonFunction === OVERLAY_FUNCTIONS.NEXT_STEP) {
			if (activeOverlay.handleNextStep) {
				activeOverlay.handleNextStep(() => {
					setActiveStep(activeStep + 1);
				});
			} else {
				setActiveStep(activeStep + 1);
			}
		} else if (buttonFunction === OVERLAY_FUNCTIONS.PREV_STEP) {
			setActiveStep(activeStep - 1);
		} else if (props.item && props.handleOverlay) {
			props.handleOverlay(buttonFunction, buttonArgs);
		} else if (activeOverlay.handleOverlay) {
			activeOverlay.handleOverlay(buttonFunction, buttonArgs);
		}
	};

	const getOverlayHeadline = () => {
		if (props.items?.some((item) => item.step)) {
			return `
				<span class="overlay__stepHeadline">
					${
						props.showHeadlinePrefix ? (
							<span className="overlay__stepHeadline--prefix">
								${activeStep + 1}$
								{translate('overlay.step.headline.prefix')}
							</span>
						) : (
							''
						)
					}
					${translate(activeOverlay.headline)}
				</span>
				`;
		} else return translate(activeOverlay.headline);
	};

	const Illustration = activeOverlay.svg;
	return (
		<FocusTrap
			// The confirmation can become a loading or success overlay. Start
			// a fresh trap as its focus scope returns to just the overlay.
			key={practiceControls ? 'practice' : 'overlay'}
			containerElements={practiceScope}
			focusTrapOptions={{
				...foreignModalTrapOptions,
				allowOutsideClick: true,
				// During loading the action buttons leave the DOM.
				fallbackFocus: '#overlay .overlay__wrapper'
			}}
			active={shouldActivateOverlayFocusTrap(
				Boolean(
					props.forceActiveFocusTrap ||
						activeOverlay.buttonSet?.length > 0
				),
				foreignModalOpen
			)}
		>
			<div
				className={clsx(
					props.className,
					'overlay',
					practiceControls && 'overlay--with-tour-controls',
					props.items?.length > 0 && 'overlay--stepped',
					activeOverlay.svg && 'overlay--illustration'
				)}
			>
				{/* The ref sits inside the trapped element, not on FocusTrap's
				    direct child: focus-trap-react reads `child.ref`, which React 19
				    reports as a console error. */}
				<div
					ref={(el) => {
						containerRef.current = el;
					}}
					className="overlay__background"
				></div>
				<div
					ref={practiceControls ? setContainer : undefined}
					tabIndex={-1}
					className={`overlay__wrapper ${
						props.loading ? 'overlay__loading' : ''
					}`.trim()}
				>
					{props.loading && <LoadingIndicator />}
					{!props.loading && (
						<div className="overlay__content">
							{props.handleOverlayClose && (
								<XIcon
									className="overlay__closeIcon"
									onClick={(e) => props.handleOverlayClose(e)}
									onKeyPress={(e) =>
										props.handleOverlayClose(e)
									}
									tabIndex={0}
									title={translate('app.close')}
									aria-label={translate('app.close')}
								/>
							)}
							{activeOverlay.showCloseButton &&
								!props.handleOverlayClose && (
									<XIcon
										className="overlay__closeIcon"
										onClick={() =>
											handleButtonClick(
												OVERLAY_FUNCTIONS.CLOSE
											)
										}
										onKeyPress={() =>
											handleButtonClick(
												OVERLAY_FUNCTIONS.CLOSE
											)
										}
										tabIndex={0}
										title={translate('app.close')}
										aria-label={translate('app.close')}
									/>
								)}
							{props.items?.some((item) => item.step) && (
								<div className="overlay__steps">
									{props.items.map((item, i) => {
										if (item.step) {
											const StepIcon = item.step?.icon;
											return (
												<div
													className={clsx(
														'overlay__step',
														{
															'overlay__step--active':
																i ===
																activeStep,
															'overlay__step--disabled':
																i > activeStep
														}
													)}
													key={i}
												>
													<div className="overlay__stepContent">
														<div className="overlay__stepIcon">
															<StepIcon
																title={
																	item.step
																		.label
																}
																aria-label={
																	item.step
																		.label
																}
															/>
														</div>
														<Text
															text={translate(
																item.step.label
															)}
															type="divider"
														/>
													</div>
												</div>
											);
										} else return null;
									})}
								</div>
							)}
							{activeOverlay.svg && (
								<div
									className={`${
										activeOverlay.illustrationStyle ===
										'large'
											? 'overlay__illustrationWrapper--large'
											: 'overlay__illustrationWrapper'
									}`}
								>
									<span
										className={`overlay__illustration ${
											activeOverlay.illustrationBackground
												? `overlay__illustration--${activeOverlay.illustrationBackground}`
												: ''
										}`}
									>
										<Illustration
											aria-hidden="true"
											focusable="false"
											title=""
										/>
									</span>
								</div>
							)}
							{activeOverlay.headline && (
								<Headline
									semanticLevel="3"
									text={getOverlayHeadline()}
									styleLevel={
										activeOverlay.headlineStyleLevel
									}
								/>
							)}
							{activeOverlay.copy && (
								<Text
									text={translate(activeOverlay.copy)}
									type="standard"
								/>
							)}
							{activeOverlay.nestedComponent && (
								<div className="overlay__nestedComponent">
									{activeOverlay.nestedComponent}
								</div>
							)}
							{activeOverlay.buttonSet &&
								activeOverlay.buttonSet.length > 0 && (
									<div className="overlay__buttons">
										{activeOverlay.buttonSet?.map(
											(item, i) => (
												<Button
													disabled={item.disabled}
													item={item}
													key={`${i}-${item.type}`}
													buttonHandle={
														handleButtonClick
													}
												/>
											)
										)}
									</div>
								)}
						</div>
					)}
				</div>
			</div>
		</FocusTrap>
	);
};

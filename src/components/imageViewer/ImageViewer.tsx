import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import clsx from 'clsx';
import { Modal } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import ZoomInRoundedIcon from '@mui/icons-material/ZoomInRounded';
import ZoomOutRoundedIcon from '@mui/icons-material/ZoomOutRounded';
import { CrossMarkIcon } from '../../resources/img/icons';
import { ReactComponent as DownloadIcon } from '../../resources/img/icons/download.svg';
import { M3DialogContainerContext } from '../m3Dialog/M3Dialog';
import { useFloatingSnackbarPresence } from '../m3Snackbar/M3Snackbar';
import './imageViewer.styles.scss';

/** Notice for an image whose borrowed source has gone away. */
export const IMAGE_VIEWER_UNAVAILABLE_KEY = 'attachments.viewer.unavailable';

export interface ImageViewerItem {
	/** Stable per image, used as React key and to find the opened image. */
	id: string;
	/**
	 * A source the browser can show as it is: an http(s) URL or an object URL
	 * the attachment already holds (decrypted Matrix media, authenticated
	 * media). The viewer only borrows it. The attachment that created an
	 * object URL revokes it when it unmounts, because its inline preview keeps
	 * showing the same URL after the viewer closes.
	 */
	src: string;
	/** Shown in the top bar and used as the image's alternative text. */
	title: string;
	/** Name the download is saved under. */
	fileName: string;
	/** Download target; without one the viewer offers no download. */
	downloadHref?: string;
	/**
	 * Slot for the upload image screening (KI-Bildprüfung, designed
	 * separately): an image the screening withholds renders as this notice
	 * instead of the picture and offers no download. The viewer never decides
	 * this itself; the caller passes the already-translated label.
	 */
	withheld?: { label: string };
}

export interface ImageViewerProps {
	open: boolean;
	/** The images that can be stepped through, in conversation order. */
	items: ImageViewerItem[];
	index: number;
	onIndexChange: (index: number) => void;
	onClose: () => void;
	/**
	 * Where focus goes when the viewer closes, usually the preview that opened
	 * it. Given explicitly because Safari does not focus a button on click,
	 * so "whatever had focus at opening" would be the page body there.
	 */
	returnFocusTo?: HTMLElement | null;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2;
/** Past this distance a downward swipe at rest closes the viewer. */
const SWIPE_CLOSE_DISTANCE = 96;
/** Past this distance a sideways swipe at rest steps to the next image. */
const SWIPE_STEP_DISTANCE = 64;
/** Movement below this still counts as a tap, so it may close on the scrim. */
const TAP_SLOP = 8;

interface Transform {
	scale: number;
	x: number;
	y: number;
}

const REST: Transform = { scale: 1, x: 0, y: 0 };

const stopPropagation = (event: React.SyntheticEvent) =>
	event.stopPropagation();

const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
	Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Pinch to zoom, drag to pan a zoomed image, and at rest: swipe down to
 * close, swipe sideways to step. Pointer events cover touch, pen and mouse
 * alike. Keyboard users get the same through the zoom button, the arrow keys
 * and Escape.
 */
const useImageGestures = ({
	onClose,
	onStep
}: {
	onClose: () => void;
	onStep: (direction: -1 | 1) => void;
}) => {
	const [transform, setTransformState] = useState<Transform>(REST);
	// Pointer handlers read the latest transform from here: several moves can
	// arrive before React renders, and a closure would see an old one.
	const transformRef = useRef<Transform>(REST);
	const setTransform = (next: Transform) => {
		transformRef.current = next;
		setTransformState(next);
	};
	const [dismissOffset, setDismissOffset] = useState(0);
	const pointers = useRef(new Map<number, { x: number; y: number }>());
	const gesture = useRef<{
		start: { x: number; y: number };
		from: Transform;
		pinchDistance?: number;
		/** Sticky: a pinch never ends in a swipe, even after one finger lifts. */
		wasPinch: boolean;
		moved: boolean;
		/** Pointer capture is taken only once the pointer really moves. */
		captured: boolean;
		/** The press began on the stage itself, not on the picture or a control. */
		onScrim: boolean;
	} | null>(null);
	/** What the last pointer sequence was, for the click that follows it. */
	const lastPress = useRef({ moved: false, onScrim: true });

	// Also drops a gesture still in progress: a drag begun on the previous
	// image must not move the next one.
	const reset = () => {
		pointers.current.clear();
		gesture.current = null;
		setTransform(REST);
		setDismissOffset(0);
	};

	const begin = (onScrim: boolean) => {
		const points = [...pointers.current.values()];
		const pinchDistance =
			points.length >= 2 ? distance(points[0], points[1]) : undefined;
		const previous = gesture.current;
		gesture.current = {
			start: points[0],
			from: transformRef.current,
			pinchDistance,
			wasPinch: Boolean(pinchDistance) || (previous?.wasPinch ?? false),
			moved: previous?.moved ?? false,
			captured: previous?.captured ?? false,
			onScrim: previous ? previous.onScrim : onScrim
		};
	};

	const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		// Controls on the stage (step buttons) keep their own clicks.
		if (
			event.target instanceof Element &&
			event.target.closest('button, a')
		)
			return;
		pointers.current.set(event.pointerId, {
			x: event.clientX,
			y: event.clientY
		});
		if (pointers.current.size === 1) {
			gesture.current = null;
		}
		begin(event.target === event.currentTarget);
	};

	const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
		const current = gesture.current;
		if (!pointers.current.has(event.pointerId) || !current) return;
		pointers.current.set(event.pointerId, {
			x: event.clientX,
			y: event.clientY
		});
		const { start, from, pinchDistance } = current;
		const points = [...pointers.current.values()];
		const dx = points[0].x - start.x;
		const dy = points[0].y - start.y;

		if (
			!current.moved &&
			(pinchDistance || Math.hypot(dx, dy) > TAP_SLOP)
		) {
			current.moved = true;
		}
		// Capturing on press would retarget the click of a plain tap to the
		// stage; once the pointer moves it is a gesture and capture is safe.
		if (current.moved && !current.captured) {
			current.captured = true;
			event.currentTarget.setPointerCapture?.(event.pointerId);
		}

		if (pinchDistance && points.length >= 2) {
			const scale = clamp(
				(from.scale * distance(points[0], points[1])) / pinchDistance,
				MIN_SCALE,
				MAX_SCALE
			);
			setTransform({ ...from, scale });
			return;
		}

		if (from.scale > MIN_SCALE) {
			setTransform({ ...from, x: from.x + dx, y: from.y + dy });
		} else if (!current.wasPinch && dy > 0 && Math.abs(dy) > Math.abs(dx)) {
			setDismissOffset(dy);
		}
	};

	const end = (
		event: React.PointerEvent<HTMLElement>,
		cancelled: boolean
	) => {
		const current = gesture.current;
		const last = pointers.current.get(event.pointerId);
		pointers.current.delete(event.pointerId);
		if (!current || !last) return;
		lastPress.current = { moved: current.moved, onScrim: current.onScrim };

		if (pointers.current.size > 0) {
			// One finger of a pinch lifted: carry on panning with the other.
			begin(current.onScrim);
			return;
		}
		gesture.current = null;

		if (transformRef.current.scale <= MIN_SCALE + 0.01) {
			const dx = last.x - current.start.x;
			const dy = last.y - current.start.y;
			setTransform(REST);
			setDismissOffset(0);
			if (cancelled || current.wasPinch) return;
			if (dy > SWIPE_CLOSE_DISTANCE && dy > Math.abs(dx)) {
				onClose();
			} else if (
				Math.abs(dx) > SWIPE_STEP_DISTANCE &&
				Math.abs(dx) > Math.abs(dy)
			) {
				onStep(dx < 0 ? 1 : -1);
			}
		}
	};

	const toggleZoom = () =>
		setTransform(
			transformRef.current.scale > MIN_SCALE
				? REST
				: { ...REST, scale: DOUBLE_TAP_SCALE }
		);

	return {
		transform,
		dismissOffset,
		reset,
		toggleZoom,
		isZoomed: transform.scale > MIN_SCALE,
		/**
		 * Whether a click on the stage is a tap on the scrim: the press began
		 * there too and did not move. Without pointer events (keyboard,
		 * assistive technology) there is no press to check.
		 */
		isScrimTap: () => lastPress.current.onScrim && !lastPress.current.moved,
		consumePress: () => {
			lastPress.current = { moved: false, onScrim: true };
		},
		handlers: {
			onPointerDown,
			onPointerMove,
			onPointerUp: (event: React.PointerEvent<HTMLElement>) =>
				end(event, false),
			onPointerCancel: (event: React.PointerEvent<HTMLElement>) =>
				end(event, true)
		}
	};
};

/**
 * Full-screen image viewer (lightbox) for chat attachments.
 *
 * Built on MUI's `Modal`, the same primitive under `M3Dialog`, so it gets the
 * same focus trap, Escape handling, scroll lock, hidden background for
 * assistive technology and focus return to the opening element. It is not an
 * `M3Dialog` because a lightbox has none of that dialog's anatomy (sheet,
 * hero icon, title, text buttons): the picture fills a dark scrim edge to
 * edge.
 */
export const ImageViewer = ({
	open,
	items,
	index,
	onIndexChange,
	onClose,
	returnFocusTo
}: ImageViewerProps) => {
	const { t: translate } = useTranslation();
	const container = useContext(M3DialogContainerContext);
	const titleId = useId();
	const positionId = useId();
	useFloatingSnackbarPresence(open);

	const count = items.length;
	const safeIndex = clamp(index, 0, Math.max(0, count - 1));
	const item = items[safeIndex];
	const hasPrevious = safeIndex > 0;
	const hasNext = safeIndex < count - 1;

	const step = (direction: -1 | 1) => {
		const next = safeIndex + direction;
		if (next >= 0 && next < count) onIndexChange(next);
	};

	const gestures = useImageGestures({ onClose, onStep: step });
	const { reset } = gestures;

	// Every image opens unzoomed, before it is painted: a plain effect would
	// show the next image at the old zoom for a frame.
	useLayoutEffect(() => {
		reset();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [safeIndex, open]);

	// The trap would focus the frame; the close button is the more useful
	// first stop and says how to get out again. A callback ref, because the
	// portal mounts the content one render after `open` turns true.
	const focusOnMount = useCallback((node: HTMLButtonElement | null) => {
		node?.focus();
	}, []);

	useEffect(() => {
		if (!open || !returnFocusTo) return undefined;
		return () => {
			if (returnFocusTo.isConnected) returnFocusTo.focus();
		};
	}, [open, returnFocusTo]);

	// A borrowed source can go away while it is shown (its message unmounted
	// and released the object URL). Say so instead of a broken picture.
	const [failedId, setFailedId] = useState<string | null>(null);

	if (!item) return null;

	const withheld =
		item.withheld ??
		(failedId === item.id
			? { label: translate(IMAGE_VIEWER_UNAVAILABLE_KEY) }
			: undefined);

	const onKeyDown = (event: React.KeyboardEvent) => {
		if (event.key === 'ArrowLeft') {
			event.preventDefault();
			step(-1);
		} else if (event.key === 'ArrowRight') {
			event.preventDefault();
			step(1);
		}
	};

	// A tap on the scrim around the picture closes, like the backdrop of any
	// dialog. A drag or pinch that happens to end there does not.
	const onStageClick = (event: React.MouseEvent<HTMLElement>) => {
		const isScrim =
			event.target === event.currentTarget && gestures.isScrimTap();
		gestures.consumePress();
		if (isScrim) onClose();
	};

	const { scale, x, y } = gestures.transform;
	const showPosition = count > 1;

	return (
		// React bubbles events out of a portal through the component tree, so
		// presses, clicks and keys in the viewer would also reach the message
		// bubble around the preview (its long-press menu). They stop here.
		// It is not interactive itself, it only swallows what bubbles out.
		// eslint-disable-next-line jsx-a11y/no-static-element-interactions
		<span
			className="imageViewer__eventBoundary"
			onPointerDown={stopPropagation}
			onPointerMove={stopPropagation}
			onPointerUp={stopPropagation}
			onPointerCancel={stopPropagation}
			onClick={stopPropagation}
			onDoubleClick={stopPropagation}
			onContextMenu={stopPropagation}
			onKeyDown={stopPropagation}
			onTouchStart={stopPropagation}
		>
			<Modal
				open={open}
				onClose={onClose}
				disableRestoreFocus={Boolean(returnFocusTo)}
				container={container ?? undefined}
				disableScrollLock={Boolean(container)}
				className="imageViewer"
				slotProps={{ backdrop: { className: 'imageViewer__backdrop' } }}
			>
				{/* Open as a plain element inside MUI's modal, which owns the
				    focus trap, Escape and the hidden background. */}
				<dialog
					open
					className="imageViewer__frame"
					aria-modal="true"
					aria-labelledby={titleId}
					aria-describedby={showPosition ? positionId : undefined}
					tabIndex={-1}
					onKeyDown={onKeyDown}
					data-testid="image-viewer"
				>
					<div className="imageViewer__bar">
						<div className="imageViewer__heading">
							<h2 className="imageViewer__title" id={titleId}>
								{item.title}
							</h2>
							{showPosition && (
								<span
									className="imageViewer__position"
									id={positionId}
									aria-live="polite"
								>
									{translate('attachments.viewer.position', {
										current: safeIndex + 1,
										total: count
									})}
								</span>
							)}
						</div>
						{!withheld && (
							<button
								type="button"
								className="imageViewer__button"
								onClick={gestures.toggleZoom}
								aria-label={translate(
									gestures.isZoomed
										? 'attachments.viewer.zoomOut'
										: 'attachments.viewer.zoomIn'
								)}
							>
								{gestures.isZoomed ? (
									<ZoomOutRoundedIcon aria-hidden="true" />
								) : (
									<ZoomInRoundedIcon aria-hidden="true" />
								)}
							</button>
						)}
						{item.downloadHref && !withheld && (
							<a
								className="imageViewer__button"
								href={item.downloadHref}
								download={item.fileName}
								rel="noopener noreferrer"
								aria-label={translate(
									'attachments.download.aria',
									{
										name: item.title
									}
								)}
							>
								<DownloadIcon
									aria-hidden="true"
									focusable="false"
								/>
							</a>
						)}
						<button
							ref={focusOnMount}
							type="button"
							className="imageViewer__button"
							onClick={onClose}
							aria-label={translate('attachments.viewer.close')}
							data-testid="image-viewer-close"
						>
							<CrossMarkIcon
								aria-hidden="true"
								focusable="false"
							/>
						</button>
					</div>

					{/* The scrim around the picture closes on a tap; keyboard users
				    have Escape and the close button, so it needs no role. */}
					{/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
					<div
						className={clsx(
							'imageViewer__stage',
							gestures.isZoomed && 'imageViewer__stage--zoomed'
						)}
						onClick={onStageClick}
						data-testid="image-viewer-stage"
						// Double click on the picture zooms; handled here because
						// an image takes no listeners of its own.
						onDoubleClick={(event) => {
							if (
								!withheld &&
								event.target instanceof HTMLImageElement
							)
								gestures.toggleZoom();
						}}
						{...(withheld ? {} : gestures.handlers)}
					>
						{withheld ? (
							<output className="imageViewer__withheld">
								{withheld.label}
							</output>
						) : (
							<img
								key={item.id}
								className="imageViewer__image"
								src={item.src}
								alt={item.title}
								draggable={false}
								onError={() => setFailedId(item.id)}
								style={{
									transform: `translate(${x}px, ${
										y + gestures.dismissOffset
									}px) scale(${scale})`
								}}
							/>
						)}

						{hasPrevious && (
							<button
								type="button"
								className="imageViewer__button imageViewer__step imageViewer__step--previous"
								onClick={() => step(-1)}
								aria-label={translate(
									'attachments.viewer.previous'
								)}
							>
								<ChevronLeftRoundedIcon aria-hidden="true" />
							</button>
						)}
						{hasNext && (
							<button
								type="button"
								className="imageViewer__button imageViewer__step imageViewer__step--next"
								onClick={() => step(1)}
								aria-label={translate(
									'attachments.viewer.next'
								)}
							>
								<ChevronRightRoundedIcon aria-hidden="true" />
							</button>
						)}
					</div>
				</dialog>
			</Modal>
		</span>
	);
};

export default ImageViewer;

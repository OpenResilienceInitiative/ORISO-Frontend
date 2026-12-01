import { RefObject, useEffect } from 'react';

/** Mouse movement below this is a click on a chip, not a drag of the row. */
export const DRAG_THRESHOLD_PX = 4;

/**
 * Drag a sideways-scrolling row with the mouse, like a finger swipes it
 * (Frank 2026-11-30: dragging the filter icon row back and forth must keep
 * working next to the arrows and two-finger scrolling).
 *
 * Only the primary mouse button, only while the row overflows. Touch and pen
 * keep the browser's own scrolling, the wheel / trackpad is untouched. A
 * press that moves less than {@link DRAG_THRESHOLD_PX} stays a click; once it
 * became a drag, the click that ends it does not reach the chip below.
 *
 * While dragging the row carries `data-dragging`, so its stylesheet can turn
 * smooth scrolling off and show the grabbing cursor.
 */
export const useDragToScroll = (trackRef: RefObject<HTMLElement | null>) => {
	useEffect(() => {
		const track = trackRef.current;
		if (!track) return undefined;
		let press: {
			x: number;
			left: number;
			pointerId: number;
			moving: boolean;
		} | null = null;

		const swallowClick = (event: MouseEvent) => {
			event.preventDefault();
			event.stopPropagation();
		};

		const onPointerDown = (event: PointerEvent) => {
			if (
				event.pointerType !== 'mouse' ||
				event.button !== 0 ||
				track.scrollWidth <= track.clientWidth
			) {
				return;
			}
			press = {
				x: event.clientX,
				left: track.scrollLeft,
				pointerId: event.pointerId,
				moving: false
			};
		};

		const onPointerMove = (event: PointerEvent) => {
			if (!press || event.pointerId !== press.pointerId) return;
			if (!press.moving) {
				// Released outside the row without capture: the press is over.
				if ((event.buttons & 1) === 0) {
					press = null;
					return;
				}
				if (Math.abs(event.clientX - press.x) < DRAG_THRESHOLD_PX) {
					return;
				}
				// The press became a drag: start from where the row is now.
				press = {
					...press,
					x: event.clientX,
					left: track.scrollLeft,
					moving: true
				};
				// Capture keeps the drag alive outside the row. A pointer the
				// browser no longer tracks cannot be captured; the drag still
				// works while the pointer stays over the row.
				try {
					track.setPointerCapture?.(event.pointerId);
				} catch {
					// not capturable
				}
				track.dataset.dragging = 'true';
			}
			event.preventDefault();
			track.scrollLeft = press.left - (event.clientX - press.x);
		};

		const endPress = (event: PointerEvent) => {
			if (!press || event.pointerId !== press.pointerId) return;
			const { moving } = press;
			press = null;
			if (!moving) return;
			if (track.hasPointerCapture?.(event.pointerId)) {
				track.releasePointerCapture(event.pointerId);
			}
			delete track.dataset.dragging;
			// The click that ends a drag must not toggle the chip under it.
			track.addEventListener('click', swallowClick, {
				capture: true,
				once: true
			});
			// No click follows a cancelled press: drop the guard.
			window.setTimeout(
				() =>
					track.removeEventListener('click', swallowClick, {
						capture: true
					}),
				0
			);
		};

		track.addEventListener('pointerdown', onPointerDown);
		track.addEventListener('pointermove', onPointerMove);
		track.addEventListener('pointerup', endPress);
		track.addEventListener('pointercancel', endPress);
		return () => {
			track.removeEventListener('pointerdown', onPointerDown);
			track.removeEventListener('pointermove', onPointerMove);
			track.removeEventListener('pointerup', endPress);
			track.removeEventListener('pointercancel', endPress);
			track.removeEventListener('click', swallowClick, { capture: true });
		};
	}, [trackRef]);
};

import clsx from 'clsx';
import * as React from 'react';
import { useTranslation, Trans } from 'react-i18next';
import {
	useState,
	useEffect,
	useRef,
	useCallback,
	MouseEvent,
	useContext
} from 'react';
import { Text } from '../text/Text';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import './stage.styles';
import { Banner } from '../banner/Banner';
import { Headline } from '../headline/Headline';
import LegalLinks from '../legalLinks/LegalLinks';
import { LegalLinkButton } from '../legalLinks/LegalLinkButton';
import { Spinner } from '../spinner/Spinner';
import { useLampMap } from './lampMap/useLampMap';
import { StageCarrierLogos } from './StageCarrierLogos';
import { useTenant } from '../../globalState/provider/TenantProvider';
import { useStageEffect } from './effects/useStageEffect';
import { resolveTenantStageEffect } from './effects/tenantStageEffect';
import { tenantLogoAlt, tenantLogoSrc } from '../../utils/tenantLogoSrc';

export interface StageProps {
	claim?: string;
	className?: string;
	hasAnimation?: boolean;
	isReady?: boolean;
	/** Waiting rooms: the legal links open this department's documents. */
	legalDepartment?: { agencyId: number; topicId: number } | null;
}

export const Stage = ({
	claim,
	className,
	hasAnimation,
	isReady = true,
	legalDepartment
}: StageProps) => {
	const { t: translate } = useTranslation();

	const legalLinks = useContext(LegalLinksContext);
	const tenant = useTenant();
	const stageClaim = claim || tenant?.content?.claim;
	const logoSrc = tenantLogoSrc(tenant);
	// A logo that fails to load is dropped, so no empty plate stays behind.
	const [brokenLogo, setBrokenLogo] = useState<string>();
	const tenantLogo = logoSrc === brokenLogo ? undefined : logoSrc;

	const rootNodeRef = useRef<HTMLDivElement>(null);
	const effectCanvasRef = useRef<HTMLCanvasElement>(null);
	/*
	 * The tenant's decorative effect. Nothing about it is in the critical path:
	 * the hook fetches the one selected effect's chunk only once the stage is on
	 * screen and the browser has been idle, skips narrow viewports entirely so a
	 * phone never downloads it, and honours prefers-reduced-motion. An
	 * unconfigured tenant resolves to 'none', which loads nothing at all.
	 */
	const stageEffect = resolveTenantStageEffect(tenant);
	useStageEffect(stageEffect, {
		hostRef: rootNodeRef,
		canvasRef: effectCanvasRef
	});
	const glowTargetRef = useRef({ x: 32, y: 24 });
	const glowPositionRef = useRef({ x: 32, y: 24 });
	const glowAnimationFrameRef = useRef<number | null>(null);

	const [isOpen, setIsOpen] = useState(!hasAnimation);
	const [hasAnimationFinished, setHasAnimationFinished] = useState(false);

	useEffect(() => {
		if (hasAnimation && isReady) {
			setIsOpen(true);
		}

		// Only the panel's own width transition counts — a focused mark's
		// opacity/transform transition bubbles up here too and would mark the
		// stage ready (and interactive) while it is still sliding.
		const onTransitionEnd = (event: TransitionEvent) => {
			if (
				event.target !== rootNodeRef.current ||
				event.propertyName !== 'width'
			) {
				return;
			}
			setHasAnimationFinished(true);
		};

		const rootNode = rootNodeRef.current;
		if (!rootNode) {
			return;
		}

		rootNode.addEventListener('transitionend', onTransitionEnd);
		return () => {
			rootNode.removeEventListener('transitionend', onTransitionEnd);
		};
	}, [hasAnimation, isReady]);

	const animateStageGlow = useCallback(() => {
		const rootNode = rootNodeRef.current;
		if (!rootNode) {
			glowAnimationFrameRef.current = null;
			return;
		}

		const current = glowPositionRef.current;
		const target = glowTargetRef.current;
		const deltaX = target.x - current.x;
		const deltaY = target.y - current.y;

		current.x += deltaX * 0.06;
		current.y += deltaY * 0.06;
		// Design 2d's torch: soft, and softer the lower it sits on the panel.
		// (0.2 peak; the older 0.42 read as a floodlight over the dot field.)
		const glowOpacity = Math.max(
			0.06,
			Math.min(0.2, 0.2 - current.y * 0.0011)
		);

		rootNode.style.setProperty('--stage-mx', `${current.x.toFixed(2)}%`);
		rootNode.style.setProperty('--stage-my', `${current.y.toFixed(2)}%`);
		rootNode.style.setProperty(
			'--stage-glow-opacity',
			glowOpacity.toFixed(3)
		);

		if (Math.abs(deltaX) > 0.02 || Math.abs(deltaY) > 0.02) {
			glowAnimationFrameRef.current =
				requestAnimationFrame(animateStageGlow);
			return;
		}

		glowAnimationFrameRef.current = null;
	}, []);

	useEffect(
		() => () => {
			if (glowAnimationFrameRef.current !== null) {
				cancelAnimationFrame(glowAnimationFrameRef.current);
			}
		},
		[]
	);

	const handleStageMouseMove = useCallback(
		(e: MouseEvent<HTMLDivElement>) => {
			const rootNode = rootNodeRef.current;
			if (!rootNode) {
				return;
			}

			const rect = rootNode.getBoundingClientRect();
			glowTargetRef.current = {
				x: ((e.clientX - rect.left) / rect.width) * 100,
				y: ((e.clientY - rect.top) / rect.height) * 100
			};

			if (glowAnimationFrameRef.current === null) {
				glowAnimationFrameRef.current =
					requestAnimationFrame(animateStageGlow);
			}
		},
		[animateStageGlow]
	);

	// Design 5b. Nothing about this reaches the critical path or a phone —
	// the hook owns the breakpoint / reduced-motion / idle gate and the
	// dynamic import of the effect chunk.
	const lampMap = useLampMap({ containerRef: rootNodeRef });

	const [ieBanner, setIeBanner] = useState(true);
	const closeIeBanner = useCallback((e: MouseEvent<HTMLButtonElement>) => {
		e.preventDefault();
		setIeBanner(false);
	}, []);

	return (
		<div
			ref={rootNodeRef}
			onMouseMove={handleStageMouseMove}
			className={clsx(className, 'stage', {
				'stage--no-animation': !hasAnimation,
				'stage--open': isOpen || !hasAnimation,
				'stage--ready': hasAnimationFinished
			})}
			data-cy="stage"
			data-cy-effect={stageEffect}
		>
			{stageEffect !== 'none' && (
				<canvas
					ref={effectCanvasRef}
					aria-hidden
					className="stage__effectCanvas"
				/>
			)}
			{ieBanner && (
				<Banner
					className="ieBanner"
					style={{ display: 'none' }}
					onClose={closeIeBanner}
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="72"
						height="72"
						viewBox="0 0 72 72"
					>
						<path d="M37.7654935,7.31698782 L67.4353219,63.0603018 C67.9543029,64.035357 67.5845817,65.2465126 66.6095266,65.7654935 C66.3202373,65.9194701 65.9975433,66 65.6698284,66 L6.33017157,66 C5.22560207,66 4.33017157,65.1045695 4.33017157,64 C4.33017157,63.6722851 4.41070152,63.3495911 4.56467805,63.0603018 L34.2345065,7.31698782 C34.7534874,6.34193268 35.964643,5.9722115 36.9396982,6.49119247 C37.29099,6.67817038 37.5785156,6.96569598 37.7654935,7.31698782 Z M39,46 L39,26 L33,26 L33,46 L39,46 Z M39,56.4 L39,50.4 L33,50.4 L33,56.4 L39,56.4 Z" />
					</svg>
					<Trans i18nKey="banner.ie.text" />
				</Banner>
			)}

			<canvas
				ref={lampMap.canvasRef}
				className="stage__lampMap"
				aria-hidden="true"
			/>

			<div className="stage__content">
				<div className="stage__headline">
					{tenantLogo && (
						<img
							className="stage__tenantLogo"
							src={tenantLogo}
							alt={tenantLogoAlt(translate, tenant?.name)}
							onError={() => setBrokenLogo(tenantLogo)}
						/>
					)}
					<Headline
						className="stage__title"
						semanticLevel="1"
						text={translate('app.stage.title')}
					/>
					<Headline
						className="stage__claim"
						semanticLevel="4"
						text={stageClaim || translate('app.claim')}
						plainText={Boolean(stageClaim)}
					/>
				</div>
				{hasAnimation && !isReady ? (
					<div aria-hidden="true">
						<Spinner className="stage__spinner" />
					</div>
				) : null}
				{/* The centre of the panel belongs to the lamp-map composition.
				    The tenant/association mark that used to sit here was removed
				    on the owner's decision (2026-08-19). That decision is
				    overridden by ORISO-Frontend#2926, decision A (product owner,
				    11 Dec 2026): the Träger logo is back on the stage, but in the
				    headline block above the title, so it does not cover the
				    composition. The association mark stays off the stage. */}
				<StageCarrierLogos
					allowed={tenant?.theming?.associationLogos}
					onHighlight={lampMap.setCarrier}
				/>
				<div className={`stage__legalLinks`}>
					<LegalLinks
						legalLinks={legalLinks}
						params={{ aid: null }}
						delimiter={
							<Text
								type="infoSmall"
								className="stage__legalLinksSeparator"
								text=" | "
							/>
						}
					>
						{(label, url, rawLabel) => (
							<LegalLinkButton
								label={label}
								rawLabel={rawLabel}
								url={url}
								textClassName="stage__legalLinksItem"
								{...(legalDepartment
									? {
											scope: 'agency' as const,
											agencyId: legalDepartment.agencyId,
											topicId: legalDepartment.topicId
										}
									: {})}
							/>
						)}
					</LegalLinks>
				</div>
			</div>
		</div>
	);
};

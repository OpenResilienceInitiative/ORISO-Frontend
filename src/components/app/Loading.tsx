import clsx from 'clsx';
import * as React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OrbitalTrails } from '../orbitalTrails/OrbitalTrails';
import './loading.styles.scss';

export interface LoadingProps {
	compact?: boolean;
	layout?: 'page' | 'section' | 'inline';
	size?: 'small' | 'medium' | 'large';
	delayMs?: number;
	label?: string;
	isDark?: boolean;
	/**
	 * Shows the drawing's first, pre-rendered picture and keeps it still, without
	 * asking for animation frames, until this turns false; then it goes on from
	 * that picture. For waits that compete with work on the main thread.
	 */
	paused?: boolean;
	className?: string;
}

export const Loading = ({
	compact = false,
	layout = 'section',
	size = 'large',
	delayMs = 200,
	label,
	isDark = false,
	paused = false,
	className
}: LoadingProps) => {
	const { t } = useTranslation();
	const text = label ?? t('app.wait');
	const [isVisible, setIsVisible] = useState(delayMs === 0);

	useEffect(() => {
		setIsVisible(delayMs === 0);
		if (delayMs === 0) return;
		const timeout = window.setTimeout(() => setIsVisible(true), delayMs);
		return () => window.clearTimeout(timeout);
	}, [delayMs]);

	if (!isVisible) return null;

	return (
		<div
			className={clsx(
				'loading',
				`loading--${compact ? 'inline' : layout}`,
				`loading--${compact ? 'small' : size}`,
				className
			)}
			role="status"
			aria-label={text}
			aria-live="polite"
		>
			<div className="loading__animation" aria-hidden="true">
				<OrbitalTrails
					label={text}
					variant="single"
					palette={isDark ? 'neutral' : 'brand'}
					warmupFrames={40}
					paused={paused}
				/>
			</div>
			<span className="loading__label">{text}</span>
		</div>
	);
};

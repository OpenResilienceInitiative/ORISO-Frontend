/**
 * "Grautonwärme" specimen (ORISO-Frontend#2926 decision C, ORISO-Admin#1374):
 * one panel per warmth value, each carrying the engine's token map for that
 * value as CSS custom properties. The panels draw only `var(--m3-*)` roles —
 * surfaces in the surface family, text and lines in the neutral-variant
 * family — so what changes between panels is exactly what the setting
 * changes in the app.
 *
 * Storybook only. Nothing in the app imports this.
 */
import * as React from 'react';
import {
	computeOrisoPalette,
	type OrisoSchemeName
} from '../../../utils/theme/orisoScheme';
import './greyWarmth.styles.scss';

export interface GreyWarmthSpecimenProps {
	/** Warmth values to compare, each -12..+12. */
	values: number[];
	scheme: OrisoSchemeName;
	/** The Träger brand colour; the warmth never changes it. */
	seed: string;
}

export const greyWarmthLabel = (value: number): string =>
	value > 0 ? `warm +${value}` : value < 0 ? `cool ${value}` : 'neutral 0';

export const GreyWarmthSpecimen: React.FC<GreyWarmthSpecimenProps> = ({
	values,
	scheme,
	seed
}) => (
	<div className="greyWarmth">
		{values.map((value) => {
			const { tokens } = computeOrisoPalette(
				{ primary: seed, greyWarmth: value },
				scheme
			);
			// SAFETY: every key of `tokens` is a `--m3-*` custom property with a
			// string value, which React applies as a CSS variable.
			const style = tokens as React.CSSProperties;
			return (
				<section
					key={value}
					className="greyWarmth__panel"
					data-grey-warmth={value}
					aria-label={`Grautonwärme ${greyWarmthLabel(value)}`}
					style={style}
				>
					<h2 className="greyWarmth__title">
						Grautonwärme {greyWarmthLabel(value)}
					</h2>
					<p className="greyWarmth__lead">
						Surfaces take the tint; lines and secondary text lean
						the other way.
					</p>
					<div className="greyWarmth__card greyWarmth__card--low">
						<strong>Surface container low</strong>
						<span className="greyWarmth__meta">
							Neue Nachricht · vor 5 Minuten
						</span>
					</div>
					<div className="greyWarmth__card greyWarmth__card--high">
						<strong>Surface container high</strong>
						<span className="greyWarmth__meta">
							Termin am Donnerstag, 14:00
						</span>
					</div>
					<span className="greyWarmth__chip">Outline</span>
				</section>
			);
		})}
	</div>
);

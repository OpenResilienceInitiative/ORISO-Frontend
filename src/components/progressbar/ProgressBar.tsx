import * as React from 'react';
import './progressbar.styles.scss';

export const ProgressBar = ({
	max,
	current,
	finish = false,
	showPercent = false,
	variant = 'default'
}: {
	max: number;
	current: number;
	finish?: boolean;
	showPercent?: boolean;
	/** `slim`: a 3 px line without border, in the text colour of its parent. */
	variant?: 'default' | 'slim';
}) => {
	const percent = Math.round((100 / max) * current);
	return (
		<div
			className={`progressbar progressbar--${
				finish ? 'finish' : 'progress'
			}${variant === 'slim' ? ' progressbar--slim' : ''}`}
		>
			<div
				className="progressbar__progress"
				style={{ width: `${finish ? 100 : percent}%` }}
			></div>

			{showPercent && (
				<div className="progressbar__percent">
					{finish ? 100 : percent} %
				</div>
			)}
		</div>
	);
};

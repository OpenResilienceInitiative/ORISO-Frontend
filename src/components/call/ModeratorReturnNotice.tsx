import { createPortal } from 'react-dom';
import { Box, Button, IconButton, Typography } from '@mui/material';
import Close from '@mui/icons-material/Close';
import Video from '@mui/icons-material/Videocam';
import { CallFab } from './callFab/CallFab';
import {
	knockCardStyle,
	hangupAction,
	KnockCardHeader
} from './knockNotice/CallKnockNotice';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Snackbar } from '../m3Snackbar/M3Snackbar';

/** The server owns the window. Opening another view must not restart it. */
export function ModeratorReturnNotice({
	deadline,
	onReturn,
	onEnd,
	title,
	inCall = false
}: {
	deadline: number;
	title?: string;
	onReturn?: (video: boolean) => Promise<boolean>;
	onEnd?: () => Promise<boolean>;
	inCall?: boolean;
}) {
	const { t } = useTranslation();
	const [now, setNow] = React.useState(() => Date.now());
	const [dismissed, setDismissed] = React.useState<number>();
	const seconds = Math.min(60, Math.ceil((deadline - now) / 1000));
	const visible = seconds > 0 && dismissed !== deadline;
	React.useEffect(() => {
		if (!visible) return;
		const tick = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(tick);
	}, [visible, deadline]);
	const [confirm, setConfirm] = React.useState(false);
	const [failed, setFailed] = React.useState(false);
	const [busy, setBusy] = React.useState(false);
	const pending = React.useRef(false);
	const run = async (action: () => Promise<boolean>) => {
		if (Date.now() >= deadline || pending.current) return;
		pending.current = true;
		setBusy(true);
		setFailed(false);
		try {
			if (await action()) setDismissed(deadline);
			else setFailed(true);
		} catch {
			setFailed(true);
		} finally {
			pending.current = false;
			setBusy(false);
		}
	};
	if (!visible) return null;
	const close = () => setDismissed(deadline);
	const label = t('calls.group.resumeCircle');
	if (!inCall && onReturn && onEnd)
		return createPortal(
			<Box
				component="section"
				aria-label={label}
				aria-busy={busy}
				sx={[
					knockCardStyle('page'),
					{
						'maxHeight': '75dvh',
						'overflowY': 'auto',
						'& button': { textTransform: 'none' }
					}
				]}
			>
				<KnockCardHeader title={label}>
					<IconButton
						disabled={busy}
						color="inherit"
						aria-label={t('calls.group.dismissNotice')}
						onClick={close}
					>
						<Close />
					</IconButton>
				</KnockCardHeader>
				<Box display="flex" alignItems="center" gap={1.5} mt={1}>
					<Box
						role="timer"
						aria-live="off"
						sx={{
							borderRadius: '50%',
							bgcolor: 'var(--m3-surface-container-lowest, #fff)',
							color: 'var(--oriso-primary-text, #a5000a)',
							minWidth: 48,
							lineHeight: '48px',
							fontWeight: 700,
							fontVariantNumeric: 'tabular-nums',
							textAlign: 'center'
						}}
					>
						{seconds} s
					</Box>
					<Typography
						sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}
					>
						{title || t('calls.group.moderatorAbsent')}
					</Typography>
				</Box>
				{!confirm && (
					<Typography variant="body2" sx={{ my: 1.5 }}>
						{t('calls.group.returnHint')}
					</Typography>
				)}
				{failed && (
					<Typography role="alert">
						{t('calls.group.circleFailed')}
					</Typography>
				)}
				{confirm ? (
					<>
						<Typography sx={{ fontWeight: 600, mt: 2 }}>
							{t('calls.group.endCircleWarning')}
						</Typography>
						<Button
							fullWidth
							variant="contained"
							color="error"
							disabled={busy}
							sx={{
								...hangupAction,
								mt: 2,
								whiteSpace: 'normal'
							}}
							onClick={() => void run(onEnd)}
						>
							{t('calls.group.endCircleConfirm')}
						</Button>
						<Button
							fullWidth
							color="inherit"
							disabled={busy}
							onClick={() => setConfirm(false)}
						>
							{t('calls.knock.declineCancel')}
						</Button>
					</>
				) : (
					<>
						<Box
							display="grid"
							gridTemplateColumns="repeat(3,minmax(0,1fr))"
							gap={1}
						>
							{(
								[
									'returnVideo',
									'returnAudio',
									'endCircle'
								] as const
							).map((action) => {
								const end = action === 'endCircle';
								const video = action === 'returnVideo';
								const name = t('calls.group.' + action);
								return (
									<Box
										key={action}
										display="flex"
										flexDirection="column"
										alignItems="center"
										gap={0.75}
									>
										<CallFab
											kind={end ? 'hangup' : 'answer'}
											label={name}
											busy={busy}
											icon={
												video ? (
													<Video aria-hidden />
												) : undefined
											}
											onClick={() =>
												end
													? setConfirm(true)
													: void run(() =>
															onReturn(video)
														)
											}
										/>
										<Typography
											variant="caption"
											textAlign="center"
											sx={{ overflowWrap: 'anywhere' }}
										>
											{name}
										</Typography>
									</Box>
								);
							})}
						</Box>
					</>
				)}
			</Box>,
			document.body
		);
	return (
		<M3Snackbar
			placement="inline"
			message={
				<>
					{t('calls.group.moderatorAbsent')}{' '}
					<span aria-live="off">
						{t('calls.group.endsInSeconds', { seconds })}
					</span>
				</>
			}
			closeLabel={t('calls.group.dismissNotice')}
			onClose={close}
		/>
	);
}

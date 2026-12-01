import * as React from 'react';
import { useEffect, useState } from 'react';
import type { CallParty } from '../../components/call/callParty';
import { UserAvatar } from '../../components/message/UserAvatar';

/** Small pieces every perspective scene draws with (P0 Übungen). */

export const partyOf = (name: string): CallParty => ({
	name,
	avatar: {
		userId: `practice-preview-${name}`,
		username: `practice-preview-${name}`,
		displayName: name,
		choice: { kind: 'initials' }
	}
});

export const AppBar = ({ title }: { title: string }) => (
	<div className="practicePreview__appBar">{title}</div>
);

export const ChatRow = ({ name, line }: { name: string; line: string }) => (
	<div className="practicePreview__chatRow">
		<UserAvatar {...partyOf(name).avatar} size={36} />
		<span className="practicePreview__chatText">
			<strong>{name}</strong>
			<span>{line}</span>
		</span>
	</div>
);

export const useElapsed = (running: boolean) => {
	const [seconds, setSeconds] = useState(0);
	// Each new call counts from zero.
	const [wasRunning, setWasRunning] = useState(running);
	if (wasRunning !== running) {
		setWasRunning(running);
		if (running) setSeconds(0);
	}
	useEffect(() => {
		if (!running) return undefined;
		const timer = window.setInterval(
			() => setSeconds((value) => value + 1),
			1000
		);
		return () => window.clearInterval(timer);
	}, [running]);
	return `00:${String(seconds).padStart(2, '0')}`;
};

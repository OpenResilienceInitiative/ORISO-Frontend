/**
 * Global event emitter for new message events.
 * Allows WebsocketHandler to notify SessionStream about new messages.
 */

type MessageEventData = {
	roomId?: string;
	matrixEventId?: string;
	isOwnMessage?: boolean;
	sessionId?: number;
	/** Refresh this active session; unlike sessionId, never remove a list row. */
	changedSessionId?: number;
	timestamp?: number;
	refreshEnquiryList?: boolean;
	refreshSessionList?: boolean;
	/** FE#1435: the room's enquiry was just accepted (by anyone in the agency). */
	enquiryAccepted?: boolean;
	/**
	 * #2862: Matrix rooms that just received messages. An open view reloads
	 * its Matrix room timeline when it reads one of them; nothing else reacts.
	 */
	refreshMatrixRoomIds?: string[];
	/**
	 * Events from the activity feed: `notification-feed` for rows the feed
	 * mapped (must not trigger another feed request), `feed-signal` for the
	 * "your feed changed" nudge (#2916).
	 */
	source?: 'notification-feed' | 'feed-signal';
};

type MessageEventCallback = (data: MessageEventData) => void;

class MessageEventEmitter {
	private listeners: Set<MessageEventCallback> = new Set();

	/**
	 * Register a callback for new message events
	 */
	public on(callback: MessageEventCallback): void {
		this.listeners.add(callback);
		// console.log('📡 Message event listener registered (total:', this.listeners.size, ')');
	}

	/**
	 * Unregister a callback
	 */
	public off(callback: MessageEventCallback): void {
		this.listeners.delete(callback);
		// console.log('🧹 Message event listener removed (remaining:', this.listeners.size, ')');
	}

	/**
	 * Emit a new message event to all registered listeners
	 */
	public emit(data: MessageEventData): void {
		// console.log('🔔 Emitting new message event to', this.listeners.size, 'listener(s)');
		this.listeners.forEach((callback) => {
			try {
				callback(data);
			} catch (error) {
				// console.error('❌ Error in message event callback:', error);
			}
		});
	}
}

// Singleton instance
export const messageEventEmitter = new MessageEventEmitter();

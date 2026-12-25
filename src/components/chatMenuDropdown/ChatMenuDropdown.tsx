import * as React from 'react';
import clsx from 'clsx';
import './chatMenuDropdown.styles';
import { ReactComponent as ChevronIcon } from '../../resources/img/icons/keyboard_arrow_down.svg';

export const ChatMenuDropdown = React.forwardRef<
	HTMLDivElement,
	{
		'id'?: string;
		'density'?: 'default' | 'compact';
		'children': React.ReactNode;
		'className'?: string;
		'style'?: React.CSSProperties;
		'ariaLabel'?: string;
		'onKeyDown'?: React.KeyboardEventHandler<HTMLDivElement>;
		/** Focus leaving the card (a host that owns focus watches this). */
		'onBlur'?: React.FocusEventHandler<HTMLDivElement>;
		'role'?: string;
		/** A card that scrolls on its own (e.g. a capped note) is focusable. */
		'tabIndex'?: number;
		'data-cy'?: string;
	}
>(
	(
		{
			id,
			density = 'default',
			children,
			className,
			style,
			ariaLabel,
			onKeyDown,
			onBlur,
			role = 'dialog',
			tabIndex,
			'data-cy': dataCy
		},
		ref
	) => (
		<div
			id={id}
			ref={ref}
			className={clsx(
				'chatMenuDropdown',
				density === 'compact' && 'chatMenuDropdown--compact',
				className
			)}
			style={style}
			role={role}
			tabIndex={tabIndex}
			aria-label={ariaLabel}
			onKeyDown={onKeyDown}
			onBlur={onBlur}
			data-cy={dataCy}
		>
			{children}
		</div>
	)
);

ChatMenuDropdown.displayName = 'ChatMenuDropdown';

export const ChatMenuDropdownHeader = ({
	subtitle,
	title,
	titleAs: Title = 'h2'
}: {
	subtitle: string;
	title: string;
	/**
	 * `p` inside `role="menu"`: a menu may only own items, separators and
	 * groups, so a heading there fails `aria-required-children`. The menu's
	 * `aria-label` names it instead.
	 */
	titleAs?: 'h2' | 'p';
}) => (
	<div className="chatMenuDropdown__header">
		<p className="chatMenuDropdown__subtitle">{subtitle}</p>
		<Title className="chatMenuDropdown__title">{title}</Title>
	</div>
);

export const ChatMenuDropdownDivider = ({
	className,
	as: Component = 'div',
	role
}: {
	className?: string;
	/** `li` inside a list-based menu (MUI `Menu`), `div` elsewhere. */
	as?: React.ElementType;
	role?: string;
}) => (
	<Component
		className={clsx('chatMenuDropdown__divider', className)}
		role={role}
	/>
);

/** A small grey label above a group of items, e.g. "Termin". */
export const ChatMenuDropdownGroupLabel = ({
	children
}: {
	children: React.ReactNode;
}) => (
	<p className="chatMenuDropdown__groupLabel" role="presentation">
		{children}
	</p>
);

const MENU_ROW_SELECTOR = '.chatMenuDropdown__item';

/**
 * A named section of a flat menu: a small grey label over its rows, and a
 * divider above it when a visible section comes before it.
 *
 * The section watches its own rows and stays hidden — label and divider
 * included — while none renders, so callers need not mirror every row's
 * condition (add-on rows, for example, load later).
 */
export const ChatMenuDropdownLabelledSection = ({
	label,
	children,
	'data-cy': dataCy
}: {
	'label': React.ReactNode;
	'children': React.ReactNode;
	'data-cy'?: string;
}) => {
	const ref = React.useRef<HTMLDivElement>(null);
	const labelId = React.useId();
	const [empty, setEmpty] = React.useState(false);
	React.useLayoutEffect(() => {
		const node = ref.current;
		if (!node) return;
		const check = () => setEmpty(!node.querySelector(MENU_ROW_SELECTOR));
		check();
		if (typeof MutationObserver === 'undefined') return;
		const observer = new MutationObserver(check);
		observer.observe(node, { childList: true, subtree: true });
		return () => observer.disconnect();
	}, []);
	return (
		<div
			ref={ref}
			className="chatMenuDropdown__labelledSection"
			// A `role="menu"` may own groups but no fieldset; `group` is the
			// only valid wrapper for labelled menu rows.
			// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
			role="group"
			aria-labelledby={labelId}
			hidden={empty}
			data-cy={dataCy}
		>
			<ChatMenuDropdownDivider className="chatMenuDropdown__divider--between" />
			<p className="chatMenuDropdown__groupLabel" id={labelId}>
				{label}
			</p>
			<div className="chatMenuDropdown__section">{children}</div>
		</div>
	);
};

/**
 * One quiet line of small text links at the bottom of the card, e.g.
 * "Datenschutz · Impressum". Put `ChatMenuDropdownFooterLink`s inside.
 */
export const ChatMenuDropdownFooter = ({
	label,
	children,
	className,
	'data-cy': dataCy
}: {
	'label': string;
	'children': React.ReactNode;
	'className'?: string;
	'data-cy'?: string;
}) => (
	<div
		className={clsx('chatMenuDropdown__footer', className)}
		// Inside a `role="menu"` only `group` may wrap the links (no fieldset).
		// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
		role="group"
		aria-label={label}
		data-cy={dataCy}
	>
		{children}
	</div>
);

export const ChatMenuDropdownFooterLink = ({
	children,
	onClick,
	'data-cy': dataCy
}: {
	'children': React.ReactNode;
	'onClick': () => void;
	'data-cy'?: string;
}) => (
	<button
		type="button"
		className="chatMenuDropdown__footerLink"
		onClick={onClick}
		data-cy={dataCy}
	>
		{children}
	</button>
);

/** The dot between two footer links; hidden from screen readers. */
export const ChatMenuDropdownFooterSeparator = () => (
	<span className="chatMenuDropdown__footerSeparator" aria-hidden="true">
		·
	</span>
);

/**
 * A short explanatory line inside a menu, e.g. what a colleague can see.
 * `tone="warning"` paints it in the primary colour for a hint that needs
 * attention ("Außerhalb Ihrer Arbeitszeit").
 */
export const ChatMenuDropdownNote = ({
	children,
	tone = 'neutral'
}: {
	children: React.ReactNode;
	tone?: 'neutral' | 'warning';
}) => (
	<p
		className={clsx(
			'chatMenuDropdown__note',
			tone === 'warning' && 'chatMenuDropdown__note--warning'
		)}
	>
		{children}
	</p>
);

const MENU_ITEM_SELECTOR =
	'[role="menuitem"]:not(:disabled):not([aria-disabled="true"]),' +
	'[role="menuitemradio"]:not(:disabled):not([aria-disabled="true"]),' +
	'[role="menuitemcheckbox"]:not(:disabled):not([aria-disabled="true"])';

/**
 * Keyboard for a `role="menu"` card: ArrowDown/ArrowUp wrap through the
 * items, Home/End jump. Hand it to `ChatMenuDropdown`'s `onKeyDown`.
 */
export const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
	if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
	const items = Array.from(
		event.currentTarget.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)
	);
	if (items.length === 0) return;
	event.preventDefault();
	const current = items.indexOf(
		event.currentTarget.ownerDocument.activeElement as HTMLElement
	);
	const none = current < 0;
	const next =
		event.key === 'Home'
			? 0
			: event.key === 'End'
				? items.length - 1
				: event.key === 'ArrowDown'
					? none
						? 0
						: (current + 1) % items.length
					: none
						? items.length - 1
						: (current - 1 + items.length) % items.length;
	items[next].focus();
};

export const ChatMenuDropdownSection = ({
	children
}: {
	children: React.ReactNode;
}) => <div className="chatMenuDropdown__section">{children}</div>;

export const ChatMenuDropdownItem = ({
	as,
	icon,
	title,
	description,
	shortcut,
	disabled = false,
	active = false,
	className,
	children,
	...rest
}: {
	as?: React.ElementType;
	icon?: React.ReactNode;
	title?: React.ReactNode;
	description?: React.ReactNode;
	shortcut?: React.ReactNode;
	disabled?: boolean;
	active?: boolean;
	className?: string;
	children?: React.ReactNode;
	[key: string]: any;
}) => {
	const Component = as || (rest.href ? 'a' : 'button');
	const componentProps = {
		...rest,
		className: clsx(
			'chatMenuDropdown__item',
			disabled && 'chatMenuDropdown__item--disabled',
			active && 'chatMenuDropdown__item--active',
			className
		),
		...(Component === 'button'
			? { type: rest.type || 'button', disabled }
			: { 'aria-disabled': disabled || undefined })
	};

	return (
		<Component {...componentProps}>
			{children || (
				<>
					{icon && (
						<span
							className={clsx(
								'chatMenuDropdown__itemIcon',
								disabled &&
									'chatMenuDropdown__itemIcon--disabled'
							)}
						>
							{icon}
						</span>
					)}
					<span className="chatMenuDropdown__itemCenter">
						<span className="chatMenuDropdown__itemTitleRow">
							<span
								className={clsx(
									'chatMenuDropdown__itemTitle',
									disabled &&
										'chatMenuDropdown__itemTitle--disabled'
								)}
							>
								{title}
							</span>
							{shortcut && (
								<kbd className="chatMenuDropdown__itemShortcut">
									{shortcut}
								</kbd>
							)}
						</span>
						{description && (
							<span
								className={clsx(
									'chatMenuDropdown__itemDescription',
									disabled &&
										'chatMenuDropdown__itemDescription--disabled'
								)}
							>
								{description}
							</span>
						)}
					</span>
				</>
			)}
		</Component>
	);
};

export const ChatMenuDropdownItemContent = ({
	icon,
	title,
	description,
	shortcut,
	keys,
	disabled = false
}: {
	icon?: React.ReactNode;
	title: React.ReactNode;
	description?: React.ReactNode;
	/** A badge at the row's end, e.g. an unread count. */
	shortcut?: React.ReactNode;
	/**
	 * The row's keyboard shortcut as shown, e.g. "⌃⌥V". Visual only — give
	 * the row `aria-keyshortcuts` for assistive technology.
	 */
	keys?: string;
	disabled?: boolean;
}) => (
	<>
		{icon && (
			<span
				className={clsx(
					'chatMenuDropdown__itemIcon',
					disabled && 'chatMenuDropdown__itemIcon--disabled'
				)}
			>
				{icon}
			</span>
		)}
		<span className="chatMenuDropdown__itemCenter">
			<span className="chatMenuDropdown__itemTitleRow">
				<span
					className={clsx(
						'chatMenuDropdown__itemTitle',
						disabled && 'chatMenuDropdown__itemTitle--disabled'
					)}
				>
					{title}
				</span>
				{shortcut && (
					<kbd className="chatMenuDropdown__itemShortcut">
						{shortcut}
					</kbd>
				)}
				{keys && (
					<kbd
						className="chatMenuDropdown__itemKeys"
						aria-hidden="true"
					>
						{keys}
					</kbd>
				)}
			</span>
			{description && (
				<span
					className={clsx(
						'chatMenuDropdown__itemDescription',
						disabled &&
							'chatMenuDropdown__itemDescription--disabled'
					)}
				>
					{description}
				</span>
			)}
		</span>
	</>
);

/**
 * A group of menu rows behind a heading the reader can fold open and shut
 * ("ein- oder ausklappbar"). Disclosure pattern: the heading is a button with
 * `aria-expanded`/`aria-controls`; the rows are hidden (not only invisible)
 * while closed, so keyboard and screen readers skip them.
 *
 * Use it for rarely used rows in a long menu; keep daily rows outside.
 * Only inside a `role="dialog"` card (the default) — a `role="menu"` may own
 * menu items only.
 */
export const ChatMenuDropdownCollapsibleGroup = ({
	label,
	children,
	defaultOpen = false,
	'open': controlledOpen,
	onOpenChange,
	'data-cy': dataCy
}: {
	'label': React.ReactNode;
	'children': React.ReactNode;
	'defaultOpen'?: boolean;
	'open'?: boolean;
	'onOpenChange'?: (open: boolean) => void;
	'data-cy'?: string;
}) => {
	const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
	const open = controlledOpen ?? uncontrolledOpen;
	const panelId = React.useId();
	const toggle = () => {
		const next = !open;
		if (controlledOpen === undefined) setUncontrolledOpen(next);
		onOpenChange?.(next);
	};
	return (
		<div
			className={clsx(
				'chatMenuDropdown__collapsible',
				open && 'chatMenuDropdown__collapsible--open'
			)}
			data-cy={dataCy}
		>
			<button
				type="button"
				className="chatMenuDropdown__groupToggle"
				aria-expanded={open}
				aria-controls={panelId}
				onClick={toggle}
			>
				<span className="chatMenuDropdown__groupToggleLabel">
					{label}
				</span>
				<ChevronIcon
					className="chatMenuDropdown__groupToggleChevron"
					aria-hidden="true"
				/>
			</button>
			<div
				id={panelId}
				className="chatMenuDropdown__section"
				hidden={!open}
			>
				{children}
			</div>
		</div>
	);
};

// The TV hub: a framed painting on a wall (gallery) that moves aside for three rows (menu).
// Look and motion follow docs/specs/tv-hub.md, keys and focus follow phase B section 7.
//
// The app hands every keydown and keyup to the handler this view registers while it is the active
// panel. The handler returns true for a key it consumed. Data, notices and navigation belong to
// the app: this view only reports what the user chose through onAction, and its mode through
// onModeChange: 'gallery' or 'menu' while active, null while inactive or unmounted.
//
// The app unmounts the hub while another panel shows. The hub keeps its last focus for the
// `resetToken` it was given, so a normal return (same token) gets the menu with that focus back.
// A new token (Exit, relaunch, resume) opens the menu with the default focus, also on a hub that
// is already active. With no focus kept yet, a cold start, gallery mode decides.

import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';

import {initVideo, keepScreenOn} from '../../services/video';
import {formatClockTime, shiftedNow} from '../../utils/clock';
import {uiLocale} from '../../utils/uiLocale';
import {ARTWORKS, artworkOfDay} from './artworks';
import {
	FREEZE_MS, IDLE_MS, ROTATE_MS,
	actionAt, defaultFocus, digitOf, focusIds, keyName, linesOf, moveFocus, reconcileFocus, scopeOf, viewRows, wallTheme
} from './hubLogic';
import {createOkPress} from './okPress';

import css from './TVHub.module.less';

// The focus of the last hub, kept across its unmount: {token, scope, focus, ids}. One hub per app.
let kept = null;

// Where a newly mounted hub starts.
const startState = (rows, shell, galleryOn, resetToken) => {
	const shown = viewRows(rows, shell);
	const memory = resetToken != null ? kept : null;
	if (!memory) return {mode: galleryOn ? 'gallery' : 'menu', shown, focus: defaultFocus(shown)};
	const same = memory.token === resetToken && memory.scope === scopeOf(shown);
	return {mode: 'menu', shown, focus: same ? reconcileFocus(shown, memory.focus, memory.ids) : defaultFocus(shown), kept: same};
};

const pageVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

const Icon = ({id}) => (
	<svg className={css.icon} viewBox="0 0 24 24" aria-hidden="true">
		{id === 'live' && <g><rect x="3" y="7" width="18" height="12" rx="2" /><path d="M8 3l4 4 4-4" /></g>}
		{id === 'jellyfin' && <g><path d="M12 4l9 4.5-9 4.5-9-4.5z" /><path d="M3 12.5l9 4.5 9-4.5" /><path d="M3 16.5l9 4.5 9-4.5" /></g>}
		{id === 'youtube' && <g><rect x="2.5" y="6" width="19" height="12" rx="4" /><path d="M10.5 9.5l4 2.5-4 2.5z" /></g>}
		{id === 'signin' && <g><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></g>}
	</svg>
);

const Clock = ({date, clockDisplay}) => {
	const text = formatClockTime(date, clockDisplay);
	const period = / (AM|PM)$/.exec(text);
	return (
		<div className={css.clock}>
			{period ? text.slice(0, period.index) : text}
			{period && <span className={css.period}>{period[1]}</span>}
		</div>
	);
};

const dateLine = (date) => {
	const locale = uiLocale();
	return `${date.toLocaleDateString(locale, {weekday: 'long'})} · ${date.toLocaleDateString(locale, {day: 'numeric', month: 'long'})}`;
};

const Row = ({row, open, line}) => {
	const lines = open ? linesOf(row) : [];
	const className = [
		open ? css.card : css.row,
		open && line === 0 ? css.headFocused : ''
	].join(' ');
	return (
		<div className={className} data-row={row.id} data-open={open ? 'true' : undefined}>
			<div className={css.head}>
				<Icon id={row.id} />
				<span className={css.label}>{row.label}</span>
				{row.summary ? <span className={css.summary}>{row.summary}</span> : null}
			</div>
			{lines.length > 0 && (
				<div className={css.entries}>
					{lines.map((entry, i) => (
						<div
							key={entry.id}
							className={`${css.entry} ${line === i + 1 ? css.focused : ''}`}
							data-entry={entry.id}
							data-focused={line === i + 1 ? 'true' : undefined}
						>
							<span className={css.entryTitle}>{entry.title}</span>
							{entry.detail ? <span className={`${css.detail} ${row.id === 'live' ? css.live : ''}`}>{entry.detail}</span> : null}
						</div>
					))}
				</div>
			)}
		</div>
	);
};

const TVHub = ({
	active, settings = {}, updateSetting, rows, onAction, shell, leaving, error, registerKeyHandler, notice,
	onModeChange, resetToken
}) => {
	const galleryOn = settings.hubGallery === true;
	const simple = settings.hubSimpleTransition === true;

	const [start] = useState(() => startState(rows, shell, galleryOn, resetToken));
	const [mode, setMode] = useState(start.mode);
	const [shown, setShown] = useState(start.shown);
	const [focus, setFocus] = useState(start.focus);
	const [artIndex, setArtIndex] = useState(() => artworkOfDay());
	const [now, setNow] = useState(() => shiftedNow(settings.timeOffsetHours));
	const [visible, setVisible] = useState(pageVisible);

	// Everything the key handler reads, current at every render, so the handler itself never changes.
	const latest = useRef({});
	latest.current = {mode, shown, focus, rows, shell, leaving, notice, galleryOn, onAction, updateSetting};
	// Time of the last key, for the idle return; whether a key moved focus since the menu opened,
	// for the list freeze. Until then new data applies at once and with the default focus.
	const lastKeyAt = useRef(Date.now());
	// A kept focus counts as moved, so the first rows after the return do not reset it.
	const touched = useRef(Boolean(start.kept));

	// New rows, as the rules of section 7.4 allow them in. `fresh` gives the default focus.
	const applyRows = useCallback((fresh) => {
		const {rows: nextRows, shell: nextShell, shown: oldRows} = latest.current;
		const next = viewRows(nextRows, nextShell);
		setShown(next);
		setFocus((f) => (fresh ? defaultFocus(next) : reconcileFocus(next, f, focusIds(oldRows, f))));
	}, []);

	const openMenu = useCallback(() => {
		touched.current = false;
		lastKeyAt.current = Date.now();
		applyRows(true);
		setMode('menu');
	}, [applyRows]);

	const toGallery = useCallback(() => setMode('gallery'), []);

	const nextArt = useCallback((step) => setArtIndex((i) => (i + step + ARTWORKS.length) % ARTWORKS.length), []);

	// Hold OK, or 0 where a hold cannot be told from a press, switches gallery mode and shows it.
	const toggleGallery = useCallback(() => {
		const s = latest.current;
		if (s.leaving) return;
		if (s.mode === 'gallery') {
			s.updateSetting('hubGallery', false);
			openMenu();
		} else {
			s.updateSetting('hubGallery', true);
			setMode('gallery');
		}
	}, [openMenu]);

	const okPress = useRef(null);
	if (!okPress.current) {
		okPress.current = createOkPress({
			onShort: () => {
				const s = latest.current;
				if (s.leaving) return;
				if (s.mode === 'gallery') {
					if (s.notice) s.onAction({type: 'kickoff', item: s.notice.item, lineup: s.notice.lineup});
					else openMenu();
					return;
				}
				const action = actionAt(s.shown, s.focus);
				if (action) s.onAction(action);
			},
			onHold: () => toggleGallery()
		});
	}

	const handleKey = useCallback((e) => {
		const name = keyName(e);
		if (!name) return false;
		lastKeyAt.current = Date.now();
		const s = latest.current;
		if (s.mode === 'menu') touched.current = true;
		const ok = okPress.current;
		if (name === 'ok') {
			if (e.type === 'keyup') ok.keyup();
			else ok.keydown(e.repeat === true);
			return true;
		}
		// 0 acts on its release, once a press however long it is held.
		if (name === 'digit' && digitOf(e) === 0) {
			if (e.type === 'keyup') toggleGallery();
			return true;
		}
		if (e.type !== 'keydown') return true;

		const hasLive = s.shown.some((row) => row.id === 'live');
		if (s.leaving) {
			if (name === 'back') s.onAction({type: 'cancel'});
			return true;
		}
		if (s.mode === 'gallery') {
			if (name === 'up' || name === 'down') openMenu();
			else if (name === 'left') nextArt(-1);
			else if (name === 'right') nextArt(1);
			else if (name === 'guide' && hasLive) s.onAction({type: 'guide'});
			return true;
		}

		if (name === 'up' || name === 'down' || name === 'left' || name === 'right') {
			const moved = moveFocus(s.shown, s.focus, name);
			if (moved.row !== s.focus.row) {
				// Focus changes row: the frozen lists take new data now.
				const next = viewRows(s.rows, s.shell);
				setShown(next);
				setFocus(reconcileFocus(next, moved, focusIds(s.shown, moved)));
			} else {
				setFocus(moved);
			}
		} else if (name === 'digit') {
			const n = digitOf(e);
			const entry = n >= 1 && n <= 4 ? linesOf(s.shown[s.focus.row])[n - 1] : null;
			if (entry && entry.action) {
				setFocus({row: s.focus.row, line: n});
				s.onAction(entry.action);
			}
		} else if (name === 'back') {
			if (s.focus.line > 0) setFocus({row: s.focus.row, line: 0});
			else if (s.galleryOn) toGallery();
		} else if (name === 'exit') {
			if (s.galleryOn) toGallery();
		} else if (name === 'guide') {
			if (!s.shell && hasLive) s.onAction({type: 'guide'});
		}
		return true;
	}, [nextArt, openMenu, toGallery, toggleGallery]);

	// A press whose keyup goes elsewhere, as the page loses focus, is dropped rather than finished.
	useEffect(() => {
		const drop = () => okPress.current.reset();
		window.addEventListener('blur', drop);
		document.addEventListener('visibilitychange', drop);
		return () => {
			window.removeEventListener('blur', drop);
			document.removeEventListener('visibilitychange', drop);
		};
	}, []);

	// Registered and dropped in the same commit that changes `active`, so no key falls between.
	const registerRef = useRef(registerKeyHandler);
	registerRef.current = registerKeyHandler;
	useLayoutEffect(() => {
		if (!active || !registerRef.current) return undefined;
		const register = registerRef.current;
		const ok = okPress.current;
		register(handleKey);
		return () => {
			ok.reset();
			register(null);
		};
	}, [active, handleKey]);

	// Coming back to the hub opens the menu with the focus it had (section 7.4). A new reset token
	// opens it with the default focus, at once while active, else on the return.
	const wasActive = useRef(active);
	const seenToken = useRef(resetToken);
	const resetPending = useRef(false);
	useLayoutEffect(() => {
		if (seenToken.current !== resetToken) resetPending.current = true;
		seenToken.current = resetToken;
		if (active && resetPending.current) {
			resetPending.current = false;
			openMenu();
		} else if (active && !wasActive.current) {
			lastKeyAt.current = Date.now();
			applyRows(false);
			setMode('menu');
		}
		wasActive.current = active;
	}, [active, resetToken, applyRows, openMenu]);

	// The app's notice and Back rules read the mode, so it is reported in the same commit.
	const modeRef = useRef(onModeChange);
	modeRef.current = onModeChange;
	useLayoutEffect(() => {
		if (modeRef.current) modeRef.current(active ? mode : null);
	}, [active, mode]);
	useLayoutEffect(() => () => {
		if (modeRef.current) modeRef.current(null);
	}, []);

	// The focus outlives the unmount for the next mount with the same token.
	useEffect(() => {
		if (resetToken == null) return;
		kept = {token: resetToken, scope: scopeOf(shown), focus, ids: focusIds(shown, focus)};
	}, [resetToken, shown, focus]);

	// Focus stays on the hub, never on body, where Chromium 56 tends to drop it.
	const rootRef = useRef(null);
	useLayoutEffect(() => {
		const el = rootRef.current;
		if (!active || !el) return;
		const current = document.activeElement;
		if (!current || current === document.body || !document.body.contains(current)) el.focus();
	}, [active, mode]);

	// The settings switch turns gallery mode off while the gallery shows. Only a change of the
	// setting counts, so a hold that runs ahead of its own setting is not undone.
	const wasGalleryOn = useRef(galleryOn);
	useEffect(() => {
		if (wasGalleryOn.current && !galleryOn && latest.current.mode === 'gallery') openMenu();
		wasGalleryOn.current = galleryOn;
	}, [galleryOn, openMenu]);

	// Lists freeze while the user navigates (section 7.4). New data applies at once in the gallery,
	// before the first key, and the shell's switch applies at once, else after FREEZE_MS without a key.
	// Rows of another account or session apply at once, with the default focus.
	const shellRef = useRef(shell);
	useEffect(() => {
		const shellChanged = shellRef.current !== shell;
		shellRef.current = shell;
		if (scopeOf(rows) !== scopeOf(latest.current.shown)) {
			touched.current = false;
			applyRows(true);
			return undefined;
		}
		if (!active || mode === 'gallery' || !touched.current || shellChanged) {
			applyRows(!touched.current);
			return undefined;
		}
		let timer;
		const check = () => {
			const wait = FREEZE_MS - (Date.now() - lastKeyAt.current);
			if (wait > 0) timer = setTimeout(check, wait);
			else applyRows(false);
		};
		check();
		return () => clearTimeout(timer);
	}, [rows, shell, active, mode, applyRows]);

	// Back to the gallery after IDLE_MS without a key, only with gallery mode on.
	useEffect(() => {
		if (!active || !visible || leaving || mode !== 'menu' || !galleryOn) return undefined;
		let timer;
		const check = () => {
			const wait = IDLE_MS - (Date.now() - lastKeyAt.current);
			if (wait > 0) timer = setTimeout(check, wait);
			else setMode('gallery');
		};
		check();
		return () => clearTimeout(timer);
	}, [active, visible, leaving, mode, galleryOn]);

	// The clock, on the minute, only while it can be seen.
	useEffect(() => {
		if (!active || !visible) return undefined;
		let timer;
		const tick = () => {
			const date = shiftedNow(settings.timeOffsetHours);
			setNow(date);
			timer = setTimeout(tick, 60000 - (date.getSeconds() * 1000 + date.getMilliseconds()) + 50);
		};
		tick();
		return () => clearTimeout(timer);
	}, [active, visible, settings.timeOffsetHours]);

	// The gallery turns slowly through the paintings.
	useEffect(() => {
		if (!active || !visible || mode !== 'gallery') return undefined;
		const timer = setInterval(() => nextArt(1), ROTATE_MS);
		return () => clearInterval(timer);
	}, [active, visible, mode, artIndex, nextArt]);

	useEffect(() => {
		const onVisibility = () => setVisible(pageVisible());
		document.addEventListener('visibilitychange', onVisibility);
		return () => document.removeEventListener('visibilitychange', onVisibility);
	}, []);

	// The system screen saver stays off while the gallery shows (section 14). Released as the
	// gallery leaves, the page hides, the hub starts something or unmounts, so the player takes
	// the screen with nothing of the hub's left behind. Only a hold this view took is released.
	const awake = Boolean(active && visible && mode === 'gallery' && !leaving);
	useEffect(() => {
		if (!awake) return undefined;
		let held = false;
		let done = false;
		initVideo().then(() => {
			if (done) return;
			held = true;
			return keepScreenOn(true);
		}).catch(() => {});
		return () => {
			done = true;
			if (!held) return;
			try {
				keepScreenOn(false);
			} catch (err) {
				// The platform module never loaded, so nothing was held.
			}
		};
	}, [awake]);

	const art = ARTWORKS[artIndex];
	// The painting is released while another panel or the player shows (section 10).
	const artStyle = active ? {backgroundImage: `url(${art.src})`} : null;
	const cropStyle = active ? {backgroundImage: `url(${art.src})`, backgroundPosition: `${art.x}% 50%`} : null;
	const theme = wallTheme(settings.hubWall, now);

	const className = [
		css.hub,
		theme === 'dark' ? css.dark : css.light,
		mode === 'gallery' ? css.gallery : css.menuMode,
		simple ? css.simple : '',
		leaving ? css.leaving : ''
	].join(' ');

	return (
		<div ref={rootRef} className={className} tabIndex={-1} data-mode={mode} data-wall={theme}>
			<div className={css.wall} />
			<div className={css.frame}>
				<div key={art.id} className={css.art} style={artStyle} data-art={art.id} />
				<div className={css.cut} />
			</div>
			<div className={css.cardArt}>
				<div key={art.id} className={css.art} style={cropStyle} />
			</div>
			<div className={css.menu} aria-hidden={mode === 'gallery'}>
				<Clock date={now} clockDisplay={settings.clockDisplay} />
				<div className={css.date}>{dateLine(now)}</div>
				<div className={css.rows}>
					{shown.map((row, i) => (
						<Row
							key={row.id}
							row={row}
							open={i === focus.row}
							line={focus.line}
						/>
					))}
				</div>
				{error ? <div className={css.error}>{error}</div> : null}
			</div>
		</div>
	);
};

export default TVHub;

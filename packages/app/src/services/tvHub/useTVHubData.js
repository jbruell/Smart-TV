// The TV hub's data: the Live TV, Jellyfin and YouTube rows and the kickoff notice.
//
// Freshness (phase B 11.2): with the menu showing, rows recompute every 30 s from what is in hand
// and the guide and resume items refetch when older than 120 s. With the menu away but the
// feature on, one guide check every 120 s feeds the kickoff notice. While the page is hidden
// nothing runs, and the first visible tick refetches once.
//
// Every fetch belongs to one session, opened when the scope (server and account) starts and closed
// when it ends. A reply for a closed session is dropped, so a switch of user or server, or a gate
// that closes and reopens the same account, never shows a stale reply.
//
// The whole channel group is fetched, through the guide store's own batches of 50 channels. Closing
// the session disposes the store, which stops the remaining batches. With the menu away the group
// "All channels" reads the favourites only (backgroundGroup). Such a limited guide never fills the
// menu: the menu's return refetches the full group and shows the row as loading until then.
//
// Every row carries `scope`, the account and the session it belongs to, so the hub can tell rows
// of another account, or of the same account after a gate, from new data of the same session.

import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {api, getUserId} from '../jellyfinApi';
import {createLiveTvGuideStore} from '../liveTvGuideStore';
import {getLiveTvLastChannelId, loadLiveTvLastChannel} from '../liveTvLastChannel';
import {withoutBlockedItems} from '../parentalControls';
import {isBlockedNow} from '../blockedContentGate';
import {shiftedNow} from '../../utils/clock';
import {programEnd} from '../../utils/liveTvGuide';
import {backgroundGroup, buildRows, groupChannels, liveEvents, mergeJellyfinItems, newKickoffs} from './hubRows';

export const MENU_TICK_MS = 30000;
export const BACKGROUND_TICK_MS = 120000;
export const STALE_MS = 120000;
export const NOTICE_MS = 10000;
// A failed refresh keeps the last good guide this long, then the row reads "Guide not available".
const KEEP_GUIDE_MS = 10 * 60000;
const JELLYFIN_LIMIT = 5;
const ANNOUNCED_CAP = 500;

const pageVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

export const useTVHubData = ({enabled, menuActive, settings = {}, userId, serverId, allowLive, allowYouTube, shell}) => {
	const active = Boolean(enabled && !shell && userId && serverId);
	const scope = active ? `${serverId}|${userId}` : null;
	const offset = settings.timeOffsetHours;
	const noticesOn = active && allowLive && settings.hubNotices !== false;

	const [visible, setVisible] = useState(pageVisible);
	const [data, setData] = useState({scope: null, guide: null, guideAt: 0, library: null});
	const [now, setNow] = useState(() => shiftedNow(offset).getTime());
	const [notice, setNotice] = useState(null);

	const sessionRef = useRef(null);
	const menuRef = useRef(menuActive);
	menuRef.current = menuActive;
	// Whether the last guide fetch read the limited background group.
	const limitedRef = useRef(false);
	const fetchGuideRef = useRef(null);
	// Counts scope changes, a gate's close and reopen included, for the rows' `scope` tag.
	const epochRef = useRef({scope: undefined, n: 0});
	if (epochRef.current.scope !== scope) epochRef.current = {scope, n: epochRef.current.n + 1};
	const rowScope = `${scope}#${epochRef.current.n}`;
	const userRef = useRef(userId);
	userRef.current = userId;
	const settingsRef = useRef(settings);
	settingsRef.current = settings;
	const storeRef = useRef(null);
	const fetchedRef = useRef({guide: 0, library: 0});
	const inFlightRef = useRef({guide: null, library: null});
	// Kickoffs already announced, as `account:program`. It outlives gates, the shell and hidden
	// pages, so a resume or a flag toggle never announces the same kickoff again.
	const announcedRef = useRef(new Set());
	const queueRef = useRef([]);
	const noticeRef = useRef(null);
	const noticeTimerRef = useRef(null);

	const nowMs = useCallback(() => shiftedNow(settingsRef.current.timeOffsetHours).getTime(), []);

	const current = (session) => Boolean(session) && session === sessionRef.current;
	// The api module carries one signed-in account at a time. A fetch for another one would read
	// the wrong account's data, so it waits until the module has switched.
	const ownsApi = (session) => current(session) && String(getUserId()) === String(userRef.current);
	// In flight per kind, tagged with its session, so a late reply of an old session never clears
	// the flag of the current one.
	const finish = (kind, session) => {
		if (inFlightRef.current[kind] === session) inFlightRef.current[kind] = null;
	};

	const fetchGuide = useCallback(async () => {
		const session = sessionRef.current;
		if (!ownsApi(session) || inFlightRef.current.guide === session) return;
		const forScope = session.scope;
		const wanted = settingsRef.current.hubGroup;
		const groupKey = menuRef.current ? wanted : backgroundGroup(wanted);
		const limited = groupKey !== wanted;
		limitedRef.current = limited;
		inFlightRef.current.guide = session;
		fetchedRef.current.guide = Date.now();
		if (!storeRef.current || storeRef.current.session !== session) {
			storeRef.current?.store.dispose();
			storeRef.current = {session, store: createLiveTvGuideStore(api, {now: nowMs})};
		}
		const {store} = storeRef.current;
		try {
			await loadLiveTvLastChannel();
			await store.load({initialChannelIds: [], windowStart: nowMs(), livePosition: true});
			if (store.state !== 'ready') throw store.error || new Error('Guide not ready');
			const lastChannelId = getLiveTvLastChannelId();
			const group = groupChannels(store.channels, groupKey);
			const ids = group.map((channel) => channel.Id);
			if (lastChannelId && ids.indexOf(lastChannelId) < 0) ids.push(lastChannelId);
			await store.ensureProgramsForChannels(ids);
			if (!current(session)) return;
			const programs = new Map(ids.map((id) => [id, store.programsForChannel(id)]));
			const guide = {all: store.channels, group, lastChannelId, programsFor: (id) => programs.get(id) || [], limited};
			setData((prev) => ({...(prev.scope === forScope ? prev : {library: null}), scope: forScope, guide, guideAt: Date.now()}));
		} catch {
			if (!current(session)) return;
			setData((prev) => {
				const base = prev.scope === forScope ? prev : {library: null, guide: null, guideAt: 0};
				const keep = base.guide && !base.guide.failed && !(base.guide.limited && !limited) &&
					Date.now() - base.guideAt < KEEP_GUIDE_MS;
				return keep ? base : {...base, scope: forScope, guide: {failed: true}};
			});
		} finally {
			finish('guide', session);
			if (current(session)) {
				setNow(nowMs());
				// The menu came back while a limited fetch ran: fetch the full group now.
				if (limited && menuRef.current) fetchGuideRef.current();
			}
		}
	}, [nowMs]); // eslint-disable-line react-hooks/exhaustive-deps
	fetchGuideRef.current = fetchGuide;

	const fetchLibrary = useCallback(async () => {
		const session = sessionRef.current;
		if (!ownsApi(session) || inFlightRef.current.library === session) return;
		const forScope = session.scope;
		inFlightRef.current.library = session;
		fetchedRef.current.library = Date.now();
		let library;
		try {
			const [resume, nextUp] = await Promise.all([
				api.getResumeItems(JELLYFIN_LIMIT),
				api.getNextUp(JELLYFIN_LIMIT, null, settingsRef.current.nextUpMaxDays)
			]);
			const items = withoutBlockedItems(mergeJellyfinItems(resume?.Items, nextUp?.Items))
				.filter((item) => !isBlockedNow(item));
			library = {items};
		} catch {
			library = {failed: true};
		}
		finish('library', session);
		if (!current(session)) return;
		setData((prev) => ({...(prev.scope === forScope ? prev : {guide: null, guideAt: 0}), scope: forScope, library}));
	}, []); // eslint-disable-line react-hooks/exhaustive-deps

	// Scope change: close the old session and drop everything it fetched.
	useEffect(() => {
		sessionRef.current = scope ? {scope} : null;
		fetchedRef.current = {guide: 0, library: 0};
		limitedRef.current = false;
		setData({scope: null, guide: null, guideAt: 0, library: null});
		return () => {
			sessionRef.current = null;
			storeRef.current?.store.dispose();
			storeRef.current = null;
		};
	}, [scope]);

	useEffect(() => {
		if (typeof document === 'undefined') return undefined;
		const onChange = () => {
			const next = pageVisible();
			// The first tick after a return refetches once.
			if (next) fetchedRef.current = {guide: 0, library: 0};
			setVisible(next);
		};
		document.addEventListener('visibilitychange', onChange);
		return () => document.removeEventListener('visibilitychange', onChange);
	}, []);

	useEffect(() => {
		if (!active || !visible) return undefined;
		const wantGuide = allowLive && (menuActive || noticesOn);
		const tick = () => {
			const t = Date.now();
			const guideStale = t - fetchedRef.current.guide >= STALE_MS || (menuActive && limitedRef.current);
			if (wantGuide && guideStale) fetchGuide();
			if (menuActive && t - fetchedRef.current.library >= STALE_MS) fetchLibrary();
			setNow(nowMs());
		};
		tick();
		const id = setInterval(tick, menuActive ? MENU_TICK_MS : BACKGROUND_TICK_MS);
		return () => clearInterval(id);
	}, [active, visible, menuActive, allowLive, noticesOn, scope, fetchGuide, fetchLibrary, nowMs]);

	const own = data.scope === scope ? data : {guide: null, library: null};
	const conference = settings.hubConference == null ? 'Konferenz' : settings.hubConference;

	// A limited guide is for notices only; the menu waits for the full group.
	const menuGuide = menuActive && own.guide && own.guide.limited ? null : own.guide;
	const rows = useMemo(() => {
		if (!enabled) return [];
		const built = shell
			? buildRows({shell: true, allowLive, allowYouTube})
			: buildRows({shell: false, allowLive, allowYouTube, guide: menuGuide, library: own.library, now, conference});
		return built.map((row) => ({...row, scope: rowScope}));
	}, [enabled, shell, allowLive, allowYouTube, menuGuide, own.library, now, conference, rowScope]);

	const events = useMemo(() => (own.guide && !own.guide.failed
		? liveEvents({channels: own.guide.group, programsFor: own.guide.programsFor, now, conference})
		: []), [own.guide, now, conference]);

	const clearNoticeTimer = () => {
		clearTimeout(noticeTimerRef.current);
		noticeTimerRef.current = null;
	};

	const showNext = useCallback(() => {
		if (noticeRef.current) return;
		const t = nowMs();
		let next = queueRef.current.shift();
		while (next && next.end <= t) next = queueRef.current.shift();
		if (!next) return;
		const shown = {id: next.id, title: next.title, item: next.item, lineup: next.lineup};
		noticeRef.current = shown;
		setNotice({scope: next.scope, shown});
		noticeTimerRef.current = setTimeout(() => {
			noticeTimerRef.current = null;
			noticeRef.current = null;
			setNotice(null);
			showNext();
		}, NOTICE_MS);
	}, [nowMs]);

	const dismissNotice = useCallback(() => {
		clearNoticeTimer();
		noticeRef.current = null;
		setNotice(null);
		showNext();
	}, [showNext]);

	// Leaving the live state, or a change of account, drops the shown notice and the queue.
	const noticesLive = noticesOn && visible;
	useEffect(() => (noticesLive ? () => {
		clearNoticeTimer();
		queueRef.current = [];
		noticeRef.current = null;
		setNotice(null);
	} : undefined), [noticesLive, scope]);

	useEffect(() => {
		if (!noticesLive || !events.length) return;
		const announced = announcedRef.current;
		const key = (id) => `${scope}|${id}`;
		newKickoffs(events, {has: (id) => announced.has(key(id))}, now).forEach(({program, channel}) => {
			announced.add(key(program.Id));
			// Oldest out first, so the kickoffs on air now are never forgotten and announced again.
			if (announced.size > ANNOUNCED_CAP) announced.delete(announced.values().next().value);
			queueRef.current.push({
				scope,
				id: `kickoff:${program.Id}`,
				title: program.Name || channel.Name,
				item: channel,
				lineup: own.guide.group,
				end: programEnd(program)
			});
		});
		showNext();
	}, [events]); // eslint-disable-line react-hooks/exhaustive-deps

	// A notice of another account never renders, even for the one render before the reset runs.
	const shownNotice = enabled && noticesLive && notice && notice.scope === scope ? notice.shown : null;
	return {rows, notice: shownNotice, dismissNotice};
};

export default useTVHubData;

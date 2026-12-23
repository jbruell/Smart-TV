// Pure builders for the TV hub's three rows and its kickoff detection. No timers, no requests,
// so every rule of the Live TV and Jellyfin lists is testable with fixtures.

import $L from '@enact/i18n/$L';

import {channelInFilter, isCategoryFilter, programEnd, programStart} from '../../utils/liveTvGuide';

export const MAX_LINES = 4;
const MINUTE = 60000;
const TICKS_PER_MINUTE = 600000000;
// A program already this far in when it first shows is not a kickoff any more.
export const KICKOFF_RECENT_MS = 10 * MINUTE;

const minutesLeft = (end, now) => Math.max(1, Math.ceil((end - now) / MINUTE));

// A category key would keep every channel, so it falls back to the favourites.
export const groupChannels = (channels, group) => {
	const key = !group || isCategoryFilter(group) ? 'favorites' : group;
	return (channels || []).filter((channel) => channelInFilter(key, channel));
};

// The group the kickoff check reads while the menu is away. "All channels" would fetch the whole
// lineup's guide every 120 s behind playback, so the background reads the favourites instead.
export const backgroundGroup = (group) => (group === 'all' ? 'favorites' : group);

const conferenceTerms = (setting) => String(setting || '')
	.split(',').map((term) => term.trim().toLowerCase()).filter(Boolean);

const channelNumber = (channel) => {
	const n = parseFloat(channel?.ChannelNumber || channel?.Number);
	return Number.isFinite(n) ? n : Infinity;
};

// Sports or conference programs airing at `now` on the hub's channel group, ordered conference
// first, then earliest start, then channel number.
export const liveEvents = ({channels, programsFor, now, conference}) => {
	const terms = conferenceTerms(conference);
	const events = [];
	channels.forEach((channel) => {
		(programsFor(channel.Id) || []).forEach((program) => {
			if (!(programStart(program) <= now && programEnd(program) > now)) return;
			const title = String(program.Name || '');
			const isConference = terms.some((term) => title.toLowerCase().indexOf(term) >= 0);
			if (!isConference && program.IsSports !== true) return;
			events.push({program, channel, isConference});
		});
	});
	return events.sort((a, b) => (b.isConference - a.isConference) ||
		(programStart(a.program) - programStart(b.program)) ||
		(channelNumber(a.channel) - channelNumber(b.channel)));
};

// More than four items show three and an overview line as the fourth.
const capped = (entries, overview) => (entries.length > MAX_LINES
	? [...entries.slice(0, MAX_LINES - 1), overview]
	: entries);

const unreachable = (id, label) => ({
	id, label, summary: $L('Server not reachable'), entries: [], action: {type: 'retry'}
});

export const buildLiveRow = ({shell, guide, now, conference}) => {
	const label = $L('Live TV');
	if (shell) return unreachable('live', label);
	const guideAction = {type: 'guide'};
	if (!guide) return {id: 'live', label, summary: '', entries: [], action: guideAction};
	if (guide.failed) {
		return {id: 'live', label, summary: $L('Guide not available'), entries: [], action: guideAction};
	}
	const lineup = guide.group;
	const events = liveEvents({channels: lineup, programsFor: guide.programsFor, now, conference});
	if (events.length) {
		const entries = events.map(({program, channel}) => ({
			id: `live:${program.Id || `${channel.Id}:${program.StartDate}`}`,
			title: program.Name || channel.Name,
			detail: `${channel.Name} · ${minutesLeft(programEnd(program), now)} min ${$L('left')}`,
			action: {type: 'channel', item: channel, lineup}
		}));
		return {
			id: 'live', label, action: guideAction,
			summary: `${events.length} ${$L('live')}`,
			entries: capped(entries, {id: 'live:all', title: $L('All live events'), detail: '', action: guideAction})
		};
	}
	// No event: the last channel watched, if the lineup still carries it.
	const last = guide.lastChannelId && (guide.all || []).find((channel) => channel.Id === guide.lastChannelId);
	if (!last) return {id: 'live', label, summary: $L('No live events'), entries: [], action: guideAction};
	const airing = (guide.programsFor(last.Id) || []).find((p) => programStart(p) <= now && programEnd(p) > now);
	return {
		id: 'live', label, action: guideAction, summary: last.Name,
		entries: [{
			id: `live:channel:${last.Id}`,
			title: last.Name,
			detail: airing ? airing.Name : '',
			action: {type: 'channel', item: last, lineup: lineup.indexOf(last) >= 0 ? lineup : guide.all}
		}]
	};
};

const episodeLabel = (item) => (item.Type === 'Episode' && item.ParentIndexNumber != null && item.IndexNumber != null
	? `S${item.ParentIndexNumber}:E${item.IndexNumber}` : '');

const timeLeft = (item) => {
	const run = item.RunTimeTicks;
	const pos = item.UserData?.PlaybackPositionTicks;
	if (!(run > 0) || !(pos > 0) || pos >= run) return '';
	return `${Math.max(1, Math.round((run - pos) / TICKS_PER_MINUTE))} min ${$L('left')}`;
};

// Resume items first, then next up for series not already in the list.
export const mergeJellyfinItems = (resume, nextUp) => {
	const seen = new Set();
	const out = [];
	[...(resume || []), ...(nextUp || [])].forEach((item) => {
		if (!item?.Id) return;
		const key = item.SeriesId || item.Id;
		if (seen.has(item.Id) || seen.has(key)) return;
		seen.add(item.Id);
		seen.add(key);
		out.push(item);
	});
	return out;
};

export const buildJellyfinRow = ({shell, library}) => {
	const label = 'Jellyfin';
	if (shell) return unreachable('jellyfin', label);
	const browse = {type: 'browse'};
	if (!library) return {id: 'jellyfin', label, summary: '', entries: [], action: browse};
	if (library.failed) return {id: 'jellyfin', label, summary: $L('Not available'), entries: [], action: browse};
	const entries = library.items.map((item) => {
		const left = timeLeft(item);
		const detail = [episodeLabel(item), left || (item.Type === 'Episode' ? $L('Next episode') : '')].filter(Boolean).join(' · ');
		return {
			id: `jellyfin:${item.Id}`,
			title: item.SeriesName || item.Name,
			detail,
			action: {type: 'resume', item}
		};
	});
	const first = entries[0];
	return {
		id: 'jellyfin', label, action: browse,
		summary: first ? [first.title, timeLeft(library.items[0])].filter(Boolean).join(' · ') : $L('Nothing to continue'),
		entries: capped(entries, {id: 'jellyfin:all', title: $L('All in Jellyfin'), detail: '', action: browse})
	};
};

export const buildYouTubeRow = () => ({id: 'youtube', label: 'YouTube', summary: '', entries: [], action: {type: 'youtube'}});

// The shell's way out: sign in again or pick another server, next to Retry.
export const buildSignInRow = () => ({
	id: 'signin', label: $L('Sign in / change server'), summary: '', entries: [], action: {type: 'signIn'}
});

export const buildRows = ({shell, allowLive, allowYouTube, guide, library, now, conference}) => [
	allowLive && buildLiveRow({shell, guide, now, conference}),
	buildJellyfinRow({shell, library}),
	allowYouTube && buildYouTubeRow(),
	shell && buildSignInRow()
].filter(Boolean);

// Kickoffs among the current events: never announced in this scope, and started recently.
export const newKickoffs = (events, announced, now) => events.filter(({program}) =>
	!announced.has(program.Id) && now - programStart(program) <= KICKOFF_RECENT_MS);

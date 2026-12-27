// The state of the fast pages and what each key does to it. No screen and no server here.

import {pickEpisodePlayTarget} from '../utils/episodePlayTarget';

const MIN = 60000;
const HALF_HOUR = 30 * MIN;
export const WINDOW_MS = 210 * MIN;
export const GUIDE_MS = 36 * 60 * MIN;
const EXIT_MS = 3000;
const HOUR = 60 * MIN;
const NOTICE_MS = 10000;
const BAR_MS = 4000;
const NOTICE_LATE_MS = 10 * MIN;
const ARROWS = ['LEFT', 'UP', 'RIGHT', 'DOWN'];
export const PAGES = ['Now', 'Live TV', 'Movies', 'TV Shows', 'Anime', 'Search', 'Settings'];
const PAGE_KEYS = {RED: 'now', GREEN: 'live', YELLOW: 'movies', EXIT: 'live', GUIDE: 'live'};
export const GRIDS = ['all', 'genres', 'collections'];
export const LIBRARIES = {
	movies: {page: 'Movies', word: 'movies'},
	shows: {page: 'TV Shows', word: 'shows'},
	anime: {page: 'Anime', word: 'anime'}
};
export const FOLLOW = [
	{v: 'FC Arsenal', sp: 'Football', lg: 'Premier League', k: 'team', p: 3},
	{v: 'Darts World Championship', sp: 'Darts', lg: 'Darts World Championship', k: 'league', p: 3},
	{v: 'Snooker', sp: 'Snooker', k: 'sport', p: 2},
	{v: 'Bundesliga', sp: 'Football', lg: 'Bundesliga', k: 'league', p: 2},
	{v: 'NFL', sp: 'American football', lg: 'NFL', k: 'league', p: 1}
];

const LEVELS = [
	{p: 3, name: 'Must see', detail: 'First in Now, and a notice when it starts'},
	{p: 2, name: 'Interested', detail: 'In Now, below “Must see”'},
	{p: 1, name: 'If nothing else is on', detail: 'In Now, below the others'}
];

const plainText = (text) => (text || '').replace(/\s+/g, ' ').trim();
const two = (n) => String(n).padStart(2, '0');
export const clock = (ms) => {
	const d = new Date(ms);
	return `${two(d.getHours())}:${two(d.getMinutes())}`;
};
// Built from the calendar, so the hour stays right on a day the clock changes.
const timeOn = (ms, days = 0, hours = 0, minutes = 0) => {
	const d = new Date(ms);
	return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, hours, minutes).getTime();
};
export const dayName = (ms, now) => {
	if (ms < timeOn(now, 1)) return 'Today';
	return ms < timeOn(now, 2) ? 'Tomorrow' : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(ms).getDay()];
};

export const startLabel = (start, now) => {
	if (start < timeOn(now, 1)) return clock(start);
	if (start < timeOn(now, 1, 6)) return `tonight ${clock(start)}`;
	return `${dayName(start, now).toLowerCase()} ${clock(start)}`;
};
export const countOf = (number, one, many) => `${number} ${number === 1 ? one : many}`;

// ---- guide ----

const SPORTS = [
	['Volleyball', /volleyball/i], ['Darts', /\bdarts?\b/i], ['Snooker', /snooker/i], ['Handball', /handball/i],
	['American football', /\bNFL/i], ['Basketball', /basketball|\bNBA/i], ['Ice hockey', /eishockey|\bNHL/i],
	['Tennis', /tennis|\bW?ATP|\bWTA/i],
	['Motorsport', /formel|\bF[123]\b|motogp|indycar|\bWRC|rally|motorsport|GTWC/i],
	['Winter sport', /\bski|biathlon|vierschanzen|milano cortina/i],
	['Cycling', /cyclocross|radsport|cycling|mountainbike/i],
	['Football', /fußball|bundesliga|\bPL:|\bBL:|laliga|serie a\b|ligue 1|uefa/i]
];
const TEAM_SPORTS = ['Football', 'Handball', 'Basketball', 'Ice hockey', 'American football', 'Tennis', 'Darts', 'Volleyball'];
const LEAGUES = {PL: 'Premier League', BL: 'Bundesliga', '2. BL': '2. Bundesliga'};

const sportOf = (title, episode, raw) => {
	const genre = (raw.Genres || []).some((name) => /sport/i.test(name));
	// Sport1, Eurosport and RTL's NFL nights come without a genre.
	if (!genre && !/sport/i.test(raw.ChannelName || '') && !/^NFL\b/.test(title)) return null;
	const found = SPORTS.find(([, words]) => words.test(title)) || SPORTS.find(([, words]) => words.test(episode));
	return found ? found[0] : (genre ? 'Other sport' : null);
};

// "Live PL: A - B, 17. Spieltag" is shown as "A – B" with "Premier League" and "17. Spieltag" beside it.
const splitSportTitle = (title, sport, episode) => {
	const bare = title.replace(/^Live\s+/, '');
	const parts = bare.match(/^([^:]+?)(?: \d\d\/\d\d)?\s*:\s*(.*)$/);
	let league = parts ? LEAGUES[parts[1].trim()] || parts[1].trim() : '';
	const rest = (parts ? parts[2] : bare).split(' : ').pop();
	const match = (home, away, info = '') => ({
		title: `${home.trim()} – ${away.trim()}`, teams: [home.trim(), away.trim()], league, info: info.trim()
	});
	if (/^NFL LIVE\b/i.test(title)) {
		league = 'NFL';
		const game = episode.match(/([^:]+?)\s+(?:at|@)\s+([^:,]+)$/);
		const played = episode.match(/week (\d+)/i);
		return game ? match(game[1], game[2], played ? `Week ${played[1]}` : '') : {title: bare, league};
	}
	// "Darts Live - WM 3. Runde" names a programme, not two sides.
	const named = /^\S+ Live - /i.test(bare);
	const teams = !named && TEAM_SPORTS.includes(sport) && rest.match(/^(.+?)\s+[-@]\s+([^,:]+)(?:,\s*(.*))?$/);
	const real = teams && !/^Tag \d+|Analyse/.test(teams[1]);
	if (sport === 'Darts' && /world darts|\bWM\b/i.test(`${title} ${episode}`)) {
		league = 'Darts World Championship';
		if (!real) {
			const day = rest.match(/^Tag (\d+)\s*-\s*Session (\d+)/);
			const round = rest.match(/\d+\. Runde/);
			return {title: league, league, info: day ? `Day ${day[1]}, session ${day[2]}` : round ? round[0] : ''};
		}
	}
	if (sport === 'Snooker' && /^snooker$/i.test(league)) return {title: `Snooker ${rest.trim()}`, league: rest.trim(), info: episode};
	if (real) return match(teams[1], teams[2], teams[3]);
	const week = league === 'NFL' && bare.match(/^(.*), (Week \d+)$/i);
	return week ? {title: week[1], league, info: week[2]} : {title: bare, league};
};

export const parseProgram = (raw) => {
	const name = (raw.Name || '').trim();
	const episode = (raw.EpisodeTitle || '').trim();
	const sport = sportOf(name, episode, raw);
	const announced = /^Es folgt/.test(name);
	const live = Boolean(sport) && /\blive\b/i.test(name) && !announced;
	return {
		id: raw.Id,
		channelId: raw.ChannelId,
		title: name,
		episode,
		start: Date.parse(raw.StartDate),
		end: Date.parse(raw.EndDate),
		overview: plainText(raw.Overview).slice(0, 300),
		sport,
		live,
		// Eurosport never says whether it is live or a replay.
		onTv: Boolean(sport) && !announced && !/\blive\b/i.test(name) && /eurosport/i.test(raw.ChannelName || ''),
		teams: [],
		league: '',
		info: '',
		...(sport && !announced ? splitSportTitle(name, sport, episode) : null)
	};
};

export const programAt = (programs, channel, at) => (programs[channel.Id] || []).find((p) => p.start <= at && p.end > at) || null;

// The player keeps the lineup it got, while the guide builds new ones all the time.
const bouquetNames = new WeakMap();

export const lineups = (channels, programs, now) => {
	const tags = {};
	channels.forEach((channel) => (channel.Tags || []).forEach((tag) => {
		(tags[tag] = tags[tag] || []).push(channel);
	}));
	const known = (channel) => Boolean((programs[channel.Id] || []).length);
	const guide = channels.some(known);
	const all = [
		{name: 'All channels', channels: channels.filter((channel) => !guide || programAt(programs, channel, now))},
		...Object.keys(tags).sort((a, b) => a.localeCompare(b)).map((name) => ({
			name,
			channels: [...tags[name].filter(known), ...tags[name].filter((channel) => !known(channel))]
		}))
	];
	all.forEach((bouquet) => bouquetNames.set(bouquet.channels, bouquet.name));
	return all;
};

// ---- events ----

const sameEvent = (a, b) => a.sport === b.sport && a.title === b.title && Math.abs(a.start - b.start) < 40 * MIN;
const todayEnds = (now) => timeOn(now, 1, 6);

const fitOf = (entry, event) => {
	if (entry.sp !== event.sport) return 0;
	if (entry.k === 'sport') return 1;
	return entry.k === 'league' ? event.league === entry.v && 2 : event.teams.includes(entry.v) && 3;
};
// The best follow that fits: its level first, then team before competition before sport.
const followOf = (follow, event) => follow.reduce((best, entry, index) => {
	const fit = fitOf(entry, event);
	const score = fit && entry.p * 10 + fit;
	return score && (!best || score > best.score) ? {score, index} : best;
}, null);

// `first` is the earliest start of an event that runs on several channels.
const collectEvents = (channels, programs, now) => {
	const found = [];
	const shownOn = [];
	// The running ones first, so an event is named after a channel that shows it now.
	[true, false].forEach((running) => channels.forEach((channel) => (programs[channel.Id] || []).forEach((program) => {
		if (!(program.live || program.onTv) || program.end <= now || (program.start <= now) !== running) return;
		// A coming Live programme stays apart from a running replay, which may show nothing.
		const at = found.findIndex((event) => sameEvent(event, program) && (running || !program.live || event.live || event.start > now));
		if (at < 0) {
			found.push({...program, channel, count: 1, first: program.start});
			shownOn.push([channel.Id]);
			return;
		}
		if (!shownOn[at].includes(channel.Id)) shownOn[at].push(channel.Id);
		// A channel that says Live names the event, not one that may show a replay.
		const better = program.live && !found[at].live;
		// A replay that also runs does not make a Live event start earlier.
		const first = program.live === found[at].live ? Math.min(found[at].first, program.start) : found[at].first;
		found[at] = {...(better ? {...program, channel, first: program.start} : {...found[at], first}), count: shownOn[at].length};
	})));
	return found;
};

const rankEvents = (events, follow, now) => {
	const ranked = events
		.map((event, order) => ({event, order, by: followOf(follow, event)}))
		.filter(({by}) => by);
	const on = ranked
		.filter(({event}) => event.start <= now)
		.sort((a, b) => b.event.live - a.event.live || b.by.score - a.by.score || a.by.index - b.by.index || a.order - b.order)
		.map(({event}) => event);
	const coming = ranked
		.filter(({event}) => event.start > now && event.live)
		.sort((a, b) => a.event.start - b.event.start || a.order - b.order)
		.map(({event}) => event);
	const today = coming.filter((event) => event.start < todayEnds(now));
	return {on, later: today.length || on.length ? today : coming.slice(0, 1)};
};

export const findEvents = (channels, programs, follow, now) => rankEvents(collectEvents(channels, programs, now), follow, now);

const eventsOf = (state) => {
	const {channels, programs, now} = state;
	const minute = Math.floor(now / MIN);
	if (state.events?.minute !== minute || state.events.programs !== programs) {
		state.events = {minute, programs, all: collectEvents(channels, programs, now)};
	}
	return state.events.all;
};

// ---- follow ----

const sameEntry = (a, b) => a.k === b.k && a.v === b.v && a.sp === b.sp;
export const removeFollow = (follow, entry) => follow.filter((other) => !sameEntry(other, entry));
export const setFollow = (follow, entry, p) => [...removeFollow(follow, entry), {...entry, p}];
const levelOf = (state, entry) => state.follow.find((other) => sameEntry(other, entry))?.p;
const markOf = (state, entry) => LEVELS.find(({p}) => p === levelOf(state, entry))?.name || '';

// A live event comes before a possible replay, and both before the next one.
export const nextEventOf = (state, entry) => {
	const turn = (event) => (event.start > state.now ? 2 : Number(!event.live));
	return eventsOf(state).filter((event) => fitOf(entry, event)).sort((a, b) => turn(a) - turn(b) || a.start - b.start)[0] || null;
};
const nextText = (state, entry) => {
	const event = nextEventOf(state, entry);
	if (!event) return 'Nothing in the guide for the next days';
	if (event.start > state.now) return `Next: ${startLabel(event.start, state.now)}, ${event.title}`;
	return `${event.live ? 'Live now' : 'On TV'}: ${event.title}`;
};

// All sports, competitions and teams that the guide or the follow list names.
const entriesOf = (state) => {
	const {programs, follow} = state;
	if (state.names?.programs !== programs || state.names.follow !== follow) {
		const found = {};
		const add = (k, v, sp, lg) => {
			if (v) found[[k, sp, lg, v].join('|')] = {v, sp, lg: lg || undefined, k};
		};
		const addAll = (sp, lg, teams) => {
			add('sport', sp, sp);
			add('league', lg, sp, lg);
			teams.forEach((team) => add('team', team, sp, lg));
		};
		Object.keys(programs).forEach((id) => programs[id].filter((program) => program.live || program.onTv)
			.forEach(({sport, league, teams}) => addAll(sport, league, teams)));
		follow.forEach(({v, sp, lg, k}) => addAll(sp, k === 'league' ? v : lg, k === 'team' ? [v] : []));
		state.names = {programs, follow, all: Object.keys(found).map((id) => found[id]).sort((a, b) => a.v.localeCompare(b.v))};
	}
	return state.names.all;
};

// The sport event that runs on this channel now.
const eventOn = (state, channel) => {
	const program = programAt(state.programs, channel, state.now);
	return (program && eventsOf(state).find((event) => event.start <= state.now && sameEvent(event, program))) || null;
};
const eventOnScreen = (state) => (state.over?.live ? eventOn(state, state.over.item) : null);

const eventName = ({sport, title, teams}) => [sport, ...(teams.length ? [...teams].sort() : [title])].join('|');
// A day ends at six in the morning.
const dayOf = ({first}) => timeOn(first - 6 * HOUR);
// A Live programme goes on with one that ran in the hour before it. Any other may be a replay, so one notice a day is enough.
const isOldNews = ({noticed, ran}, event) => {
	const name = eventName(event);
	if (event.live) {
		return ran.some((other) => other.name === name && other.first < event.first && other.end > event.first - HOUR) ||
			noticed.some((other) => other.name === name && other.live && Math.abs(other.first - event.first) < HOUR);
	}
	return [...ran, ...noticed].some((other) => other.name === name && dayOf(other) === dayOf(event));
};
// Says which must-see events have just started.
export const dueNotice = (state) => {
	const {now, follow} = state;
	eventsOf(state).filter(({first, live}) => live && first <= now).forEach((event) => {
		const {first, end} = event;
		const name = eventName(event);
		if (!state.ran.some((other) => other.name === name && other.first === first && other.end === end)) state.ran.push({name, first, end});
	});
	if (state.settings.fastNotice === false) return null;
	const due = eventsOf(state)
		.filter(({first, end}) => first > state.startedAt && first <= now && now - first <= NOTICE_LATE_MS && end > now)
		.map((event) => ({event, by: followOf(follow, event)}))
		.filter(({event, by}) => by && follow[by.index].p === 3 && !isOldNews(state, event))
		.sort((a, b) => b.by.score - a.by.score || a.by.index - b.by.index)
		.map(({event}) => event);
	state.noticed = [...state.noticed, ...due.map((event) => ({name: eventName(event), first: event.first, live: event.live}))];
	const watched = eventOnScreen(state);
	const news = due.filter((event) => event !== watched);
	if (!news.length) return null;
	state.notice = {event: news[0], more: news.length - 1, until: now + NOTICE_MS};
	return state.notice;
};
export const noticeText = ({follow, notice: {event, more}}) =>
	`${follow[followOf(follow, event).index].v} has started${more ? `, and ${more} more` : ''}`;

// ---- board ----

// Stands for an event in the tile that opens My sports.
const CHOOSE = {id: 'sports'};

const boardTiles = (on, later) => {
	const main = on.length ? on : later.slice(0, 1);
	const tile = (event, big, late, x, y, w, h) => ({id: event.id, event, big, late, x, y, w, h});
	return [
		...main.map((event, i) => (i
			? tile(event, false, false, 400 + (i - 1) % 2 * 482, 408 + Math.floor((i - 1) / 2) * 184, 466, 172)
			: tile(event, true, false, 400, 112, 948, 280))),
		...later.slice(on.length ? 0 : 1).map((event, i) => tile(event, false, true, 1388, 112 + i * 122, 452, 112))
	];
};

export const boardOf = (state) => {
	const minute = Math.floor(state.now / MIN);
	let board = state.board;
	if (!board || board.minute !== minute || board.programs !== state.programs || board.follow !== state.follow || board.sport !== state.sport) {
		const {on, later} = rankEvents(eventsOf(state), state.follow, state.now);
		const sports = [...on, ...later].map((event) => event.sport).filter((sport, i, all) => all.indexOf(sport) === i);
		if (!sports.includes(state.sport)) state.sport = '';
		const only = (events) => (state.sport ? events.filter((event) => event.sport === state.sport) : events);
		const running = only(on);
		const tiles = boardTiles(running, only(later));
		board = state.board = {
			minute, programs: state.programs, follow: state.follow, sport: state.sport, sports, tiles,
			choose: {id: CHOOSE.id, event: CHOOSE, big: false, late: true, x: 1388, y: 112 + tiles.filter((tile) => tile.late).length * 122, w: 452, h: 112},
			title: running.length ? 'On now' : tiles.length ? 'Nothing live. Next:' : ''
		};
	}
	return board;
};

export const placesOf = (state) => {
	const board = boardOf(state);
	return [...board.tiles, board.choose];
};

// The focus stays with its event while the board holds it, also when another channel names it now.
export const eventFocus = (state) => {
	const tiles = placesOf(state);
	const {pick} = state;
	let at = pick ? tiles.findIndex((tile) => tile.id === pick.id) : -1;
	if (at < 0 && pick) at = tiles.findIndex((tile) => sameEvent(tile.event, pick));
	at = Math.max(0, at);
	// The first event that arrives gets the focus.
	state.pick = tiles.length > 1 ? tiles[at].event : null;
	return at;
};

// ---- movies ----

const BLUR_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
const NEUTRAL_TINT = '26,26,30';

// The average colour of the picture is in its BlurHash, so no picture has to be read for it.
export const tintOf = (raw) => {
	const hashes = raw.ImageBlurHashes || {};
	const group = hashes.Backdrop || hashes.Primary || {};
	const hash = group[Object.keys(group)[0]];
	if (!hash || hash.length < 6) return NEUTRAL_TINT;
	let value = 0;
	for (let i = 2; i < 6; i++) value = value * 83 + BLUR_DIGITS.indexOf(hash[i]);
	const rgb = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
	const scale = Math.min(1, 40 / Math.max(...rgb, 1)) * 0.8;
	return rgb.map((part) => Math.round(8 + part * scale)).join(',');
};

const GENRE_NAMES = {'science fiction': 'Science Fiction', 'super power': 'Fantasy'};
const genresOf = (raw) => (raw.Genres || [])
	.map((name) => GENRE_NAMES[name] || name.charAt(0).toUpperCase() + name.slice(1))
	.filter((name, i, all) => all.indexOf(name) === i);

const progressOf = (data, runtime) => {
	const ticks = data?.PlaybackPositionTicks || 0;
	const pos = ticks && runtime ? ticks / runtime * 100 : (ticks && data.PlayedPercentage) || 0;
	return {ticks, pos: Math.min(100, pos), played: Boolean(data?.Played)};
};

const minutesOf = (raw) => Math.floor((raw.RunTimeTicks || 0) / 600000000);

// A movie or a show.
export const parseMovie = (raw) => ({
	id: raw.Id,
	title: raw.Name || '',
	series: raw.Type === 'Series',
	unplayed: raw.UserData?.UnplayedItemCount || 0,
	// Stays as the server listed it when `played` changes.
	listedPlayed: Boolean(raw.UserData?.Played),
	year: raw.ProductionYear,
	min: minutesOf(raw),
	rating: raw.CommunityRating || 0,
	critics: raw.CriticRating || 0,
	age: raw.OfficialRating || '',
	genres: genresOf(raw),
	added: raw.DateCreated || '',
	...progressOf(raw.UserData, raw.RunTimeTicks),
	overview: plainText(raw.Overview),
	tint: tintOf(raw),
	raw
});

export const parseEpisode = (raw) => ({
	id: raw.Id,
	showId: raw.SeriesId,
	title: raw.Name || '',
	season: raw.ParentIndexNumber ?? 1,
	number: raw.IndexNumber,
	min: minutesOf(raw),
	overview: plainText(raw.Overview),
	...progressOf(raw.UserData, raw.RunTimeTicks),
	raw
});

const isStarted = (episode) => !episode.played && episode.ticks > 0;
const seasonName = (season) => (season ? `Season ${season}` : 'Specials');
export const DOT = '  ·  ';
export const joined = (facts) => facts.filter(Boolean).join(DOT);
export const duration = (min) => (min > 59 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);
export const placeOf = ({season, number}) => `${seasonName(season)}${number ? `, episode ${number}` : ''}`;

// For a film or an episode as the server sends it.
export const filmTitle = (film) => (film.Type === 'Episode' && film.SeriesName) || film.Name || '';
export const filmLine = (film) => {
	if (film.Type === 'Episode') return `${placeOf({season: film.ParentIndexNumber ?? 1, number: film.IndexNumber})}: ${film.Name}`;
	const min = Math.floor((film.RunTimeTicks || 0) / 600000000);
	return joined([film.ProductionYear && String(film.ProductionYear), min && duration(min)]);
};

export const pickEpisode = (episodes, nextUpId) => {
	const regular = episodes.filter((episode) => episode.season);
	const list = regular.length ? regular : episodes;
	const nextUp = list.find((episode) => episode.id === nextUpId);
	const raw = pickEpisodePlayTarget(list.map((episode) => episode.raw), nextUp?.raw);
	return list.find((episode) => episode.raw === raw) || null;
};

const ROW_LIMIT = 18;
const SHOW_LIMIT = 12;
const PER_LINE = 6;
const GENRES_PER_LINE = 4;
const sortKey = (title) => title.replace(/^(The|A|An) /i, '');
const byTitle = (a, b) => sortKey(a.title).localeCompare(sortKey(b.title));
const byRating = (a, b) => b.rating - a.rating || byTitle(a, b);
const byAdded = (a, b) => (a.added < b.added ? 1 : a.added > b.added ? -1 : byTitle(a, b));
const SORTS = {'A to Z': byTitle, Newest: byAdded, 'Best rated': byRating};
const SHOWS = ['All', 'Not watched', 'Watched'];

const indexById = (movies) => movies.reduce((all, movie) => {
	all[movie.id] = movie;
	return all;
}, {});
const boxMovies = (box, byId) => box.items.map((item) => byId[item.id || item]).filter(Boolean);
const boxCard = (box, byId) => ({...box, box: true, count: boxMovies(box, byId).length});
// The collections with a title in this library. They count the titles of all libraries.
const boxCards = (boxes, byId, all) => boxes.filter((box) => boxMovies(box, byId).length).map((box) => boxCard(box, all));
const lines = (title, items, kind = 'poster', size = PER_LINE) => {
	const out = [];
	for (let i = 0; i < items.length; i += size) out.push({title: i ? '' : title, kind, items: items.slice(i, i + size)});
	return out;
};

export const movieRows = (movies, boxes, every = indexById(movies)) => {
	if (!movies.length) return [];
	const byId = indexById(movies);
	const fresh = movies.filter((m) => !m.played);
	const next = boxes.map((box) => {
		const all = boxMovies(box, byId);
		return all.some((m) => m.played) && all.find((m) => !m.played);
	}).filter(Boolean);
	return [
		{title: 'Continue', kind: 'poster', items: movies.filter((m) => m.pos > 0)},
		{title: 'New, not watched', kind: 'poster', items: fresh.slice().sort(byAdded).slice(0, ROW_LIMIT)},
		{title: 'Next in a collection you started', kind: 'poster', items: next},
		{title: 'Best rated, not watched', kind: 'poster', items: fresh.slice().sort(byRating).slice(0, ROW_LIMIT)},
		{title: 'Short evening: under 100 minutes', kind: 'poster', items: fresh.filter((m) => m.min > 50 && m.min < 100).sort(byRating).slice(0, ROW_LIMIT)},
		{title: 'Collections', kind: 'poster', items: boxCards(boxes, byId, every)}
	].filter((row) => row.items.length);
};

const showRows = (shows, next) => {
	const byId = indexById(shows);
	const shown = {};
	const episodes = next.filter(({showId, played}) => {
		const parent = byId[showId];
		// After a new mark on the show, the next episode that came with it is no longer true.
		if (played || !parent || parent.played !== parent.listedPlayed || shown[showId]) return false;
		shown[showId] = true;
		return true;
	});
	return [
		{title: 'Next episode', kind: 'episode', items: episodes.map((episode) => {
			const parent = byId[episode.showId];
			return {...episode, show: parent, name: parent.title, sub: placeOf(episode)};
		})},
		{title: 'More with new episodes', kind: 'poster', items: shows.filter(({id, unplayed, played}) => unplayed && !played && !shown[id])},
		{title: 'New in the library', kind: 'poster', items: shows.slice().sort(byAdded).slice(0, SHOW_LIMIT)},
		{title: 'Best rated', kind: 'poster', items: shows.slice().sort(byRating).slice(0, SHOW_LIMIT)}
	].filter((row) => row.items.length);
};

const genreCounts = (movies) => {
	const counts = {};
	movies.forEach((movie) => movie.genres.forEach((name) => {
		counts[name] = (counts[name] || 0) + 1;
	}));
	return Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b)).map((value) => ({value, count: counts[value]}));
};

const genreRows = (movies) => lines('', genreCounts(movies).map(({value, count}) => ({
	id: value, title: value, count, posters: movies.filter((movie) => movie.genres.includes(value)).sort(byRating).slice(0, 2)
})), 'genre', GENRES_PER_LINE);

export const titlesOf = (state) => state[state.library] || [];
export const filterOf = (state) => state.filters[state.library];
const setFilter = (state, changes) => {
	state.filters = {...state.filters, [state.library]: {...filterOf(state), ...changes}};
};
const everyTitle = (state) => [...(state.movies || []), ...(state.shows || []), ...(state.anime || [])];
// Until the libraries are known there can be one with anime.
export const hasAnime = (state) => Boolean(state.anime || !state.shows);

// The filtered titles as posters. A collection stands for two or more of its titles.
const allRows = (state, page) => {
	const {genre, sort, show: seen} = filterOf(state);
	const found = titlesOf(state)
		.filter((m) => (genre === 'All' || m.genres.includes(genre)) && (seen === 'All' || m.played === (seen === 'Watched')))
		.sort(SORTS[sort]);
	page.count = found.length;
	let cards = found;
	if (state.onePoster) {
		const all = indexById(everyTitle(state));
		const matching = indexById(found);
		const grouped = {};
		state.boxes.forEach((box) => {
			const inside = boxMovies(box, matching).filter((movie) => !grouped[movie.id]);
			if (inside.length < 2) return;
			const card = boxCard(box, all);
			inside.forEach((movie) => {
				grouped[movie.id] = card;
			});
		});
		cards = found.map((movie) => grouped[movie.id] || movie).filter((card, i, list) => list.indexOf(card) === i);
		if (sort === 'A to Z') cards.sort(byTitle);
	}
	const filter = (id, title, value) => ({id, title, value});
	return [
		{title: '', kind: 'filter', items: [filter('genre', 'Genre', genre), filter('sort', 'Sort', sort), filter('show', 'Show', seen)]},
		...lines('', cards)
	];
};

export const minutesLeft = (movie) => `${Math.round(movie.min * (100 - movie.pos) / 100)} min left`;
export const isFavourite = (movie) => Boolean(movie.raw?.UserData?.IsFavorite);

export const openSeason = (state, page) => {
	const {episodes = [], play} = state.details[page.id] || {};
	return episodes.some((episode) => episode.season === page.season) ? page.season : (play || episodes[0])?.season;
};

const playActions = (movie, play) => {
	const action = (id, title) => [{id, title}];
	if (movie.series) {
		if (!play) return action('restart', 'Play');
		const place = placeOf(play).toLowerCase();
		return isStarted(play) ? action('continue', `Continue ${place}`) : action('restart', `Play ${place}`);
	}
	return movie.pos > 0
		? [...action('continue', `Continue, ${minutesLeft(movie)}`), ...action('restart', 'Play from the beginning')]
		: action('restart', 'Play');
};

const episodeRows = (state, page, movie) => {
	const {episodes = [], play} = state.details[movie.id] || {};
	const current = openSeason(state, page);
	const inSeason = (season) => episodes.filter((episode) => episode.season === season);
	const seasons = episodes.map((episode) => episode.season).filter((season, i, all) => all.indexOf(season) === i)
		.sort((a, b) => (a || Infinity) - (b || Infinity));
	const shown = inSeason(current);
	return [
		{title: 'Seasons', kind: 'season', start: seasons.indexOf(current), items: seasons.length > 1 ? seasons.map((season) => ({
			id: `season-${season}`, title: seasonName(season), season, count: inSeason(season).length
		})) : []},
		{title: seasons.length > 1 ? '' : 'Episodes', kind: 'episode', start: Math.max(0, shown.findIndex((episode) => episode.id === play?.id)),
			items: shown.map((episode) => ({
				...episode, show: movie, name: `${episode.number ? `${episode.number}. ` : ''}${episode.title}`, sub: episode.min ? `${episode.min} min` : '', seen: episode.played
			}))}
	];
};

const titleRows = (state, page) => {
	const movie = movieById(state, page.id); // eslint-disable-line no-use-before-define
	if (!movie) return [];
	const details = state.details[movie.id] || {};
	const byId = indexById(everyTitle(state));
	const box = state.boxes.find((entry) => boxMovies(entry, byId).includes(movie));
	const inBox = box ? boxMovies(box, byId) : [];
	const action = (id, title) => ({id, title});
	return [
		{title: '', kind: 'action', items: [
			...playActions(movie, details.play),
			action('watched', movie.played ? 'Mark as not watched' : 'Mark as watched'),
			action('favourite', isFavourite(movie) ? 'Remove favourite' : 'Add to favourites')
		]},
		...(movie.series ? episodeRows(state, page, movie) : []),
		{title: 'Cast', kind: 'cast', items: details.cast || []},
		{title: box && `${box.title} collection`, kind: 'poster', items: inBox.length > 1 ? inBox : []},
		{title: 'Similar in your library', kind: 'poster', items: (details.similar || []).map((id) => byId[id]).filter(Boolean)}
	].filter((row) => row.items.length);
};

// ---- search ----

export const LETTERS = ['', '', 'abc', 'def', 'ghi', 'jkl', 'mno', 'pqrs', 'tuv', 'wxyz'];
const MAX_TYPED = 18;
const KEY_ROW = {title: '', kind: 'key', items: LETTERS.slice(1).map((_, i) => ({id: String(i + 1)}))};
const KEY_OF = LETTERS.reduce((keys, letters, digit) => {
	`${digit > 1 ? digit : ''}${letters}`.split('').forEach((char) => {
		keys[char] = String(digit);
	});
	return keys;
}, {});
// NFD does not split these.
const PLAIN = {ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd'};
const BETWEEN_WORDS = /[\s!-&(-/:-@[-`{-~\u2010-\u2018\u201a-\u2027]+/;

const typings = new Map();
// The keys for a text, and where its words start in them.
const typingOf = (text) => {
	let typing = typings.get(text);
	if (!typing) {
		typing = {keys: '', starts: []};
		text.toLowerCase().normalize('NFD').replace(/[ßæœøłđ]/g, (char) => PLAIN[char]).split(BETWEEN_WORDS).forEach((word) => {
			const keys = word.split('').map((char) => KEY_OF[char] || '').join('');
			if (keys) typing.starts.push(typing.keys.length);
			typing.keys += keys;
		});
		typings.set(text, typing);
	}
	return typing;
};

// The first word that fits decides the order, then `compare`.
const findTyped = (items, text, nameOf, compare) => {
	const places = [];
	items.forEach((item) => {
		// Also without a text, so that the first key does not wait for thousands of names.
		const {keys, starts} = typingOf(nameOf(item));
		const at = text ? starts.findIndex((start) => keys.startsWith(text, start)) : -1;
		if (at >= 0) (places[at] = places[at] || []).push(item);
	});
	return [].concat(...places.filter(Boolean).map((found) => (compare ? found.sort(compare) : found)));
};

const followId = ({k, v, sp}) => [k, v, sp].join(':');

const searchRows = (state, {text}) => {
	const {now, channels, programs} = state;
	const listOf = (channel) => programs[channel.Id] || [];
	const had = {};
	const programmes = findTyped(
		[].concat(...channels.map(listOf)), text, ({title, league}) => (league ? `${title} ${league}` : title), (a, b) => a.start - b.start
	).filter(({title, end}) => {
		if (end <= now || had[title] || /^Es folgt/.test(title)) return false;
		had[title] = true;
		return true;
	});
	const follows = findTyped(entriesOf(state), text, ({v}) => v).filter((entry, i, all) => all.findIndex((other) => sameEntry(other, entry)) === i);
	const kinds = {team: 'team', league: 'competition', sport: 'sport'};
	return [
		KEY_ROW,
		{title: 'Movies, shows and anime', kind: 'poster', items: findTyped(everyTitle(state), text, ({title}) => title).slice(0, 14)},
		{title: 'Teams and competitions', kind: 'follow', items: follows.slice(0, 8).map((entry) => {
			const mark = markOf(state, entry);
			return {id: followId(entry), entry, title: entry.v, sub: mark ? `Following: ${mark}` : `Follow this ${kinds[entry.k]}`};
		})},
		{title: 'People', kind: 'cast', items: findTyped(state.actors || [], text, ({name}) => name, (a, b) => b.count - a.count).slice(0, 8)
			.map((person) => ({...person, role: `${person.count} ${person.count === 1 ? 'title' : 'titles'}`}))},
		{title: 'TV programmes', kind: 'programme', items: programmes.slice(0, 10).map((program) => ({
			...program,
			channel: channels.find((channel) => listOf(channel).includes(program)),
			when: program.start <= now ? 'On now' : `${dayName(program.start, now)} ${clock(program.start)}`
		}))}
	].filter((row) => row.items.length);
};

// ---- settings ----

const DEFAULTS = {fastNotice: true, fastCollections: 'one', preferDefaultAudioTrack: false, seekStep: 10};
const LANGUAGES = [['German', 'deu'], ['English', 'eng']];
const optionOf = (value, name, changes, detail) => ({value, name, changes, detail});
const SETTINGS = [
	{id: 'sports', group: 'Sport', name: 'My sports'},
	{id: 'fastNotice', group: 'Sport', name: 'Notice for “Must see”', more: '. A short line when the match starts', options: [
		optionOf('true', 'On', {fastNotice: true}), optionOf('false', 'Off', {fastNotice: false})
	]},
	{id: 'fastCollections', group: 'Libraries', name: 'Collections', options: [
		optionOf('one', 'One poster', {fastCollections: 'one'}, 'One poster for the collection. OK shows its titles'),
		optionOf('each', 'Each title', {fastCollections: 'each'}, 'Each title has its own poster')
	]},
	{id: 'subtitles', group: 'Playback', name: 'Subtitles', more: '. You can change it in each film with ▼', options: [
		optionOf('none', 'Off', {subtitleMode: 'none'}),
		...LANGUAGES.map(([name, code]) => optionOf(code, name, {subtitleMode: 'always', subtitleLanguage: code}))
	]},
	{id: 'audio', group: 'Playback', name: 'Audio', options: [
		optionOf('original', 'Original', {preferDefaultAudioTrack: true}),
		...LANGUAGES.map(([name, code]) => optionOf(code, name, {preferDefaultAudioTrack: false, audioLanguage: code}))
	]},
	{id: 'seekStep', group: 'Playback', name: 'Skip with ◀ ▶', options: [5, 10, 20, 30].map((step) => optionOf(String(step), `${step} seconds`, {seekStep: step}))},
	{id: 'all', group: 'This TV', name: 'All other settings', detail: 'The settings pages that exist today'}
];

const isEntry = (entry) => Boolean(entry && entry.v && entry.sp && ['team', 'league', 'sport'].includes(entry.k) && [1, 2, 3].includes(entry.p));
const choicesOf = (settings) => ({
	follow: Array.isArray(settings.fastFollow) ? settings.fastFollow.filter(isEntry) : FOLLOW,
	onePoster: settings.fastCollections !== 'each',
	// true: RETURN at the top closes the app. false: it never does. Undefined: it asks first.
	closeOnBack: settings.exitConfirmation === false ? true : undefined
});
const isChosen = (state, {changes}) => {
	const stored = {...DEFAULTS, ...state.settings};
	return Object.keys(changes).every((name) => stored[name] === changes[name]);
};

const line = (hook, id, name, more) => ({id, name, hook, key: id, detail: '', value: '', ...more});
const oneByOne = (title, items) => lines(title, items, 'line', 1);

const settingLine = (state, {id, name, options, more = '', detail}) => {
	const {follow} = state;
	if (id === 'sports') {
		return line('setting', id, name, {value: `${follow.length} followed`, detail: follow.slice(0, 3).map(({v}) => v).join(', ')});
	}
	if (!options) return line('setting', id, name, {detail});
	const chosen = options.find((entry) => isChosen(state, entry));
	const value = chosen ? chosen.name : 'Other';
	return line('setting', id, name, {value, detail: chosen?.detail || `Now: ${value}${more}`});
};
const settingRows = (state) => [].concat(...SETTINGS.map(({group}) => group).filter((group, i, all) => all.indexOf(group) === i)
	.map((group) => oneByOne(group, SETTINGS.filter((setting) => setting.group === group).map((setting) => settingLine(state, setting)))));

const optionRows = (state, {setting}) =>
	oneByOne('', setting.options.map((entry) => line('option', entry.value, entry.name, {checked: isChosen(state, entry), changes: entry.changes})));

const followLine = (entry, more) => line('follow', followId(entry), entry.v, {key: `${entry.k}:${entry.v}`, entry, sport: entry.sp, ...more});

const sportsRows = (state) => [
	...oneByOne('', [line('new', 'new', 'Follow something new', {detail: 'A sport, a competition or a team', pictured: true})]),
	...[].concat(...LEVELS.map(({p, name}) => oneByOne(name, state.follow.filter((entry) => entry.p === p).map((entry) => followLine(entry, {
		pictured: true, detail: nextText(state, entry), value: {sport: 'All matches', league: entry.sp}[entry.k] || entry.lg || entry.sp
	})))))
];

const teamsOf = (state, sport, league) => entriesOf(state).filter(({k, sp, lg}) => k === 'team' && sp === sport && lg === league);
const leaguesOf = (state, sport) => entriesOf(state).filter(({k, sp}) => k === 'league' && sp === sport);

const followRows = (state, {sport, league}) => {
	const marked = (entry, detail, more) => followLine(entry, {value: markOf(state, entry), detail: markOf(state, entry) || detail, ...more});
	const teams = oneByOne('Teams', teamsOf(state, sport, league).map((entry) => marked(entry, nextText(state, entry))));
	if (league) {
		const entry = leaguesOf(state, sport).find(({v}) => v === league);
		return [...oneByOne('', entry ? [marked(entry, 'All matches', {name: `Everything in ${league}`})] : []), ...teams];
	}
	const sports = entriesOf(state).filter(({k}) => k === 'sport');
	if (!sport) {
		return oneByOne('', sports.map((entry) => {
			const leagues = leaguesOf(state, entry.sp);
			return followLine(entry, {
				pictured: true, value: countOf(leagues.length, 'competition', 'competitions'), detail: leagues.slice(0, 3).map(({v}) => v).join(', ')
			});
		}));
	}
	return [
		...oneByOne('', sports.filter(({sp}) => sp === sport).map((entry) =>
			marked(entry, 'Every competition', {name: `All ${sport === 'American football' ? sport : sport.toLowerCase()}`}))),
		...oneByOne('Competitions', leaguesOf(state, sport).map((entry) => {
			const {length} = teamsOf(state, sport, entry.v);
			return marked(entry, length ? `${countOf(length, 'team', 'teams')} in the guide` : 'The guide does not name the players');
		})),
		...teams
	];
};

const levelRows = (state, {entry}) => {
	const level = levelOf(state, entry);
	return [
		...oneByOne('How important is it?', LEVELS.map(({p, name, detail}) => line('level', String(p), name, {p, detail, checked: p === level}))),
		...oneByOne(' ', level ? [line('level', 'stop', 'Stop following')] : [])
	];
};

export const LINE_PAGES = {settings: settingRows, option: optionRows, sports: sportsRows, follow: followRows, level: levelRows};

// ---- state ----

export const top = (state) => state.stack[state.stack.length - 1];
export const movieById = (state, id) => everyTitle(state).find((movie) => movie.id === id) || state.others[id];
// Now, Live TV, Search, Settings or the open library, also below a title page.
export const sectionOf = (state) => {
	const {type} = state.stack[0];
	return ['now', 'live', 'search', 'settings'].includes(type) ? type : state.library;
};

const buildRows = (state, page) => {
	const every = indexById(everyTitle(state));
	if (LINE_PAGES[page.type]) return LINE_PAGES[page.type](state, page);
	if (page.type === 'movies') return movieRows(titlesOf(state), state.boxes, every);
	if (LIBRARIES[page.type]) return showRows(titlesOf(state), state.next);
	if (page.type === 'search') return searchRows(state, page);
	if (page.type === 'all') return allRows(state, page);
	if (page.type === 'genres') return genreRows(titlesOf(state));
	if (page.type === 'collections') return lines('', boxCards(state.boxes, indexById(titlesOf(state)), every));
	if (page.type === 'title') return titleRows(state, page);
	if (page.type === 'person') return lines('In your library', (state.people[page.id] || []).map((movie) => movieById(state, movie.id)).filter(Boolean));
	return lines('In the order of release', boxMovies(state.boxes.find((box) => box.id === page.id), every));
};

const sameItem = (a, b) => a === b || (Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((name) => a[name] === b[name]));
const sameRow = (a, b) => a.title === b.title && a.kind === b.kind && a.items.length === b.items.length &&
	a.items.every((item, i) => sameItem(item, b.items[i]));

// A row stays the same object until something in it changes, so the screen draws only the new ones.
export const rowsOf = (state, page = top(state)) => {
	const {genre, sort, show: seen} = filterOf(state);
	const stamp = [state.version, genre, sort, seen, page.season, page.text].join('|');
	if (page.stamp !== stamp) {
		page.stamp = stamp;
		const before = page.rows || [];
		page.rows = buildRows(state, page).map((row) => {
			const same = before.find((entry) => sameRow(entry, row));
			return same ? Object.assign(same, {start: row.start}) : row;
		});
	}
	return page.rows;
};

const clamp = (value, count) => Math.max(0, Math.min(count - 1, value));
// Columns are kept by title, since rows can come and go above.
const rowKey = (rows, i) => rows[i].title || String(i);
export const columnOf = (state, i, page = top(state)) => {
	const rows = rowsOf(state, page);
	return clamp(page.columns[rowKey(rows, i)] ?? rows[i].start ?? 0, rows[i].items.length);
};
const setColumn = (state, i, column) => {
	top(state).columns[rowKey(rowsOf(state), i)] = column;
};
export const focusOf = (state, page = top(state)) => {
	const rows = rowsOf(state, page);
	if (!rows.length) return {row: 0, column: 0, item: null};
	const row = clamp(page.row, rows.length);
	const column = columnOf(state, row, page);
	return {row, column, item: rows[row].items[column]};
};

// The next episode of a show is another one after each visit to the player.
const followedId = (page, item) => (page.type !== 'title' && item.showId) || item.id;

// Changes the library data and leaves the focus of every open page in its row and column.
// Followed to another column are a mark, which can leave its place to "Play from the beginning", an episode, a season
// and what a search found.
export const changeLibrary = (state, changes) => {
	// The overview comes back with RETURN. A row that is still to load stays wanted.
	const pages = state.stack.includes(state.overview) ? state.stack : [...state.stack, state.overview];
	// The open page follows a new first row until the viewer moves.
	const isUntouched = (page) => page === top(state) && !page.row && !Object.keys(page.columns).length;
	const kept = pages.filter((page) => page?.columns && !isUntouched(page) && rowsOf(state, page).length > page.row).map((page) => {
		const {row, item} = focusOf(state, page);
		return {page, name: rowKey(page.rows, row), id: followedId(page, item)};
	});
	// Below the buttons the season stays open when the episode to play is in another one now.
	state.stack.filter((page) => page.type === 'title' && page.row).forEach((page) => {
		page.season = openSeason(state, page);
	});
	Object.assign(state, changes);
	state.version++;
	if (sectionOf(state) === 'anime' && !hasAnime(state)) goTo(state, 'shows'); // eslint-disable-line no-use-before-define
	kept.forEach(({page, name, id}) => {
		const rows = rowsOf(state, page);
		const row = rows.findIndex(({kind, items}, i) => (kind === 'line' ? items[0].id === id : rowKey(rows, i) === name));
		if (row < 0) return;
		page.row = row;
		if (page.type !== 'search' && !['season', 'episode'].includes(rows[row].kind) && id !== 'watched' && id !== 'favourite') return;
		const column = rows[row].items.findIndex((item) => followedId(page, item) === id);
		if (column >= 0) page.columns[name] = column;
	});
};

const show = (state, stack) => {
	state.stack = stack;
	state.page = top(state).type;
};
const open = (state, page) => show(state, [...state.stack, {row: 0, columns: {}, ...page}]);
const up = (state) => show(state, state.stack.slice(0, -1));

export const baseOf = (now) => Math.floor(now / HALF_HOUR) * HALF_HOUR;
const resetLive = (state) => {
	state.live.at = 0;
	state.live.from = 0;
	state.live.zone = 'grid';
};

const lineupOf = (state) => state.lineups[clamp(state.live.group, state.lineups.length)].channels;
export const selectedChannel = (state) => lineupOf(state)[clamp(state.live.channel, lineupOf(state).length)] || null;

export const noGuide = (state) => state.channels.length > 0 && !state.guideEnd;

export const changeGuide = (state, changes) => {
	const before = state.lineups && selectedChannel(state);
	Object.assign(state, changes);
	state.lineups = lineups(state.channels, state.programs, state.now);
	state.board = null;
	state.guideEnd = Object.keys(state.programs).reduce((end, id) => {
		const list = state.programs[id];
		return list.length ? Math.max(end, list[list.length - 1].end) : end;
	}, 0);
	const {live} = state;
	live.group = clamp(live.group, state.lineups.length);
	const at = before ? lineupOf(state).findIndex((channel) => channel.Id === before.Id) : -1;
	live.channel = at >= 0 ? at : clamp(live.channel, lineupOf(state).length);
	if (noGuide(state)) resetLive(state);
	if (['search', 'settings'].includes(sectionOf(state))) changeLibrary(state, {});
};

export const createState = ({
	now, channels = [], programs = {}, movies = null, shows = null, anime = null, next = [], boxes = [], details = {}, actors = null,
	settings = {}, ...choices
}) => {
	const filter = {genre: 'All', sort: 'A to Z', show: 'All'};
	const state = {
		// `movies`, `shows` and `actors` are null until they are loaded, `anime` also without such a library.
		now, channels, programs, movies, shows, anime, next, boxes, details, actors, settings, ...choicesOf(settings), ...choices,
		startedAt: now, notice: null, noticed: [], ran: [],
		// The player of the full app and the list over it, and the name of the bouquet that it plays from.
		over: null, bouquet: undefined,
		people: {}, others: {}, version: 0, turns: 0, news: [], message: '', exitAskedAt: 0, choice: null, sport: '', pick: null,
		library: 'movies', filters: {movies: filter, shows: filter, anime: filter},
		failed: {movies: false, shows: false, actors: false},
		live: {group: 0, channel: 0, zone: 'grid', at: 0, from: 0, jump: 0}
	};
	show(state, [{type: 'now'}]);
	changeGuide(state);
	return state;
};

export const takeSettings = (state, settings) => changeLibrary(state, {settings, ...choicesOf(settings)});
const save = (state, changes) => {
	takeSettings(state, {...state.settings, ...changes});
	return {type: 'save', changes};
};

const RUNTIME_PER_MIN = 600000000;
const applyUserData = (state, data) => {
	let changed = false;
	const change = (item) => {
		if (!data[item.id]) return item;
		changed = true;
		const raw = {...item.raw, UserData: {PlaybackPositionTicks: item.ticks, Played: item.played, ...item.raw?.UserData, ...data[item.id]}};
		return {
			...item,
			...progressOf(raw.UserData, raw.RunTimeTicks || item.min * RUNTIME_PER_MIN),
			...('unplayed' in item ? {unplayed: raw.UserData.UnplayedItemCount || 0} : null),
			raw
		};
	};
	const changeAll = (items) => items && items.map(change);
	const changeEach = (byId, changeOne) => Object.keys(byId).reduce((all, id) => {
		all[id] = changeOne(byId[id]);
		return all;
	}, {});
	const changes = {
		movies: changeAll(state.movies), shows: changeAll(state.shows), anime: changeAll(state.anime), next: changeAll(state.next),
		others: changeEach(state.others, change),
		details: changeEach(state.details, (details) => {
			if (!details.play) return details;
			const episodes = changeAll(details.episodes);
			const play = change(details.play);
			return {...details, episodes, play: play.played && !details.play.played ? pickEpisode(episodes) : play};
		})
	};
	if (changed) changeLibrary(state, changes);
	return changed;
};
// Takes the new user data by item id and says whether an item here has changed.
export const changeUserData = (state, data) => {
	state.news.push({turn: ++state.turns, data});
	return applyUserData(state, data);
};
// Takes the answer to a request that started at `turn`. User data that is newer than the request stays.
export const takeAnswer = (state, turn, changes, data) => {
	changeLibrary(state, changes);
	if (data) state.news.push({turn, data});
	state.news.filter((entry) => entry.turn >= turn).sort((a, b) => a.turn - b.turn || 0).forEach((entry) => applyUserData(state, entry.data));
};
export const setUserData = (state, id, data) => changeUserData(state, {[id]: data});

export const setPerson = (state, id, movies) => {
	const others = {...state.others};
	movies.forEach((movie) => {
		if (!movieById(state, movie.id)) others[movie.id] = movie;
	});
	changeLibrary(state, {others, people: {...state.people, [id]: movies}});
};

// ---- live tv ----

export const selectedAt = (state) => Math.max(state.now, state.live.at);
export const windowFrom = (state) => Math.max(baseOf(state.now), state.live.from);
const endOf = (state) => {
	const base = baseOf(state.now);
	return Math.max(base + WINDOW_MS, Math.min(base + GUIDE_MS, Math.ceil(state.guideEnd / HALF_HOUR) * HALF_HOUR));
};

// One channel's line without holes: programmes, and the gaps between them.
export const cellsOf = (state, channel) => {
	const base = baseOf(state.now);
	const end = endOf(state);
	const cells = [];
	let at = base;
	(state.programs[channel.Id] || []).forEach((program) => {
		const stop = Math.min(program.end, end);
		if (stop <= at) return;
		if (program.start > at + 4 * MIN) {
			cells.push({start: at, end: program.start});
			at = program.start;
		}
		cells.push({start: at, end: stop, program});
		at = stop;
	});
	if (at < end) cells.push({start: at, end});
	return cells;
};

export const selectedCell = (state) => {
	const channel = selectedChannel(state);
	if (!channel) return null;
	const cells = cellsOf(state, channel);
	const at = selectedAt(state);
	const index = Math.max(0, cells.findIndex((cell) => cell.start <= at && cell.end > at));
	return {cells, index, ...cells[index]};
};

export const jumps = (state) => {
	const at = (days, hours, minutes) => timeOn(state.now, days, hours, minutes);
	return [
		{name: 'Now', at: 0},
		{name: '20:15', at: at(0, 20, 15)},
		{name: '22:00', at: at(0, 22, 0)},
		{name: 'Tomorrow 14:00', at: at(1, 14, 0)},
		{name: 'Tomorrow 20:15', at: at(1, 20, 15)}
	].filter((jump) => !jump.at || (jump.at > state.now + HALF_HOUR && jump.at < endOf(state)));
};
export const jumpIndex = (state) => jumps(state).reduce((found, jump, i) => (jump.at <= selectedAt(state) ? i : found), 0);

const showTime = (state, at, moveWindow) => {
	const from = windowFrom(state);
	state.live.at = Math.min(endOf(state) - MIN, at);
	const shown = selectedAt(state);
	if (!moveWindow && shown >= from && shown <= from + WINDOW_MS - 20 * MIN) return;
	const lead = shown > state.now ? HALF_HOUR : 0;
	state.live.from = Math.min(endOf(state) - WINDOW_MS, baseOf(shown) - lead);
};

const liveKey = (state, name) => {
	const {live} = state;
	const channels = lineupOf(state);
	if (!channels.length) return null;
	if (live.zone === 'jumps') {
		const all = jumps(state);
		const at = clamp(live.jump, all.length);
		if (name === 'LEFT' || name === 'RIGHT') {
			live.jump = clamp(at + (name === 'LEFT' ? -1 : 1), all.length);
			if (live.jump !== at) showTime(state, all[live.jump].at, true);
		}
		if (name === 'DOWN' || name === 'OK') live.zone = 'grid';
		return null;
	}
	live.channel = clamp(live.channel, channels.length);
	const {cells, index} = selectedCell(state);
	if (name === 'UP') {
		if (live.channel) live.channel--;
		else if (!noGuide(state)) {
			live.zone = 'jumps';
			live.jump = jumpIndex(state);
		}
	}
	if (name === 'DOWN') live.channel = clamp(live.channel + 1, channels.length);
	if (name === 'RIGHT' && cells[index + 1]) showTime(state, cells[index + 1].start);
	if (name === 'LEFT' && index && cells[index].start > state.now) showTime(state, cells[index - 1].start);
	if (name === 'OK') return {type: 'channel', channel: channels[live.channel], lineup: channels};
	return null;
};

// ---- now ----

// The nearest tile in that direction. Left and right also reach a part that has no tile on the same height.
const nearest = (tiles, from, name) => {
	const sideways = name === 'LEFT' || name === 'RIGHT';
	const way = name === 'LEFT' || name === 'UP' ? -1 : 1;
	let best = from;
	let least = Infinity;
	tiles.forEach((tile) => {
		let cost;
		if (sideways) {
			const gap = (tile.x - from.x) * way;
			if (gap <= 0) return;
			cost = tile.y < from.y + from.h && tile.y + tile.h > from.y
				? gap * 4 + Math.abs(tile.y - from.y)
				: 1e6 + Math.abs(tile.y + tile.h / 2 - from.y - from.h / 2) * 4 + gap;
		} else {
			const gap = way > 0 ? tile.y - from.y - from.h : from.y - tile.y - tile.h;
			if (tile.late !== from.late || gap < 0) return;
			const under = tile.x < from.x + from.w && tile.x + tile.w > from.x;
			cost = gap * 4 + Math.abs(tile.x + tile.w / 2 - from.x - from.w / 2) * (under ? 0.1 : 3);
		}
		if (cost < least) {
			least = cost;
			best = tile;
		}
	});
	return best;
};

const showInGuide = (state, event) => {
	const holds = (entry) => entry.channels.some((channel) => channel.Id === event.channel.Id);
	let group = state.lineups.findIndex((entry, i) => i && holds(entry));
	if (group < 0 && holds(state.lineups[0])) group = 0;
	if (group < 0) {
		state.message = `${clock(event.start)} on ${event.channel.Name}`;
		return;
	}
	goTo(state, 'live'); // eslint-disable-line no-use-before-define
	state.live.group = group;
	state.live.channel = lineupOf(state).findIndex((channel) => channel.Id === event.channel.Id);
	const cell = cellsOf(state, event.channel).find((entry) => entry.program?.id === event.id);
	showTime(state, cell ? cell.start : event.start, true);
};

const watchOrShow = (state, event) => {
	if (event.start <= state.now) return {type: 'channel', channel: event.channel, lineup: state.lineups[0].channels};
	showInGuide(state, event);
	return null;
};

const nowKey = (state, name) => {
	const tiles = placesOf(state);
	const tile = tiles[eventFocus(state)];
	if (name === 'OK' && tile.event === CHOOSE) goTo(state, 'sports'); // eslint-disable-line no-use-before-define
	else if (name === 'OK') return watchOrShow(state, tile.event);
	if (ARROWS.includes(name)) state.pick = nearest(tiles, tile, name).event;
	return null;
};

// ---- shelves ----

const digitOf = (title) => {
	const first = sortKey(title).normalize('NFD').charAt(0).toLowerCase();
	return /\d/.test(first) ? first : String(LETTERS.findIndex((letters) => letters.includes(first)));
};

const optionsOf = (state, id) => {
	if (id === 'genre') return [{value: 'All', count: titlesOf(state).length}, ...genreCounts(titlesOf(state))];
	return (id === 'sort' ? Object.keys(SORTS) : SHOWS).map((value) => ({value}));
};

// The rows below the first one are new, so their columns are too.
const startAt = (page, row) => {
	page.row = row;
	page.columns = {0: page.columns[0]};
};

const typeDigit = (page, digit) => {
	page.text = digit === '1' ? page.text.slice(0, -1) : (page.text + digit).slice(0, MAX_TYPED);
	startAt(page, 0);
};

const openLevel = (state, entry) => open(state, {type: 'level', title: entry.v, sport: entry.sp, entry});

const chooseLine = (state, page, item) => {
	const {entry} = item;
	if (page.type === 'settings') {
		if (item.id === 'all') return {type: 'settings'};
		if (item.id === 'sports') goTo(state, 'sports'); // eslint-disable-line no-use-before-define
		else {
			const setting = SETTINGS.find(({id}) => id === item.id);
			open(state, {type: 'option', title: setting.name, setting, row: Math.max(0, setting.options.findIndex((other) => isChosen(state, other)))});
		}
		return null;
	}
	if (page.type === 'option') {
		up(state);
		state.message = `${page.title}: ${item.name}`;
		return save(state, item.changes);
	}
	if (page.type === 'level') {
		show(state, state.stack.slice(0, sectionOf(state) === 'search' ? 1 : 2));
		state.message = item.p ? `${page.title}: ${item.name}` : `${page.title} removed`;
		const command = save(state, {fastFollow: item.p ? setFollow(state.follow, page.entry, item.p) : removeFollow(state.follow, page.entry)});
		if (state.page === 'sports') top(state).row = Math.max(0, rowsOf(state).findIndex(({items}) => items[0].id === followId(page.entry)));
		return command;
	}
	if (!entry) open(state, {type: 'follow', title: 'Follow'});
	else if (page.type === 'follow' && !page.sport) open(state, {type: 'follow', title: entry.sp, sport: entry.sp});
	else if (page.type === 'follow' && !page.league && entry.k === 'league' && teamsOf(state, entry.sp, entry.v).length) {
		open(state, {type: 'follow', title: entry.v, sport: entry.sp, league: entry.v});
	} else openLevel(state, entry);
	return null;
};

const choose = (state, row, item) => {
	const page = top(state);
	if (row.kind === 'line') return chooseLine(state, page, item);
	if (row.kind === 'follow') {
		openLevel(state, item.entry);
		return null;
	}
	if (row.kind === 'key') {
		typeDigit(page, item.id);
		return null;
	}
	if (row.kind === 'programme') return watchOrShow(state, item);
	if (row.kind === 'season') {
		page.row++;
		return null;
	}
	if (row.kind === 'episode' && page.type === 'title') return {type: 'play', movie: item, resume: isStarted(item)};
	if (row.kind === 'filter') {
		const options = optionsOf(state, item.id);
		state.choice = {key: item.id, options, index: options.findIndex((option) => option.value === filterOf(state)[item.id])};
		return null;
	}
	if (row.kind === 'genre') {
		setFilter(state, {genre: item.id});
		goTo(state, 'all'); // eslint-disable-line no-use-before-define
		return null;
	}
	if (row.kind === 'cast') {
		open(state, {type: 'person', id: item.id, title: item.name});
		return {type: 'person', id: item.id};
	}
	if (row.kind === 'action') {
		const movie = movieById(state, page.id);
		if (item.id === 'watched' || item.id === 'favourite') {
			const value = item.id === 'watched' ? !movie.played : !isFavourite(movie);
			setUserData(state, movie.id, item.id === 'watched' ? {Played: value, PlaybackPositionTicks: 0, UnplayedItemCount: 0} : {IsFavorite: value});
			state.message = item.id === 'watched'
				? `Marked as ${value ? '' : 'not '}watched`
				: value ? 'Added to favourites' : 'Removed from favourites';
			return {type: item.id, id: movie.id, value};
		}
		const playing = movie.series ? state.details[movie.id]?.play : movie;
		if (playing) {
			page.season = openSeason(state, page);
			return {type: 'play', movie: playing, resume: item.id === 'continue'};
		}
		state.message = 'The episodes are not loaded yet';
		return {type: 'title', id: movie.id};
	}
	if (item.box) {
		open(state, {type: 'collection', id: item.id, title: item.title});
		return null;
	}
	const id = item.showId || item.id;
	open(state, {type: 'title', id});
	return {type: 'title', id};
};

const shelfKey = (state, name) => {
	const page = top(state);
	const rows = rowsOf(state);
	const {row, column, item} = focusOf(state);
	const library = page.type === 'all';
	if (/^\d$/.test(name)) {
		if (page.type === 'search') typeDigit(page, name);
		if (!library) return null;
		if (name === '1') {
			const sorts = Object.keys(SORTS);
			setFilter(state, {sort: sorts[(sorts.indexOf(filterOf(state).sort) + 1) % sorts.length]});
			if (row) startAt(page, 1);
			return null;
		}
		for (let r = 1; r < rows.length; r++) {
			const c = rows[r].items.findIndex((movie) => digitOf(movie.title) === name);
			if (c >= 0) {
				page.row = r;
				setColumn(state, r, c);
				return null;
			}
		}
		return null;
	}
	if (!item) return null;
	// A card used while the rows still load keeps the focus when they arrive.
	if (name === 'LEFT' || name === 'RIGHT' || name === 'OK') page.row = row;
	if (name === 'OK') return choose(state, rows[row], item);
	if (name === 'LEFT' || name === 'RIGHT') {
		const next = clamp(column + (name === 'LEFT' ? -1 : 1), rows[row].items.length);
		setColumn(state, row, next);
		if (rows[row].kind === 'season' && next !== column) {
			delete page.columns[rowKey(rows, row + 1)];
			page.season = rows[row].items[next].season;
		}
	}
	if (name === 'UP' || name === 'DOWN') {
		page.row = clamp(row + (name === 'UP' ? -1 : 1), rows.length);
		// The lines of a grid keep the column.
		if (GRIDS.includes(page.type) && page.row !== row && rows[row].kind !== 'filter' && rows[page.row].kind !== 'filter') setColumn(state, page.row, column);
	}
	return null;
};

// ---- keys ----

const TITLES = {settings: 'Settings', sports: 'My sports'};
const pageOf = (name) => {
	if (name === 'now' || name === 'live') return {type: name};
	return {type: name, title: TITLES[name], row: name === 'all' ? 1 : 0, columns: {}, ...(name === 'search' ? {text: ''} : null)};
};

const goTo = (state, name) => {
	const page = pageOf(name);
	if (LIBRARIES[name]) {
		state.library = name;
		// RETURN from the other views comes back to the overview as it was left.
		state.overview = page;
	}
	state.choice = null;
	const [base] = state.stack;
	show(state, name === 'sports' ? [base.type === 'settings' ? base : pageOf('settings'), page] : [page]);
	if (name === 'live') resetLive(state);
};

export const viewsOf = (state) => {
	if (state.page === 'now') {
		const {sports} = boardOf(state);
		return {label: 'Sport', names: ['All sports', ...sports], index: sports.indexOf(state.sport) + 1};
	}
	if (state.page === 'live') return {label: 'Bouquet', names: state.lineups.map((group) => group.name), index: state.live.group};
	if (sectionOf(state) === 'search') return {label: '', names: [], index: 0};
	if (sectionOf(state) === 'settings') {
		return {label: 'View', names: ['All settings', 'My sports'], index: Number(state.stack[1]?.type === 'sports')};
	}
	const names = ['Overview', `All ${LIBRARIES[state.library].word}`, 'Genres', ...(state.library === 'movies' ? ['Collections'] : [])];
	return {label: 'View', names, index: GRIDS.indexOf(state.stack[0].type) + 1};
};

const turnView = (state, step) => {
	const {names, index} = viewsOf(state);
	if (!names.length) return;
	const next = (index + step + names.length) % names.length;
	if (state.page === 'now') {
		state.sport = next ? names[next] : '';
		state.pick = null;
	} else if (state.page === 'live') {
		state.live.group = next;
		state.live.channel = 0;
		resetLive(state);
	} else if (sectionOf(state) === 'settings') goTo(state, next ? 'sports' : 'settings');
	else goTo(state, next ? GRIDS[next - 1] : state.library);
};

const topBack = (state) => {
	if (state.closeOnBack || (state.exitAskedAt && state.now - state.exitAskedAt <= EXIT_MS)) return {type: 'exit'};
	state.exitAskedAt = state.now;
	state.message = 'Press RETURN again to close Moonfin';
	return null;
};

const back = (state) => {
	const page = top(state);
	if (state.choice) state.choice = null;
	else if (state.stack.length > 1) up(state);
	else if (page.type === 'all' && filterOf(state).genre !== 'All') {
		const {genre} = filterOf(state);
		setFilter(state, {genre: 'All'});
		goTo(state, 'genres');
		const rows = rowsOf(state);
		const row = rows.findIndex((entry) => entry.items.some((item) => item.id === genre));
		if (row >= 0) {
			top(state).row = row;
			setColumn(state, row, rows[row].items.findIndex((item) => item.id === genre));
		}
	} else if (GRIDS.includes(page.type)) show(state, [state.overview]);
	else return topBack(state);
	return null;
};

const choiceKey = (state, name) => {
	const {choice} = state;
	if (name === 'UP' || name === 'DOWN') choice.index = clamp(choice.index + (name === 'UP' ? -1 : 1), choice.options.length);
	if (name !== 'OK') return;
	setFilter(state, {[choice.key]: choice.options[choice.index].value});
	state.choice = null;
	startAt(top(state), 0);
};

const pageFor = (state, name) => {
	if (name === '0') return sectionOf(state) === 'search' ? 'settings' : 'search';
	if (name === 'BLUE') return sectionOf(state) === 'shows' && hasAnime(state) ? 'anime' : 'shows';
	return PAGE_KEYS[name];
};

export const key = (state, name) => {
	state.message = '';
	if (name !== 'RETURN') state.exitAskedAt = 0;
	const page = pageFor(state, name);
	if (page) goTo(state, page);
	if (name === 'RED' && state.notice && state.now < state.notice.until) {
		state.sport = '';
		state.pick = state.notice.event;
		state.notice = null;
	}
	if (page) return null;
	if (name === 'RETURN') return back(state);
	if (state.choice) choiceKey(state, name);
	else if (name === 'CHUP' || name === 'CHDN') turnView(state, name === 'CHUP' ? -1 : 1);
	else if (state.page === 'now') return nowKey(state, name);
	else return state.page === 'live' ? liveKey(state, name) : shelfKey(state, name);
	return null;
};

// ---- over the player ----

// The bouquet that plays, or in the channel list the one that the viewer looks at.
export const bouquetOf = ({lineups: all, over}) => {
	const shown = (over.list === 'channels' && over.shown) || over.bouquet;
	return all.find(({name}) => name === shown) || all[0];
};
const holderOf = (state, channel) => [bouquetOf(state), ...state.lineups].find(({channels}) => channels.some(({Id}) => Id === channel.Id));

// A film bar stays while the film is paused.
export const showBar = (state) => {
	const {over} = state;
	over.barUntil = !over.live && over.paused ? Infinity : state.now + BAR_MS;
};
const MENUS = ['panel', 'episodes'];

// What the player says about itself. `list` is the open list, `pick` the row in focus and `at` its place.
// `left` is the last event that the viewer left for another channel.
export const takePlayer = (state, {item, isLiveTV, paused, error, busy, controls, lineup, ...video}) => {
	const over = state.over = state.over || {list: '', pick: null, at: 0, bouquet: state.bouquet, typed: '', left: null, before: null, barUntil: 0};
	const changed = item?.Id !== over.item?.Id;
	if (changed && over.live) {
		const {left, before} = over;
		const last = eventOn(state, over.item);
		// A channel that did not start hands back to the one before it, which is no change by the viewer.
		over.left = error && before?.id === item.Id ? before.left : last ? {...last, channel: over.item} : left;
		over.before = {id: over.item.Id, left};
	}
	// After a failed start the player is back in its old lineup.
	over.bouquet = bouquetNames.get(lineup) || over.bouquet;
	const paces = paused && !over.paused;
	const shows = isLiveTV ? changed || paces : changed || paces || (over.paused && !paused) || (over.loading && !video.loading);
	Object.assign(over, video, {item, live: isLiveTV, paused, busy, controls, built: null});
	if (shows) showBar(state);
	if (busy) Object.assign(over, {list: '', typed: ''});
	else if ((changed || video.failed) && MENUS.includes(over.list)) over.list = '';
};

const trackName = ({displayTitle, language}, i) => displayTitle || language || `Track ${i + 1}`;
const panelRows = ({isEpisode, next, subtitles = [], subtitleIndex, audio = [], audioIndex}) => {
	const entry = (id, name, more) => line('panel', id, name, more);
	const tracks = (type, list, chosen) => list.map((track, i) =>
		entry(`${type}:${track.index}`, trackName(track, i), {type, index: track.index, checked: track.index === chosen}));
	return [
		...(isEpisode ? oneByOne('Episode', [
			...(next ? [entry('next', 'Next episode', {value: next.Name})] : []),
			entry('all', 'All episodes')
		]) : []),
		...oneByOne('Subtitles', [
			entry('subtitle:-1', 'Off', {type: 'subtitle', index: -1, checked: subtitleIndex === -1}),
			...tracks('subtitle', subtitles, subtitleIndex)
		]),
		...oneByOne('Audio', tracks('audio', audio, audioIndex)),
		...oneByOne(' ', [entry('more', 'More')])
	];
};
const seasonRows = ({item, episodes}) => {
	const list = (episodes || []).map(parseEpisode);
	return oneByOne(list.length ? seasonName(list[0].season) : '', list.map(({id, title, number, min, raw}) =>
		line('episode', id, title, {number, value: min ? `${min} min` : '', checked: id === item.Id, raw})));
};

export const overRows = (state) => {
	const {over, now} = state;
	// The same row objects until the player says something new, so the page keeps its lines.
	if (MENUS.includes(over.list)) {
		if (over.built?.list !== over.list) {
			const rows = (over.list === 'panel' ? panelRows : seasonRows)(over);
			over.built = {list: over.list, rows: rows.map((row) => ({...row, id: row.items[0].id}))};
		}
		return over.built.rows;
	}
	if (over.list === 'channels') {
		return bouquetOf(state).channels.map((channel) => ({id: channel.Id, channel, program: programAt(state.programs, channel, now)}));
	}
	const watched = eventOnScreen(state);
	const left = over.left && over.left.end > now && !(watched && sameEvent(over.left, watched)) ? over.left : null;
	const {on, later} = rankEvents(eventsOf(state), state.follow, now);
	const others = [...on, ...later].filter((event) => ![watched, left].some((other) => other && sameEvent(event, other)));
	const headingOf = ({start}) => (start <= now ? 'On now' : start < todayEnds(now) ? 'Later today' : 'Next');
	return [
		...(left ? [{id: left.id, event: left, back: true, heading: 'Go back to'}] : []),
		...others.map((event) => ({id: event.id, event, heading: headingOf(event)}))
	];
};
// The focus stays with its event or channel. When that is gone, it stays at its place.
export const overFocus = (state, rows) => {
	const {over} = state;
	const {pick} = over;
	let at = pick ? rows.findIndex(({id}) => id === pick.id) : -1;
	if (at < 0 && pick?.event) at = rows.findIndex(({event}) => sameEvent(event, pick.event));
	over.at = at < 0 ? clamp(over.at, rows.length) : at;
	// The focus waits for a list that is still to load.
	if (rows.length) over.pick = rows[over.at];
	return over.at;
};
// The bar tells about the channel or the film on the screen.
export const barOf = (state) => {
	const {over, now} = state;
	const {loading} = over;
	if (over.busy || over.failed) return null;
	// While a channel loads, the bar is the loading screen, which also lies under a list.
	if (loading ? !over.live : over.list || over.controls || now >= over.barUntil) return null;
	return over.live ? {channel: over.item, program: programAt(state.programs, over.item, now), loading} : {film: over.item};
};

const openList = (state, list, pick = null) => {
	Object.assign(state.over, {list, pick, at: 0, typed: '', shown: ''});
	return null;
};
const openNow = (state) => {
	const event = state.notice && state.now < state.notice.until && state.notice.event;
	state.notice = null;
	return openList(state, 'now', event ? {id: event.id, event} : null);
};
const openChannels = (state) => {
	const {over} = state;
	over.bouquet = holderOf(state, over.item)?.name;
	return openList(state, 'channels', {id: over.item.Id});
};

// Also for the channel on the screen, since the player may be about to leave it.
const watch = (state, channel) => {
	const bouquet = holderOf(state, channel);
	Object.assign(state.over, {list: '', bouquet: bouquet?.name});
	return {type: 'channel', channel, lineup: (bouquet || state).channels};
};

const chooseRow = (state, {id, type, index, checked, raw}) => {
	const {over} = state;
	if (id === 'all') {
		openList(state, 'episodes', {id: over.item.Id});
		return {type: 'episodes'};
	}
	over.list = '';
	if (!over.live) showBar(state);
	if (raw) return raw.Id === over.item.Id ? null : {type: 'episode', item: raw};
	if (id === 'next') return {type: 'next'};
	if (id === 'more') return {type: 'controls'};
	return checked ? null : {type, index};
};
const menuKey = (state, name) => {
	const {over} = state;
	const rows = overRows(state);
	const row = rows[overFocus(state, rows)];
	if (name === 'RED') return openNow(state);
	if (name === 'RETURN') {
		if (over.list === 'episodes') return openList(state, 'panel', {id: 'all'});
		over.list = '';
	} else if ((name === 'UP' || name === 'DOWN') && row) over.pick = rows[clamp(over.at + (name === 'UP' ? -1 : 1), rows.length)];
	else if (name === 'OK' && row) return chooseRow(state, row.items[0]);
	return null;
};

const listKey = (state, name) => {
	const {over} = state;
	// Media keys have no name and stay with the player.
	if (MENUS.includes(over.list)) return name ? menuKey(state, name) : undefined;
	const channels = over.list === 'channels';
	const rows = overRows(state);
	const row = rows[overFocus(state, rows)];
	if (name === 'RETURN' || name === (channels ? 'LEFT' : 'RED')) over.list = '';
	else if (name === 'RED') openNow(state);
	else if (name === 'UP' || name === 'DOWN') over.pick = rows[clamp(over.at + (name === 'UP' ? -1 : 1), rows.length)];
	else if (channels && (name === 'CHUP' || name === 'CHDN')) {
		const {length} = state.lineups;
		const at = state.lineups.indexOf(bouquetOf(state));
		openList(state, 'channels');
		over.shown = state.lineups[(at + (name === 'CHUP' ? length - 1 : 1)) % length].name;
	} else if (name === 'OK' && row) {
		if (channels) return watch(state, row.channel);
		if (row.event.start <= state.now) return watch(state, row.event.channel);
		showInGuide(state, row.event);
		if (!state.message) return {type: 'leave'};
	}
	return null;
};

// Starts the channel with the typed number, or says that there is none.
export const takeNumber = (state) => {
	const {typed} = state.over;
	state.over.typed = '';
	const wanted = typed.replace(/^0+(?=.)/, '');
	const channel = state.channels.find(({ChannelNumber}) => String(ChannelNumber) === wanted);
	state.message = channel ? '' : `No channel ${typed}`;
	return channel ? watch(state, channel) : null;
};
const typeNumber = (state, digit) => {
	const typed = state.over.typed += digit;
	const fitting = state.channels.filter(({ChannelNumber}) => String(ChannelNumber ?? '').startsWith(typed));
	return fitting.length === 1 && String(fitting[0].ChannelNumber) === typed ? takeNumber(state) : null;
};

const filmKey = (state, name) => {
	const {over} = state;
	if (over.controls || over.failed) return undefined;
	if (name === 'RETURN') {
		if (!barOf(state)) return undefined;
		over.barUntil = 0;
		return null;
	}
	if (name === 'UP') return openNow(state);
	if (name === 'DOWN') return openList(state, 'panel');
	if (name === 'OK') return {type: 'pause'};
	if (name !== 'LEFT' && name !== 'RIGHT') return undefined;
	showBar(state);
	return {type: 'skip', direction: name === 'LEFT' ? -1 : 1};
};

// Undefined leaves the key to the player. Null means that nothing is left to do.
export const overKey = (state, name) => {
	const {over} = state;
	if (over.busy) return undefined;
	// The skip prompt of the player takes these two, unless a list lies over it.
	if (over.prompt && !over.list && (name === 'OK' || name === 'RETURN')) return undefined;
	state.message = '';
	if (over.list) return listKey(state, name);
	if (name === 'RED') return openNow(state);
	if (!over.live) return filmKey(state, name);
	if (/^\d$/.test(name)) return typeNumber(state, name);
	const {typed} = over;
	over.typed = '';
	if (['GREEN', 'YELLOW', 'BLUE'].includes(name) || (name === 'RETURN' && typed)) return null;
	if (name === 'GUIDE') {
		goTo(state, 'live');
		showInGuide(state, {id: null, channel: over.item, start: state.now});
		return {type: 'leave'};
	}
	if (over.controls) return undefined;
	if (name === 'UP') return openNow(state);
	if (name === 'LEFT') return openChannels(state);
	if (name === 'DOWN') return over.failed ? null : openList(state, 'panel');
	return name === 'OK' ? {type: 'pause'} : undefined;
};

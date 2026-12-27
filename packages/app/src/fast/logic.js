// The state of the fast pages and what each key does to it. No screen and no server here.

const MIN = 60000;
const HALF_HOUR = 30 * MIN;
export const WINDOW_MS = 210 * MIN;
export const GUIDE_MS = 36 * 60 * MIN;
const EXIT_MS = 3000;
const ARROWS = ['LEFT', 'UP', 'RIGHT', 'DOWN'];
export const PAGES = ['Now', 'Live TV', 'Movies', 'TV Shows', 'Anime', 'Search', 'Settings'];
const PAGE_KEYS = {RED: 'now', GREEN: 'live', YELLOW: 'movies', EXIT: 'live', GUIDE: 'live'};
const VIEWS = ['Overview', 'All movies', 'Genres', 'Collections'];
const VIEW_PAGES = ['movies', 'all', 'genres', 'collections'];
export const FOLLOW = [
	{v: 'FC Arsenal', sp: 'Football', lg: 'Premier League', k: 'team', p: 3},
	{v: 'Darts World Championship', sp: 'Darts', lg: 'Darts World Championship', k: 'league', p: 3},
	{v: 'Snooker', sp: 'Snooker', k: 'sport', p: 2},
	{v: 'Bundesliga', sp: 'Football', lg: 'Bundesliga', k: 'league', p: 2},
	{v: 'NFL', sp: 'American football', lg: 'NFL', k: 'league', p: 1}
];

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
		overview: (raw.Overview || '').replace(/\s+/g, ' ').trim().slice(0, 300),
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

export const lineups = (channels, programs, now) => {
	const tags = {};
	channels.forEach((channel) => (channel.Tags || []).forEach((tag) => {
		(tags[tag] = tags[tag] || []).push(channel);
	}));
	const known = (channel) => Boolean((programs[channel.Id] || []).length);
	const guide = channels.some(known);
	return [
		{name: 'All channels', channels: channels.filter((channel) => !guide || programAt(programs, channel, now))},
		...Object.keys(tags).sort((a, b) => a.localeCompare(b)).map((name) => ({
			name,
			channels: [...tags[name].filter(known), ...tags[name].filter((channel) => !known(channel))]
		}))
	];
};

// ---- events ----

const sameEvent = (a, b) => a.sport === b.sport && a.title === b.title && Math.abs(a.start - b.start) < 40 * MIN;
const todayEnds = (now) => timeOn(now, 1, 6);

// The best follow that fits: its level first, then team before competition before sport.
const followOf = (follow, event) => follow.reduce((best, entry, index) => {
	if (entry.sp !== event.sport) return best;
	const fit = entry.k === 'sport' ? 1 : entry.k === 'league' ? event.league === entry.v && 2 : event.teams.includes(entry.v) && 3;
	const score = fit && entry.p * 10 + fit;
	return score && (!best || score > best.score) ? {score, index} : best;
}, null);

export const findEvents = (channels, programs, follow, now) => {
	const found = [];
	const shownOn = [];
	// The running ones first, so an event is named after a channel that shows it now.
	[true, false].forEach((running) => channels.forEach((channel) => (programs[channel.Id] || []).forEach((program) => {
		if (!(program.live || program.onTv) || program.end <= now || (program.start <= now) !== running) return;
		// A coming Live programme stays apart from a running replay, which may show nothing.
		const at = found.findIndex((event) => sameEvent(event, program) && (running || !program.live || event.live || event.start > now));
		if (at < 0) {
			found.push({...program, channel, count: 1});
			shownOn.push([channel.Id]);
			return;
		}
		if (!shownOn[at].includes(channel.Id)) shownOn[at].push(channel.Id);
		// A channel that says Live names the event, not one that may show a replay.
		const better = program.live && !found[at].live;
		found[at] = {...(better ? {...program, channel} : found[at]), count: shownOn[at].length};
	})));
	const ranked = found.map((event, order) => {
		const by = followOf(follow, event);
		return {event, order, by, group: by ? Number(!event.live) : 2};
	});
	const on = ranked
		.filter(({event, by}) => event.start <= now && (by || event.live))
		.sort((a, b) => a.group - b.group || (a.by && b.by ? b.by.score - a.by.score || a.by.index - b.by.index : 0) || a.order - b.order)
		.map(({event}) => event);
	const coming = ranked
		.filter(({event}) => event.start > now && event.live)
		.sort((a, b) => a.event.start - b.event.start || a.order - b.order)
		.map(({event}) => event);
	const today = coming.filter((event) => event.start < todayEnds(now));
	return {on, later: today.length || on.length ? today : coming.slice(0, 1)};
};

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
		const {on, later} = findEvents(state.channels, state.programs, state.follow, state.now);
		const sports = [...on, ...later].map((event) => event.sport).filter((sport, i, all) => all.indexOf(sport) === i);
		if (!sports.includes(state.sport)) state.sport = '';
		const only = (events) => (state.sport ? events.filter((event) => event.sport === state.sport) : events);
		const running = only(on);
		const tiles = boardTiles(running, only(later));
		board = state.board = {
			minute, programs: state.programs, follow: state.follow, sport: state.sport, sports, tiles,
			title: running.length ? 'On now' : tiles.length ? 'Nothing live. Next:' : ''
		};
	}
	return board;
};

// The focus stays with its event while the board holds it, also when another channel names it now.
export const eventFocus = (state) => {
	const {tiles} = boardOf(state);
	const {pick} = state;
	let at = pick ? tiles.findIndex((tile) => tile.id === pick.id) : -1;
	if (at < 0 && pick) at = tiles.findIndex((tile) => sameEvent(tile.event, pick));
	at = Math.max(0, at);
	state.pick = tiles[at]?.event || null;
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

export const parseMovie = (raw) => ({
	id: raw.Id,
	title: raw.Name || '',
	year: raw.ProductionYear,
	min: Math.floor((raw.RunTimeTicks || 0) / 600000000),
	rating: raw.CommunityRating || 0,
	critics: raw.CriticRating || 0,
	age: raw.OfficialRating || '',
	genres: genresOf(raw),
	added: raw.DateCreated || '',
	...progressOf(raw.UserData, raw.RunTimeTicks),
	overview: (raw.Overview || '').replace(/\s+/g, ' ').trim(),
	tint: tintOf(raw),
	raw
});

const ROW_LIMIT = 18;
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
const boxCards = (boxes, byId) => boxes.map((box) => boxCard(box, byId)).filter((box) => box.count);
const lines = (title, items, kind = 'poster', size = PER_LINE) => {
	const out = [];
	for (let i = 0; i < items.length; i += size) out.push({title: i ? '' : title, kind, items: items.slice(i, i + size)});
	return out;
};

export const movieRows = (movies, boxes) => {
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
		{title: 'Collections', kind: 'poster', items: boxCards(boxes, byId)}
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

// The filtered titles as posters. A collection stands for two or more of its titles.
const allRows = (state, page) => {
	const {genre, sort, show: seen} = state.filter;
	const found = state.movies
		.filter((m) => (genre === 'All' || m.genres.includes(genre)) && (seen === 'All' || m.played === (seen === 'Watched')))
		.sort(SORTS[sort]);
	page.count = found.length;
	let cards = found;
	if (state.onePoster) {
		const all = indexById(state.movies);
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

const titleRows = (state, movie) => {
	const details = state.details[movie.id] || {};
	const byId = indexById(state.movies);
	const box = state.boxes.find((entry) => boxMovies(entry, byId).includes(movie));
	const inBox = box ? boxMovies(box, byId) : [];
	const action = (id, title) => ({id, title});
	return [
		{title: '', kind: 'action', items: [
			...(movie.pos > 0
				? [action('continue', `Continue, ${minutesLeft(movie)}`), action('restart', 'Play from the beginning')]
				: [action('restart', 'Play')]),
			action('watched', movie.played ? 'Mark as not watched' : 'Mark as watched'),
			action('favourite', isFavourite(movie) ? 'Remove favourite' : 'Add to favourites')
		]},
		{title: 'Cast', kind: 'cast', items: details.cast || []},
		{title: box && `${box.title} collection`, kind: 'poster', items: inBox.length > 1 ? inBox : []},
		{title: 'Similar in your library', kind: 'poster', items: (details.similar || []).map((id) => byId[id]).filter(Boolean)}
	].filter((row) => row.items.length);
};

// ---- state ----

export const top = (state) => state.stack[state.stack.length - 1];
export const movieById = (state, id) => state.movies.find((movie) => movie.id === id) || state.others[id];

const buildRows = (state, page) => {
	if (page.type === 'movies') return movieRows(state.movies, state.boxes);
	if (page.type === 'all') return allRows(state, page);
	if (page.type === 'genres') return genreRows(state.movies);
	if (page.type === 'collections') return lines('', boxCards(state.boxes, indexById(state.movies)));
	if (page.type === 'title') return titleRows(state, movieById(state, page.id));
	if (page.type === 'person') return lines('In your library', (state.people[page.id] || []).map((movie) => movieById(state, movie.id)));
	return lines('In the order of release', boxMovies(state.boxes.find((box) => box.id === page.id), indexById(state.movies)));
};

// The rows of a page stay the same object until the data or the filters change.
export const rowsOf = (state, page = top(state)) => {
	const {genre, sort, show: seen} = state.filter;
	const stamp = `${state.version}|${genre}|${sort}|${seen}`;
	if (page.stamp !== stamp) {
		page.stamp = stamp;
		page.rows = buildRows(state, page);
	}
	return page.rows;
};

const clamp = (value, count) => Math.max(0, Math.min(count - 1, value));
// Columns are kept by title, since rows can come and go above.
const rowKey = (rows, i) => rows[i].title || String(i);
export const columnOf = (state, i, page = top(state)) => {
	const rows = rowsOf(state, page);
	return clamp(page.columns[rowKey(rows, i)] || 0, rows[i].items.length);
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

// Changes the library data and leaves the focus of every open page in its row and column.
// Only a mark is followed: the column it leaves can become "Play from the beginning".
export const changeLibrary = (state, changes) => {
	// The overview comes back with RETURN. A row that is still to load stays wanted.
	const pages = state.stack.includes(state.overview) ? state.stack : [...state.stack, state.overview];
	const kept = pages.filter((page) => page?.columns && rowsOf(state, page).length > page.row).map((page) => {
		const {row, item} = focusOf(state, page);
		return {page, name: rowKey(page.rows, row), id: item.id};
	});
	Object.assign(state, changes);
	state.version++;
	kept.forEach(({page, name, id}) => {
		const rows = rowsOf(state, page);
		const row = rows.findIndex((entry, i) => rowKey(rows, i) === name);
		if (row < 0) return;
		page.row = row;
		if (rows[row].kind === 'action' && (id === 'watched' || id === 'favourite')) page.columns[name] = rows[row].items.findIndex((item) => item.id === id);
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
};

export const createState = ({
	now, channels = [], programs = {}, movies = [], boxes = [], details = {}, closeOnBack, follow = FOLLOW, onePoster = true
}) => {
	const state = {
		now, channels, programs, movies, boxes, details, follow, onePoster,
		// true: RETURN at the top closes the app. false: it never does. Undefined: it asks first.
		closeOnBack,
		people: {}, others: {}, version: 0, message: '', exitAskedAt: 0, asked: '', choice: null, sport: '', pick: null,
		filter: {genre: 'All', sort: 'A to Z', show: 'All'},
		live: {group: 0, channel: 0, zone: 'grid', at: 0, from: 0, jump: 0}
	};
	show(state, [{type: 'now'}]);
	changeGuide(state);
	return state;
};

const RUNTIME_PER_MIN = 600000000;
export const setUserData = (state, id, data) => {
	const change = (movie) => {
		if (movie.id !== id) return movie;
		const raw = {...movie.raw, UserData: {PlaybackPositionTicks: movie.ticks, Played: movie.played, ...movie.raw?.UserData, ...data}};
		return {...movie, ...progressOf(raw.UserData, raw.RunTimeTicks || movie.min * RUNTIME_PER_MIN), raw};
	};
	const {others} = state;
	changeLibrary(state, {
		movies: state.movies.map(change),
		others: others[id] ? {...others, [id]: change(others[id])} : others
	});
};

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
	if (name === 'OK') {
		const channel = channels[live.channel];
		if (noGuide(state) || programAt(state.programs, channel, state.now)) return {type: 'channel', channel, lineup: channels};
		state.message = `No programme on ${channel.Name}`;
	}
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

const nowKey = (state, name) => {
	const {tiles} = boardOf(state);
	if (!tiles.length) return null;
	const tile = tiles[eventFocus(state)];
	if (name === 'OK') {
		if (tile.event.start <= state.now) return {type: 'channel', channel: tile.event.channel, lineup: state.lineups[0].channels};
		showInGuide(state, tile.event);
	} else if (ARROWS.includes(name)) state.pick = nearest(tiles, tile, name).event;
	return null;
};

// ---- shelves ----

const LETTERS = ['', '', 'abc', 'def', 'ghi', 'jkl', 'mno', 'pqrs', 'tuv', 'wxyz'];
const digitOf = (title) => {
	const first = sortKey(title).normalize('NFD').charAt(0).toLowerCase();
	return /\d/.test(first) ? first : String(LETTERS.findIndex((letters) => letters.includes(first)));
};

const optionsOf = (state, id) => {
	if (id === 'genre') return [{value: 'All', count: state.movies.length}, ...genreCounts(state.movies)];
	return (id === 'sort' ? Object.keys(SORTS) : SHOWS).map((value) => ({value}));
};

// Back to the first poster, or the filter bar when nothing matches.
const firstPoster = (page) => {
	page.row = 1;
	page.columns = {0: page.columns[0]};
};

const choose = (state, row, item) => {
	const page = top(state);
	if (row.kind === 'filter') {
		const options = optionsOf(state, item.id);
		state.choice = {key: item.id, options, index: options.findIndex((option) => option.value === state.filter[item.id])};
		return null;
	}
	if (row.kind === 'genre') {
		state.filter = {...state.filter, genre: item.id};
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
			setUserData(state, movie.id, item.id === 'watched' ? {Played: value, PlaybackPositionTicks: 0} : {IsFavorite: value});
			state.message = item.id === 'watched'
				? `Marked as ${value ? '' : 'not '}watched`
				: value ? 'Added to favourites' : 'Removed from favourites';
			return {type: item.id, id: movie.id, value};
		}
		return {type: 'play', movie, resume: item.id === 'continue'};
	}
	if (item.box) {
		open(state, {type: 'collection', id: item.id, title: item.title});
		return null;
	}
	open(state, {type: 'title', id: item.id});
	return {type: 'title', id: item.id};
};

const shelfKey = (state, name) => {
	const page = top(state);
	const rows = rowsOf(state);
	const {row, column, item} = focusOf(state);
	const library = page.type === 'all';
	if (/^\d$/.test(name)) {
		if (!library) return null;
		if (name === '1') {
			const sorts = Object.keys(SORTS);
			state.filter = {...state.filter, sort: sorts[(sorts.indexOf(state.filter.sort) + 1) % sorts.length]};
			if (row) firstPoster(page);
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
	if (name === 'LEFT' || name === 'RIGHT') setColumn(state, row, clamp(column + (name === 'LEFT' ? -1 : 1), rows[row].items.length));
	if (name === 'UP' || name === 'DOWN') {
		page.row = clamp(row + (name === 'UP' ? -1 : 1), rows.length);
		// The lines of a grid keep the column.
		const grid = VIEW_PAGES.indexOf(page.type) > 0;
		if (grid && page.row !== row && rows[row].kind !== 'filter' && rows[page.row].kind !== 'filter') setColumn(state, page.row, column);
	}
	return null;
};

// ---- keys ----

const pageOf = (type) => (type === 'now' || type === 'live' ? {type} : {type, row: type === 'all' ? 1 : 0, columns: {}});

const goTo = (state, type) => {
	const page = pageOf(type);
	// RETURN from the other views comes back to the overview as it was left.
	if (type === 'movies') state.overview = page;
	state.choice = null;
	show(state, [page]);
	if (type === 'live') resetLive(state);
};

export const viewsOf = (state) => {
	if (state.page === 'now') {
		const names = ['All sports', ...boardOf(state).sports];
		return {label: 'Sport', names, index: Math.max(0, names.indexOf(state.sport))};
	}
	if (state.page === 'live') return {label: 'Bouquet', names: state.lineups.map((group) => group.name), index: state.live.group};
	return {label: 'View', names: VIEWS, index: VIEW_PAGES.indexOf(state.stack[0].type)};
};

const turnView = (state, step) => {
	const {names, index} = viewsOf(state);
	const next = (index + step + names.length) % names.length;
	if (state.page === 'now') {
		state.sport = next ? names[next] : '';
		state.pick = null;
	} else if (state.page === 'live') {
		state.live.group = next;
		state.live.channel = 0;
		resetLive(state);
	} else goTo(state, VIEW_PAGES[next]);
};

const topBack = (state) => {
	if (state.closeOnBack === false) return null;
	if (state.closeOnBack || (state.exitAskedAt && state.now - state.exitAskedAt <= EXIT_MS)) return {type: 'exit'};
	state.exitAskedAt = state.now;
	state.message = 'Press RETURN again to close Moonfin';
	return null;
};

const back = (state) => {
	const {type} = top(state);
	if (state.choice) state.choice = null;
	else if (state.stack.length > 1) up(state);
	else if (type === 'all' && state.filter.genre !== 'All') {
		const {genre} = state.filter;
		state.filter = {...state.filter, genre: 'All'};
		goTo(state, 'genres');
		const rows = rowsOf(state);
		const row = rows.findIndex((entry) => entry.items.some((item) => item.id === genre));
		if (row >= 0) {
			top(state).row = row;
			setColumn(state, row, rows[row].items.findIndex((item) => item.id === genre));
		}
	} else if (VIEW_PAGES.indexOf(type) > 0) show(state, [state.overview || pageOf('movies')]);
	else return topBack(state);
	return null;
};

const choiceKey = (state, name) => {
	const {choice} = state;
	if (name === 'UP' || name === 'DOWN') choice.index = clamp(choice.index + (name === 'UP' ? -1 : 1), choice.options.length);
	if (name !== 'OK') return;
	state.filter = {...state.filter, [choice.key]: choice.options[choice.index].value};
	state.choice = null;
	firstPoster(top(state));
	top(state).row = 0;
};

// A page of the full app. The same key again asks for the second one.
const askFor = (state, name, again) => {
	const [first, second] = name === 'BLUE' ? ['TV Shows', 'Anime'] : ['Search', 'Settings'];
	if (again) return {type: 'menu', name: second};
	state.asked = name;
	state.message = `Opening ${first}. Press ${name} again for ${second}`;
	return {type: 'menu', name: first};
};

export const key = (state, name) => {
	const {asked} = state;
	state.asked = '';
	state.message = '';
	if (name !== 'RETURN') state.exitAskedAt = 0;
	if (name === 'BLUE' || name === '0') return askFor(state, name, asked === name);
	if (PAGE_KEYS[name]) goTo(state, PAGE_KEYS[name]);
	// RETURN while a page of the full app waits only takes that back.
	else if (name === 'RETURN') return asked ? null : back(state);
	else if (state.choice) choiceKey(state, name);
	else if (name === 'CHUP' || name === 'CHDN') turnView(state, name === 'CHUP' ? -1 : 1);
	else if (state.page === 'now') return nowKey(state, name);
	else return state.page === 'live' ? liveKey(state, name) : shelfKey(state, name);
	return null;
};

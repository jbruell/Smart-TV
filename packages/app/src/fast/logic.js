// The state of the fast pages and what each key does to it. No screen and no server here.

const MIN = 60000;
const HALF_HOUR = 30 * MIN;
export const WINDOW_MS = 180 * MIN;
export const GUIDE_MS = 36 * 60 * MIN;
const EXIT_MS = 3000;
export const MENU = ['Now', 'Live TV', 'Movies', 'TV Shows', 'Anime', 'Search', 'Settings'];
const MENU_PAGES = {'Live TV': 'live', Movies: 'movies'};

const two = (n) => String(n).padStart(2, '0');
export const clock = (ms) => {
	const d = new Date(ms);
	return `${two(d.getHours())}:${two(d.getMinutes())}`;
};
const midnight = (ms, days = 0) => {
	const d = new Date(ms);
	return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
};
export const dayName = (ms, now) => {
	if (ms < midnight(now, 1)) return 'Today';
	return ms < midnight(now, 2) ? 'Tomorrow' : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(ms).getDay()];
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
const splitSportTitle = (title, sport) => {
	const bare = title.replace(/^Live\s+/, '');
	const parts = bare.match(/^([^:]+?)(?: \d\d\/\d\d)?\s*:\s*(.*)$/);
	const league = parts ? LEAGUES[parts[1].trim()] || parts[1].trim() : '';
	const rest = (parts ? parts[2] : bare).split(' : ').pop();
	const teams = TEAM_SPORTS.includes(sport) && rest.match(/^(.+?)\s+[-@]\s+([^,:]+)(?:,\s*(.*))?$/);
	if (!teams || /^Tag \d+|Analyse/.test(teams[1])) return {title: bare};
	return {title: `${teams[1].trim()} – ${teams[2].trim()}`, league, info: teams[3] || ''};
};

export const parseProgram = (raw) => {
	const name = (raw.Name || '').trim();
	const episode = (raw.EpisodeTitle || '').trim();
	const sport = sportOf(name, episode, raw);
	return {
		id: raw.Id,
		channelId: raw.ChannelId,
		title: name,
		episode,
		start: Date.parse(raw.StartDate),
		end: Date.parse(raw.EndDate),
		overview: (raw.Overview || '').replace(/\s+/g, ' ').trim().slice(0, 300),
		sport,
		live: Boolean(sport) && /\blive\b/i.test(name) && !/^Es folgt/.test(name),
		...(sport ? splitSportTitle(name, sport) : null)
	};
};

export const programAt = (programs, channel, at) => (programs[channel.Id] || []).find((p) => p.start <= at && p.end > at) || null;

export const lineups = (channels, programs, now) => {
	const tags = {};
	channels.forEach((channel) => (channel.Tags || []).forEach((tag) => {
		(tags[tag] = tags[tag] || []).push(channel);
	}));
	const known = (channel) => Boolean((programs[channel.Id] || []).length);
	return [
		{name: 'On now', channels: channels.filter((channel) => programAt(programs, channel, now))},
		...Object.keys(tags).sort((a, b) => a.localeCompare(b)).map((name) => ({
			name,
			channels: [...tags[name].filter(known), ...tags[name].filter((channel) => !known(channel))]
		}))
	];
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
const sortKey = (title) => title.replace(/^(The|A|An) /i, '');
const byTitle = (a, b) => sortKey(a.title).localeCompare(sortKey(b.title));
const byRating = (a, b) => b.rating - a.rating;
const byAdded = (a, b) => (a.added < b.added ? 1 : a.added > b.added ? -1 : 0);
const SORTS = {
	'A to Z': (all) => all.slice().sort(byTitle),
	Newest: (all) => all.slice().sort(byAdded),
	'Best rated': (all) => all.slice().sort(byRating),
	'Not watched': (all) => all.filter((m) => !m.played).sort(byTitle)
};

const indexById = (movies) => movies.reduce((all, movie) => {
	all[movie.id] = movie;
	return all;
}, {});
const boxMovies = (box, byId) => box.items.map((item) => byId[item.id || item]).filter(Boolean);
const lines = (title, items) => {
	const out = [];
	for (let i = 0; i < items.length; i += PER_LINE) out.push({title: i ? '' : title, kind: 'poster', items: items.slice(i, i + PER_LINE)});
	return out;
};

const genreChips = (movies) => {
	const counts = {};
	movies.forEach((movie) => movie.genres.forEach((name) => {
		counts[name] = (counts[name] || 0) + 1;
	}));
	return [
		{id: 'All movies', title: 'All movies', count: movies.length},
		...Object.keys(counts).filter((name) => counts[name] > 2).sort((a, b) => counts[b] - counts[a])
			.map((name) => ({id: name, title: name, genre: name, count: counts[name]}))
	];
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
		{title: 'All movies and genres', kind: 'chip', items: genreChips(movies)},
		{title: 'Best rated, not watched', kind: 'poster', items: fresh.slice().sort(byRating).slice(0, ROW_LIMIT)},
		{title: 'Short evening: under 100 minutes', kind: 'poster', items: fresh.filter((m) => m.min > 50 && m.min < 100).sort(byRating).slice(0, ROW_LIMIT)},
		{title: 'Collections', kind: 'poster', items: boxes.filter((box) => boxMovies(box, byId).length).map((box) => ({...box, box: true}))}
	].filter((row) => row.items.length);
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

const allRows = (state, page) => [
	{title: '', kind: 'chip', items: Object.keys(SORTS).map((name) => ({id: name, title: name, sort: name, checked: name === page.sort}))},
	...lines('', SORTS[page.sort](page.genre ? state.movies.filter((m) => m.genres.includes(page.genre)) : state.movies))
];

// ---- state ----

export const top = (state) => state.stack[state.stack.length - 1];
export const movieById = (state, id) => state.movies.find((movie) => movie.id === id) || state.others[id];

const buildRows = (state, page) => {
	if (page.type === 'movies') return movieRows(state.movies, state.boxes);
	if (page.type === 'all') return allRows(state, page);
	if (page.type === 'title') return titleRows(state, movieById(state, page.id));
	if (page.type === 'person') return lines('In your library', (state.people[page.id] || []).map((movie) => movieById(state, movie.id)));
	return lines('In the order of release', boxMovies(state.boxes.find((box) => box.id === page.id), indexById(state.movies)));
};

// The rows of a page stay the same object until the data or the sort order changes.
export const rowsOf = (state, page = top(state)) => {
	const stamp = `${state.version}|${page.sort}`;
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
	const kept = state.stack.filter((page) => page.columns && rowsOf(state, page).length).map((page) => {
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

export const changeGuide = (state, changes) => {
	const before = state.lineups && selectedChannel(state);
	Object.assign(state, changes);
	state.lineups = lineups(state.channels, state.programs, state.now);
	state.guideEnd = Object.keys(state.programs).reduce((end, id) => {
		const list = state.programs[id];
		return list.length ? Math.max(end, list[list.length - 1].end) : end;
	}, 0);
	const {live} = state;
	live.group = clamp(live.group, state.lineups.length);
	const at = before ? lineupOf(state).findIndex((channel) => channel.Id === before.Id) : -1;
	live.channel = at >= 0 ? at : clamp(live.channel, lineupOf(state).length);
};

export const createState = ({now, channels = [], programs = {}, movies = [], boxes = [], details = {}, closeOnBack}) => {
	const state = {
		now, channels, programs, movies, boxes, details,
		// true: RETURN at the top closes the app. false: it never does. Undefined: it asks first.
		closeOnBack,
		people: {}, others: {}, version: 0, menu: false, menuIndex: 1, message: '', exitAskedAt: 0,
		live: {group: 0, channel: 0, zone: 'grid', at: 0, from: 0, jump: 0}
	};
	show(state, [{type: 'live'}]);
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
	const at = (days, hours, minutes) => midnight(state.now, days) + (hours * 60 + minutes) * MIN;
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
	const groups = state.lineups.length;
	if (live.zone === 'grid' && !channels.length) live.zone = 'groups';
	if (live.zone === 'groups') {
		if (name === 'UP' || name === 'DOWN') {
			live.group = clamp(live.group + (name === 'UP' ? -1 : 1), groups);
			live.channel = 0;
		}
		if (name === 'LEFT') state.menu = true;
		if ((name === 'RIGHT' || name === 'OK') && channels.length) live.zone = 'grid';
		return null;
	}
	if (live.zone === 'jumps') {
		const all = jumps(state);
		const at = clamp(live.jump, all.length);
		if (name === 'LEFT' && !at) live.zone = 'groups';
		else if (name === 'LEFT' || name === 'RIGHT') {
			live.jump = clamp(at + (name === 'LEFT' ? -1 : 1), all.length);
			showTime(state, all[live.jump].at, true);
		}
		if (name === 'DOWN' || name === 'OK') live.zone = 'grid';
		return null;
	}
	live.channel = clamp(live.channel, channels.length);
	const {cells, index, program} = selectedCell(state);
	if (name === 'UP') {
		if (live.channel) live.channel--;
		else {
			live.zone = 'jumps';
			live.jump = jumpIndex(state);
		}
	}
	if (name === 'DOWN') live.channel = clamp(live.channel + 1, channels.length);
	if (name === 'RIGHT' && cells[index + 1]) showTime(state, cells[index + 1].start);
	if (name === 'LEFT') {
		if (index && cells[index].start > state.now) showTime(state, cells[index - 1].start);
		else live.zone = 'groups';
	}
	if (name === 'OK') {
		if (!program) state.message = 'No programme at this time';
		else if (program.start <= state.now) return {type: 'channel', channel: channels[live.channel], lineup: channels};
		else state.message = `Starts ${program.start < midnight(state.now, 1) ? 'today' : dayName(program.start, state.now)} at ${clock(program.start)}`;
	}
	return null;
};

// ---- shelves ----

const LETTERS = ['', '', 'abc', 'def', 'ghi', 'jkl', 'mno', 'pqrs', 'tuv', 'wxyz'];
const digitOf = (title) => {
	const first = sortKey(title).normalize('NFD').charAt(0).toLowerCase();
	return /\d/.test(first) ? first : String(LETTERS.findIndex((letters) => letters.includes(first)));
};

const choose = (state, row, item) => {
	const page = top(state);
	if (row.kind === 'chip') {
		if (item.sort) {
			page.row = 1;
		} else open(state, {type: 'all', title: item.genre ? `${item.genre}: movies` : 'All movies', genre: item.genre, sort: 'A to Z'});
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
	const letters = page.type === 'all';
	if (/^\d$/.test(name)) {
		if (!letters) return null;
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
	if (name === 'LEFT' && !column) {
		if (state.stack.length > 1) up(state);
		else state.menu = true;
		return null;
	}
	if (!item) return null;
	if (name === 'OK') return choose(state, rows[row], item);
	if (name === 'LEFT' || name === 'RIGHT') {
		const next = clamp(column + (name === 'LEFT' ? -1 : 1), rows[row].items.length);
		setColumn(state, row, next);
		if (letters && !row) {
			page.sort = rows[0].items[next].sort;
			page.columns = {0: next};
		}
	}
	if (name === 'UP' || name === 'DOWN') {
		page.row = clamp(row + (name === 'UP' ? -1 : 1), rows.length);
		// The lines of a grid keep the column.
		if (letters && page.row && row) setColumn(state, page.row, column);
	}
	return null;
};

// ---- keys ----

const pageIndex = (state) => MENU.findIndex((name) => MENU_PAGES[name] === state.stack[0].type);
const goTo = (state, type) => {
	show(state, [type === 'live' ? {type} : {type, row: 0, columns: {}}]);
	if (type === 'live') resetLive(state);
};

const menuKey = (state, name) => {
	const page = MENU_PAGES[MENU[state.menuIndex]];
	if (name === 'UP' || name === 'DOWN') {
		state.menuIndex = (state.menuIndex + (name === 'UP' ? MENU.length - 1 : 1)) % MENU.length;
		const next = MENU_PAGES[MENU[state.menuIndex]];
		if (next && next !== state.stack[0].type) goTo(state, next);
	}
	if (name === 'OK' && !page) return {type: 'menu', name: MENU[state.menuIndex]};
	if (name === 'OK' || name === 'RIGHT') {
		if (state.page === 'movies' && !state.movies.length) state.message = 'The movies are not loaded yet';
		else state.menu = false;
	}
	return null;
};

const topBack = (state) => {
	if (state.closeOnBack === false) return null;
	if (state.closeOnBack || (state.exitAskedAt && state.now - state.exitAskedAt <= EXIT_MS)) return {type: 'exit'};
	state.exitAskedAt = state.now;
	state.message = 'Press RETURN again to close Moonfin';
	return null;
};

export const key = (state, name) => {
	state.message = '';
	if (name !== 'RETURN') state.exitAskedAt = 0;
	if (name === 'EXIT' || name === 'GUIDE') {
		goTo(state, 'live');
		state.menu = false;
	} else if (name === 'RETURN') {
		if (state.menu) state.menu = false;
		else if (state.stack.length > 1) up(state);
		else return topBack(state);
	} else if (state.menu) return menuKey(state, name);
	else {
		const command = state.page === 'live' ? liveKey(state, name) : shelfKey(state, name);
		if (state.menu) state.menuIndex = pageIndex(state);
		return command;
	}
	return null;
};

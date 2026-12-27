import {getServerUrl} from '../services/jellyfinApi';
import {
	PAGES, WINDOW_MS, baseOf, boardOf, cellsOf, clock, columnOf, dayName, eventFocus, focusOf, jumpIndex, jumps, minutesLeft, movieById,
	noGuide, programAt, rowsOf, selectedCell, selectedChannel, top, viewsOf, windowFrom
} from './logic';
import football from './img/football.jpg';
import darts from './img/darts.jpg';
import snooker from './img/snooker.jpg';
import handball from './img/handball.jpg';

import './fast.less';

const REST_MS = 150;
const MESSAGE_MS = 3000;
const MIN = 60000;
const LOGOS_KEPT = 40;

const PICTURES = {Football: football, Darts: darts, Snooker: snooker, Handball: handball};
// The tint behind the text, and the ink on the light plate.
const COLORS = {
	Football: ['12,34,10', '#1c5a22'], Darts: ['52,8,14', '#8c1522'], Snooker: ['2,34,32', '#075a54'],
	Handball: ['7,28,66', '#17478c'], 'American football': ['28,20,56', '#4d3590'], Basketball: ['60,30,10', '#8a4312'],
	'Ice hockey': ['16,40,58', '#1d5878'], Tennis: ['16,36,70', '#24508f'], Motorsport: ['34,34,38', '#3c3c44'],
	'Winter sport': ['24,42,58', '#2d5a7a'], Cycling: ['50,42,14', '#6d5a12']
};
const NEUTRAL = ['26,26,30', '#26262b'];
const MOVIE_INK = '#1d1d21';
const PAGE_CAPS = [['RED'], ['GREEN'], ['YELLOW'], ['BLUE'], ['BLUE', 'BLUE'], ['0'], ['0', '0']];
const SECTIONS = {now: 'Now', live: 'Live TV'};
const GRIDS = ['all', 'genres', 'collections'];
const MAX_VIEWS = 8;
const CHANNEL_KEYS = 'CH ▲▼';

const SCRIMS = {
	plain: (c) => `linear-gradient(120deg,rgb(${c}),#141417)`,
	shelf: (c) => `linear-gradient(90deg,rgba(${c},.93) 0,rgba(${c},.84) 40%,rgba(${c},.12) 74%,rgba(${c},0) 100%),linear-gradient(rgba(${c},0) 30%,rgba(${c},.84) 74%)`,
	guide: (c) => `linear-gradient(90deg,rgba(${c},.96) 0,rgba(${c},.86) 60%,rgba(${c},.45) 100%),linear-gradient(rgba(${c},0) 14%,rgba(${c},.86) 42%)`
};

// Fixed sizes, so a position is a calculation and never a measurement.
const HEIGHT = {poster: 342, cast: 244, action: 124, filter: 112, genre: 242};
const STEP = {poster: 240, cast: 200};
const KEEP = {poster: 4, cast: 9};
const PER_LINE = 6;
const HEADING = 64;
const SHELF_VIEW = 600;
const GRID_VIEW = 815;
const CHANNEL_ROW = 84;
const PX_PER_MIN = 6.4;
const BOARD_BOTTOM = 950;
const BOARD_HEIGHT = 962;
const BOARD_MARGIN = 200;
const CHOICE_ROW = 80;
const CHOICE_FOCUS = 104;
const CHOICE_TOP = 44;
const CHOICE_VIEW = 796;

const create = (parent, className, tag = 'div') => {
	const el = document.createElement(tag);
	if (className) el.className = className;
	if (parent) parent.appendChild(el);
	return el;
};
const setText = (el, text) => {
	if (el.textContent !== text) el.textContent = text;
};
const setClass = (el, name) => {
	if (el.className !== name) el.className = name;
};
const setShift = (el, x, y) => {
	const value = `translate(${x}px, ${y}px)`;
	if (el.style.transform !== value) el.style.transform = value;
};
const setShown = (el, shown) => {
	const value = shown ? '' : 'none';
	if (el.style.display !== value) el.style.display = value;
};
// Brings a list of elements to `count`, for the short lists that seldom change.
const setCount = (parent, count, make) => {
	while (parent.children.length > count) parent.removeChild(parent.lastChild);
	while (parent.children.length < count) make(parent);
};

const setFlag = (el, name, on) => {
	if (!on) el.removeAttribute(name);
	else if (el.getAttribute(name) !== 'true') el.setAttribute(name, 'true');
};
const createCap = (parent, name) => {
	const colour = ['RED', 'GREEN', 'YELLOW', 'BLUE'].includes(name);
	const el = create(parent, colour ? `fast-colour fast-${name.toLowerCase()}` : 'fast-cap', colour ? 'i' : 'b');
	if (!colour) setText(el, name);
	return el;
};

const has = (raw, type) => !raw?.ImageTags || Boolean(raw.ImageTags[type]);
const imageUrl = (id, type, size, tag) =>
	`${getServerUrl()}/Items/${encodeURIComponent(id)}/Images/${type}?${size}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`;
const posterUrl = (item) => has(item.raw, 'Primary') &&
	imageUrl(item.id, 'Primary', 'fillWidth=214&fillHeight=321&quality=80', item.raw?.ImageTags?.Primary);
const logoUrl = (item) => item && has(item.raw, 'Logo') &&
	imageUrl(item.id, 'Logo', 'maxWidth=620&maxHeight=128&quality=85', item.raw?.ImageTags?.Logo);
const channelLogo = (channel) =>
	has(channel, 'Primary') && imageUrl(channel.Id, 'Primary', 'maxWidth=150&maxHeight=52&quality=90', channel.ImageTags?.Primary);
const backdropUrl = (item) => {
	const tags = item.raw?.BackdropImageTags;
	return !tags || tags.length ? imageUrl(item.id, 'Backdrop', 'maxWidth=1280&quality=70', tags?.[0]) : '';
};

const duration = (min) => (min > 59 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);
const qualityOf = (width) => {
	if (!width) return '';
	if (width > 2500) return '4K';
	return width > 1300 ? '1080p' : '720p';
};
const boxFacts = (box, state) => {
	const inside = box.items.map((item) => movieById(state, item.id || item)).filter(Boolean);
	return [`${inside.length} titles`, `${inside.filter((movie) => !movie.played).length} not watched`];
};
const movieFacts = (movie) => [
	movie.year && String(movie.year),
	movie.min && duration(movie.min),
	movie.rating && `★ ${movie.rating.toFixed(1)}`,
	movie.critics && `Critics ${movie.critics}%`,
	movie.age,
	movie.genres.slice(0, 2).join(', '),
	qualityOf(movie.raw?.Width)
];
const DOT = '  ·  ';
const joined = (facts) => facts.filter(Boolean).join(DOT);

// The item the head of a shelf page tells about: the one with the focus, else one that stands for it.
const heroOf = (state, page, row, item) => {
	if (page.type === 'title') return movieById(state, page.id);
	if (row?.kind === 'poster') return item;
	if (row?.kind === 'genre') return item.posters[0];
	const posters = rowsOf(state).find((entry) => entry.kind === 'poster');
	return posters?.items[0] || state.movies[0];
};

const lengthOf = (min) => (min > 59 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')} min` : ''}` : `${min} min`);
const startLabel = (start, now) => {
	const day = new Date(now);
	const at = (days, hours) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + days, hours).getTime();
	if (start < at(1, 0)) return clock(start);
	if (start < at(1, 6)) return `tonight ${clock(start)}`;
	return `${dayName(start, now).toLowerCase()} ${clock(start)}`;
};
const namesOf = (event) => (event.teams.length ? event.teams : [event.title]);
const leagueOf = (event) => (event.league && !event.title.includes(event.league) ? event.league : '');
const channelsOf = (event) => (event.count > 1 ? `${event.channel.Name} and ${event.count - 1} more` : event.channel.Name);

const appendPicture = (parent, url, title) => {
	const withoutPicture = () => setText(create(parent, 'fast-name', 'b'), title);
	if (!url) {
		withoutPicture();
		return;
	}
	const img = create(null, '', 'img');
	img.onerror = () => {
		parent.removeChild(img);
		withoutPicture();
	};
	img.alt = '';
	img.src = url;
	parent.appendChild(img);
};

const CARDS = {
	poster: (el, item) => {
		appendPicture(el, posterUrl(item), item.title);
		if (item.played && !item.pos) setText(create(el, 'fast-seen', 'i'), '✓');
		if (item.pos) create(create(el, 'fast-bar', 'span'), '', 'i').style.width = `${item.pos}%`;
		if (item.box) {
			const badge = create(el, 'fast-badge', 'i');
			badge.setAttribute('data-badge', item.count);
			setText(badge, String(item.count));
		}
	},
	cast: (el, person) => {
		const picture = create(el, 'fast-face');
		if (person.tag) appendPicture(picture, imageUrl(person.id, 'Primary', 'maxWidth=150&quality=80', person.tag), '');
		setText(create(el, '', 'b'), person.name);
		setText(create(el, '', 'small'), person.role);
	},
	filter: (el, item) => {
		setText(create(el, '', 'small'), item.title);
		setText(create(el, '', 'b'), item.value);
		if (item.id === 'sort') createCap(el, '1');
		setText(create(el, '', 'i'), '▼');
	},
	genre: (el, item) => {
		item.posters.forEach((movie, i) => {
			const url = posterUrl(movie);
			if (!url) return;
			const img = create(el, '', 'img');
			img.alt = '';
			img.src = url;
			img.style.left = `${234 - i * 44}px`;
			img.style.zIndex = 3 - i;
		});
		setText(create(el, '', 'b'), item.title);
		setText(create(el, '', 'small'), `${item.count} ${item.count === 1 ? 'title' : 'titles'}`);
	},
	action: (el, item) => setText(el, item.title)
};

// What shows until the server has answered.
export const showConnecting = (root) => {
	setClass(root, 'fast-root');
	const page = create(root, 'fast-layer');
	setText(create(page, 'fast-clock'), clock(Date.now()));
	setText(create(page, 'fast-title'), 'Connecting to Jellyfin');
	const hint = create(create(page, 'fast-hint'), '', 'span');
	createCap(hint, 'RETURN');
	setText(create(hint, '', 'span'), 'Close Moonfin');
	return () => {
		root.removeChild(page);
		root.className = '';
	};
};

export const createView = (root, {isHeld = () => false} = {}) => {
	root.setAttribute('data-fast', '');
	setClass(root, 'fast-root');

	const backdrop = create(root, 'fast-layer');
	backdrop.setAttribute('data-backdrop', '');
	const scrim = create(root, 'fast-layer');
	const page = create(root, 'fast-layer');
	const time = create(page, 'fast-clock');
	const pages = create(page, 'fast-pages');
	PAGES.forEach((name, i) => {
		const entry = create(pages);
		entry.setAttribute('data-page', name);
		const caps = create(entry, 'fast-keys', 'span');
		PAGE_CAPS[i].forEach((cap) => createCap(caps, cap));
		setText(create(entry, '', 'span'), name);
	});
	const views = create(page, 'fast-views');
	const viewsHead = create(views, 'fast-views-head');
	createCap(viewsHead, CHANNEL_KEYS);
	const viewsLabel = create(viewsHead, '', 'span');
	const viewList = create(views);

	const head = create(page);
	const logoBox = create(head, 'fast-logo');
	const title = create(head, 'fast-title');
	const facts = create(head);
	const status = create(facts, '', 'b');
	const details = create(facts, '', 'span');
	const overview = create(facts, '', 'p');
	const pageTitle = create(head, 'fast-page-title');

	const libraryTitle = create(page, 'fast-library-title');
	const libraryName = create(libraryTitle, '', 'span');
	const libraryCount = create(libraryTitle, '', 'small');

	const board = create(page, 'fast-board');
	const boardMoved = create(board, 'fast-board-moved');
	const boardTitle = create(boardMoved, 'fast-label');
	const laterTitle = create(boardMoved, 'fast-label fast-label-later');
	setText(laterTitle, 'Later today');
	const tileList = create(boardMoved);

	const live = create(page);
	const chips = create(live, 'fast-jumps');
	const ticks = create(live, 'fast-ticks');
	setCount(ticks, 7, (parent) => {
		create(parent, '', 'span').style.left = `${parent.children.length * 30 * PX_PER_MIN - 30 * PX_PER_MIN}px`;
	});
	const channelList = create(create(live, 'fast-channels'));
	const nowMark = create(live, 'fast-now');

	const shelf = create(page, 'fast-shelf');
	const rowList = create(shelf, 'fast-rows');

	const empty = create(page, 'fast-empty');
	empty.setAttribute('data-empty', '');

	const panel = create(page, 'fast-panel');
	const panelTitle = create(panel, 'fast-panel-title');
	const choiceList = create(create(panel, 'fast-choices'));

	const hint = create(page, 'fast-hint');
	hint.setAttribute('data-hint', '');
	const messageBox = create(root, 'fast-message');
	messageBox.setAttribute('data-message', '');

	let focused = null;
	const setFocus = (el, ink = '') => {
		if (focused && focused !== el) {
			focused.removeAttribute('data-focus');
			if (focused.style.color) focused.style.color = '';
		}
		focused = el;
		if (!el) return;
		if (el.getAttribute('data-focus') !== 'true') el.setAttribute('data-focus', 'true');
		if (ink || el.style.color) el.style.color = ink;
	};

	// ---- what waits until the focus rests ----

	let wanted = null;
	let shownKey = null;
	// The picture that is asked for, whether it is there, and what goes over it.
	let shownUrl = null;
	let pictured = false;
	let shade = null;
	let restTimer = null;
	let logos = [];
	let loadingBackdrop = null;

	const logoOf = (item) => {
		const url = logoUrl(item);
		return url ? logos.find((entry) => entry.url === url) : null;
	};
	const showLogo = (item) => {
		const entry = logoOf(item);
		const img = entry ? entry.img : null;
		if (logoBox.firstChild !== img) {
			if (logoBox.firstChild) logoBox.removeChild(logoBox.firstChild);
			if (img) logoBox.appendChild(img);
		}
		const ready = Boolean(entry?.ready);
		setShown(logoBox, ready);
		setShown(title, !ready);
	};
	const loadLogo = (item) => {
		const url = logoUrl(item);
		if (!url || logoOf(item)) return;
		const entry = {url, img: create(null, '', 'img'), ready: false};
		entry.img.alt = '';
		entry.img.onload = () => {
			entry.ready = true;
			if (wanted?.hero && logoUrl(wanted.hero) === url) showLogo(wanted.hero);
		};
		entry.img.src = url;
		logos = [...logos.slice(1 - LOGOS_KEPT), entry];
	};

	const writeShade = () => {
		scrim.style.background = SCRIMS[shade.name](shade.color);
	};
	const showBackdrop = ({url, color, scrim: name}) => {
		const key = `${url}|${color}|${name}`;
		if (key === shownKey) return;
		shownKey = key;
		shade = {name, color};
		if (url && url === shownUrl) {
			if (pictured) writeShade();
			return;
		}
		shownUrl = url;
		pictured = false;
		backdrop.setAttribute('data-backdrop', url);
		if (loadingBackdrop) loadingBackdrop.onload = loadingBackdrop.onerror = null;
		const plain = () => {
			backdrop.textContent = '';
			shownUrl = null;
			scrim.style.background = SCRIMS.plain(shade.color);
		};
		if (!url) {
			loadingBackdrop = null;
			plain();
			return;
		}
		const img = create(null, 'fast-picture', 'img');
		loadingBackdrop = img;
		img.alt = '';
		img.onload = () => {
			backdrop.appendChild(img);
			while (backdrop.children.length > 2) backdrop.removeChild(backdrop.firstChild);
			pictured = true;
			writeShade();
		};
		img.onerror = plain;
		img.src = url;
	};
	const rest = () => {
		// The TV pauses longer than REST_MS before it repeats a key, and a new picture would stop the next steps.
		if (isHeld()) {
			restTimer = setTimeout(rest, REST_MS);
			return;
		}
		restTimer = null;
		showBackdrop(wanted);
		loadLogo(wanted.hero);
		showLogo(wanted.hero);
		wanted.near.forEach(loadLogo);
	};
	const want = (next) => {
		wanted = next;
		clearTimeout(restTimer);
		if (shownKey === null) rest();
		else restTimer = setTimeout(rest, REST_MS);
	};

	// ---- left side ----

	const drawSide = (state) => {
		const section = SECTIONS[state.page] || 'Movies';
		PAGES.forEach((name, i) => setFlag(pages.children[i], 'data-active', name === section));
		const {label, names, index} = viewsOf(state);
		const first = Math.max(0, Math.min(index - 4, names.length - MAX_VIEWS));
		const shown = names.slice(first, first + MAX_VIEWS);
		setText(viewsLabel, label);
		setCount(viewList, shown.length, (parent) => create(parent));
		shown.forEach((name, i) => {
			const entry = viewList.children[i];
			// The open bouquet is never dimmed, and none is while there is no guide at all.
			const group = state.page === 'live' && first + i && first + i !== index && !noGuide(state) && state.lineups[first + i];
			setText(entry, name);
			if (entry.getAttribute('data-view') !== name) entry.setAttribute('data-view', name);
			setFlag(entry, 'data-active', first + i === index);
			setClass(entry, group && !group.channels.some((channel) => programAt(state.programs, channel, state.now)) ? 'fast-off' : '');
		});
	};

	// ---- now ----

	let tiles = {};

	const buildTile = ({event, big, late}) => {
		const el = create(null, `fast-tile ${big ? 'fast-big' : late ? 'fast-late' : 'fast-small'}${namesOf(event).length > 1 ? ' fast-match' : ''}`);
		el.setAttribute('data-event', event.id);
		setFlag(el, 'data-big', big);
		setFlag(el, 'data-late', late);
		const parts = {el};
		const names = (parent) => namesOf(event).forEach((name) => setText(create(parent, 'fast-team', 'span'), name));
		const [, ink] = COLORS[event.sport] || NEUTRAL;
		if (late) {
			parts.time = create(el, 'fast-time', 'b');
			const text = create(el);
			names(text);
			parts.sub = create(text, '', 'small');
			return parts;
		}
		if (big) {
			const [color] = COLORS[event.sport] || NEUTRAL;
			const picture = PICTURES[event.sport];
			el.style.background = picture
				? `linear-gradient(90deg,rgba(${color},.96) 0,rgba(${color},.78) 46%,rgba(${color},.05) 88%),url(${picture}) 50% / cover`
				: ink;
			const line = create(el, 'fast-tile-head');
			parts.status = create(line, 'fast-status', 'b');
			parts.head = create(line, '', 'span');
			names(create(el, 'fast-teams'));
		} else {
			el.style.background = ink;
			names(create(el, 'fast-teams'));
			const logo = channelLogo(event.channel);
			if (logo) appendPicture(create(el, 'fast-tile-logo'), logo, event.channel.Name);
		}
		parts.sub = create(el, '', 'small');
		parts.bar = create(el, 'fast-bar', 'span');
		create(parts.bar, '', 'i');
		return parts;
	};

	const updateTile = (parts, {event, big, late, x, y, w, h}, now) => {
		const {el, time: start, status: mark, head: line, sub, bar} = parts;
		const running = event.start <= now;
		const left = running ? `${lengthOf(Math.round((event.end - now) / MIN))} left` : '';
		const place = `${x}|${y}|${w}|${h}`;
		if (parts.place !== place) {
			parts.place = place;
			el.style.left = `${x}px`;
			el.style.top = `${y}px`;
			el.style.width = `${w}px`;
			el.style.height = `${h}px`;
		}
		if (late) {
			setText(start, clock(event.start));
			setText(sub, joined([leagueOf(event) || event.sport, event.channel.Name]));
			return;
		}
		if (big) {
			setText(mark, running ? (event.live ? 'Live' : 'On TV') : startLabel(event.start, now));
			setText(line, joined([leagueOf(event), event.info]));
			setText(sub, joined([channelsOf(event), left || `in ${lengthOf(Math.round((event.start - now) / MIN))}`]));
		} else {
			const league = leagueOf(event);
			setText(sub, [league.length < 16 && league, left].filter(Boolean).join(' · '));
		}
		setShown(bar, running);
		const done = running && `${Math.max(2, Math.min(100, (now - event.start) / (event.end - event.start) * 100))}%`;
		if (done && parts.done !== done) bar.firstChild.style.width = parts.done = done;
	};

	const drawBoard = (state) => {
		const {tiles: all, title: heading} = boardOf(state);
		const at = eventFocus(state);
		const focus = all[at];
		const shift = focus ? Math.max(0, focus.y + focus.h - BOARD_BOTTOM) : 0;
		setShift(boardMoved, 0, -shift);
		setText(boardTitle, heading);
		setShown(laterTitle, all.some((tile) => tile.late));
		const near = all.filter((tile) => tile.y < shift + BOARD_HEIGHT + BOARD_MARGIN && tile.y + tile.h > shift - BOARD_MARGIN);
		const next = {};
		near.forEach((tile, i) => {
			const stamp = `${tile.big}|${tile.late}|${tile.event.title}|${tile.event.channel.Id}|${tile.event.sport}`;
			let drawn = tiles[tile.id];
			if (drawn?.stamp !== stamp) {
				if (drawn) tileList.removeChild(drawn.el);
				drawn = buildTile(tile);
				drawn.stamp = stamp;
			}
			delete tiles[tile.id];
			next[tile.id] = drawn;
			updateTile(drawn, tile, state.now);
			if (tileList.children[i] !== drawn.el) tileList.insertBefore(drawn.el, tileList.children[i] || null);
		});
		while (tileList.children.length > near.length) tileList.removeChild(tileList.lastChild);
		tiles = next;

		const [color, ink] = COLORS[focus?.event.sport] || NEUTRAL;
		want({url: '', color, scrim: 'plain', hero: null, near: []});
		setFocus(focus ? next[focus.id].el : empty, focus?.late ? ink : '');
		const sports = viewsOf(state).names.length > 1;
		return {
			blank: focus ? '' : `No live sport in the guide${state.channels.length ? '' : '. The server sent no channels. Trying again.'}`,
			hints: [
				focus && ['OK', focus.event.start <= state.now ? 'Watch' : 'Show in the guide'],
				sports && [CHANNEL_KEYS, 'Sport'],
				!focus && state.closeOnBack !== false && ['RETURN', 'Close Moonfin']
			]
		};
	};

	// ---- live tv ----

	let drawnPrograms = null;
	const channelRows = {};

	const buildChannel = (state, channel, from) => {
		const el = create(null, programAt(state.programs, channel, state.now) ? 'fast-channel' : 'fast-channel fast-off');
		el.setAttribute('data-channel-row', channel.Id);
		const bare = noGuide(state);
		if (!bare) appendPicture(create(el, 'fast-channel-logo'), channelLogo(channel), channel.Name);
		const line = create(el, 'fast-line');
		const cells = {};
		cellsOf(state, channel).forEach(({start, end, program}) => {
			if (end <= from || start >= from + WINDOW_MS) return;
			const left = Math.max(start, from);
			const width = Math.max(2, (Math.min(end, from + WINDOW_MS) - left) / MIN * PX_PER_MIN - 6);
			const cell = create(line, 'fast-cell');
			if (bare) {
				setText(create(cell, '', 'span'), channel.Name);
				setText(create(cell, '', 'small'), 'No programme data');
			} else if (!program) cell.className += ' fast-gap';
			else if (program.start <= state.now) cell.className += ' fast-current';
			cell.style.left = `${(left - from) / MIN * PX_PER_MIN}px`;
			cell.style.width = `${width}px`;
			if (width <= 50) cell.className += ' fast-short';
			if (program && width > 50) {
				setText(create(cell, '', 'span'), program.title);
				const under = create(cell, '', 'small');
				if (width > 76) setText(create(under, '', 'span'), clock(program.start));
				if (program.live && width > 150) setText(create(create(under, '', 'em'), '', 'i'), 'Live');
			}
			cells[start] = cell;
		});
		return {el, cells};
	};

	const drawChannels = (state) => {
		const {channels} = state.lineups[state.live.group];
		const from = windowFrom(state);
		const at = state.live.channel;
		if (drawnPrograms !== state.programs) {
			drawnPrograms = state.programs;
			Object.keys(channelRows).forEach((i) => {
				channelRows[i].stamp = '';
			});
		}
		const near = (i) => Math.abs(i - at) < 8 && i < channels.length;
		Object.keys(channelRows).forEach((i) => {
			if (near(Number(i))) return;
			channelList.removeChild(channelRows[i].el);
			delete channelRows[i];
		});
		for (let i = Math.max(0, at - 7); near(i); i++) {
			const stamp = `${channels[i].Id}|${baseOf(state.now)}|${from}|${programAt(state.programs, channels[i], state.now)?.id}`;
			const drawn = channelRows[i];
			if (drawn?.stamp === stamp) continue;
			const next = buildChannel(state, channels[i], from);
			next.stamp = stamp;
			next.el.style.top = `${i * CHANNEL_ROW}px`;
			if (drawn) channelList.replaceChild(next.el, drawn.el);
			else channelList.appendChild(next.el);
			channelRows[i] = next;
		}
		setShift(channelList, 0, -Math.max(0, Math.min(at - 3, channels.length - 6)) * CHANNEL_ROW);
		Array.from(ticks.children).forEach((tick, i) => setText(tick, clock(from + i * 30 * MIN)));
		setShown(nowMark, !noGuide(state) && state.now < from + WINDOW_MS && state.now >= from);
		setShift(nowMark, Math.round((state.now - from) / MIN * PX_PER_MIN), 0);
	};

	const drawJumps = (state) => {
		const all = jumps(state);
		setCount(chips, all.length, (parent) => create(parent, '', 'span'));
		const current = state.live.zone === 'jumps' ? Math.min(state.live.jump, all.length - 1) : jumpIndex(state);
		all.forEach((jump, i) => {
			setText(chips.children[i], jump.name);
			setClass(chips.children[i], i === current ? 'fast-on' : '');
		});
		return chips.children[current];
	};

	const drawLive = (state) => {
		const {zone} = state.live;
		const channel = selectedChannel(state);
		const cell = selectedCell(state);
		const program = cell?.program;
		const running = Boolean(program) && program.start <= state.now;
		const bare = noGuide(state);
		setShown(chips, !bare);
		setShown(ticks, !bare);
		drawChannels(state);
		const jump = drawJumps(state);

		setText(title, program ? program.title : bare ? 'No guide data' : state.channels.length ? 'No programme' : 'No channels');
		if (bare) {
			setText(status, '');
			setText(details, 'Jellyfin has no programme list for these channels.');
			setText(overview, 'Moonfin tries again every minute. The channels still work.');
		} else if (program) {
			setText(status, running ? (program.live ? 'Live' : 'On now') : dayName(program.start, state.now));
			setText(details, DOT + joined([
				`${clock(program.start)} to ${clock(program.end)}`,
				channel.Name,
				leagueOf(program),
				program.info,
				running && `${Math.round((program.end - state.now) / MIN)} min left`
			]));
			setText(overview, program.overview === program.title ? '' : program.overview || '');
		} else {
			setText(status, '');
			setText(details, channel ? `${channel.Name}${DOT}from ${clock(cell.start)}` : state.lineups[state.live.group].name);
			setText(overview, state.channels.length ? 'The guide has no programme at this time.' : 'The server sent no channels. Trying again.');
		}

		const [color, ink] = COLORS[program?.sport] || NEUTRAL;
		want({url: PICTURES[program?.sport] || '', color, scrim: 'guide', hero: null, near: []});
		const bouquet = [CHANNEL_KEYS, 'Bouquet'];
		if (!channel) {
			setFocus(empty);
			return {blank: 'No channel in this bouquet', hints: [bouquet]};
		}
		if (zone === 'jumps') {
			setFocus(jump, ink);
			return {hints: [[['◀', '▶'], 'Change the time'], ['▼', 'Channels'], bouquet]};
		}
		setFocus(channelRows[state.live.channel].cells[cell.start], ink);
		const now = programAt(state.programs, channel, state.now);
		return {
			hints: [
				(now || bare) && ['OK', program && !running ? 'Watch this channel now' : 'Watch'],
				bouquet,
				!bare && !state.live.channel && ['▲', 'Change the time']
			]
		};
	};

	// ---- shelves ----

	let drawnPage = null;
	let shelfRows = {};

	const buildRow = (entry) => {
		const el = create(null, `fast-row fast-${entry.kind}s`);
		el.setAttribute('data-row', entry.title);
		if (entry.title) setText(create(el, 'fast-heading'), entry.title);
		const line = create(el, 'fast-cards');
		const cards = entry.items.map((item) => {
			const card = create(null, 'fast-card');
			card.setAttribute('data-card', item.id);
			CARDS[entry.kind](card, item);
			line.appendChild(card);
			return card;
		});
		return {row: entry, el, line, cards};
	};

	const drawShelf = (state) => {
		const current = top(state);
		const rows = rowsOf(state);
		const focus = focusOf(state);
		const grid = GRIDS.includes(current.type);
		if (drawnPage !== current) {
			drawnPage = current;
			rowList.textContent = '';
			shelfRows = {};
		}
		let y = 0;
		const tops = rows.map((entry) => {
			const at = y;
			y += HEIGHT[entry.kind] + (entry.title ? HEADING : 0);
			return at;
		});
		const reach = current.type === 'genres' ? 3 : 2;
		const near = (i) => Math.abs(i - focus.row) <= reach && i < rows.length;
		Object.keys(shelfRows).forEach((i) => {
			if (near(Number(i))) return;
			rowList.removeChild(shelfRows[i].el);
			delete shelfRows[i];
		});
		for (let i = Math.max(0, focus.row - reach); near(i); i++) {
			let drawn = shelfRows[i];
			if (drawn?.row !== rows[i]) {
				const next = buildRow(rows[i]);
				if (drawn) rowList.replaceChild(next.el, drawn.el);
				else rowList.appendChild(next.el);
				drawn = shelfRows[i] = next;
			}
			const place = `${tops[i]}px`;
			if (drawn.el.style.top !== place) drawn.el.style.top = place;
			const {kind, items} = rows[i];
			// A line of a grid fits on the screen and stays where it is.
			if (items.length > PER_LINE && STEP[kind]) setShift(drawn.line, -Math.max(0, columnOf(state, i) - KEEP[kind]) * STEP[kind], 0);
		}
		// The focused row goes to the top, at a row boundary and no further than the end of the list.
		const last = y - (grid ? GRID_VIEW : SHELF_VIEW);
		const limit = last > 0 ? [...tops, y].find((at) => at >= last) : 0;
		const onFirstLine = current.type === 'all' && focus.row < 2;
		setShift(rowList, 0, onFirstLine ? 0 : -Math.min(tops[focus.row] || 0, limit));

		const row = rows[focus.row];
		const hero = heroOf(state, current, row, focus.item);
		setClass(shelf, grid ? 'fast-shelf fast-grid' : 'fast-shelf');
		if (grid) {
			const {genre} = state.filter;
			setText(libraryName, current.type === 'all' ? `${genre === 'All' ? 'All' : genre} movies` : current.type === 'genres' ? 'Genres' : 'Collections');
			setText(libraryCount, current.type === 'all' ? String(current.count) : '');
		} else {
			setText(pageTitle, current.title || '');
			setText(title, hero ? hero.title : current.title || 'Movies');
			if (hero?.box) {
				setText(status, '');
				setText(details, joined(boxFacts(hero, state)));
			} else {
				const label = hero ? (hero.pos ? minutesLeft(hero) : hero.played && 'Watched') || '' : '';
				setText(status, label);
				setText(details, hero ? (label && DOT) + joined(movieFacts(hero)) : '');
			}
			setText(overview, (hero?.box ? hero.raw?.Overview : hero?.overview) || '');
			showLogo(hero);
		}
		want({
			url: hero ? backdropUrl(hero) : '', color: hero?.tint || NEUTRAL[0], scrim: grid ? 'guide' : 'shelf', hero: grid ? null : hero,
			near: !grid && row?.kind === 'poster'
				? [row.items[focus.column + 1], row.items[focus.column - 1], ...[1, -1].map((step) => {
					const next = rows[focus.row + step];
					return next?.kind === 'poster' && next.items[columnOf(state, focus.row + step)];
				})].filter(Boolean)
				: []
		});
		setFocus(row ? shelfRows[focus.row].cards[focus.column] : empty);

		const noMatch = current.type === 'all' && rows.length === 1;
		const blank = !state.movies.length ? 'The movies are not loaded yet' : noMatch ? 'Nothing matches these filters' : !rows.length && 'Nothing here yet';
		const action = () => (focus.column ? 'Select' : 'Play');
		const sorted = current.type === 'all';
		return {
			blank: blank || '',
			hints: [
				row && ['OK', row.kind === 'action' ? action() : row.kind === 'filter' ? 'Change' : 'Open'],
				sorted && focus.row === 1 && ['▲', 'Filter'],
				sorted && ['1', `Sort: ${state.filter.sort}`],
				sorted && ['2–9', 'Letter'],
				[CHANNEL_KEYS, 'View'],
				sorted && state.filter.genre !== 'All' && ['RETURN', 'All genres'],
				state.stack.length > 1 && ['RETURN', 'Back']
			]
		};
	};

	// ---- filter panel ----

	let drawnChoice = null;

	const drawChoice = (state, color) => {
		const {choice} = state;
		setShown(panel, Boolean(choice));
		if (drawnChoice !== choice) {
			drawnChoice = choice;
			choiceList.textContent = '';
			choice?.options.forEach(({value, count}) => {
				const el = create(choiceList, 'fast-choice');
				el.setAttribute('data-choice', value);
				setText(create(el, '', 'span'), value);
				if (value === state.filter[choice.key]) setText(create(el, '', 'b'), '✓');
				if (count !== undefined) setText(create(el, '', 'small'), String(count));
			});
		}
		if (!choice) return null;
		panel.style.background = `rgba(${color},.97)`;
		setText(panelTitle, choice.key.charAt(0).toUpperCase() + choice.key.slice(1));
		const focusAt = CHOICE_TOP + choice.index * CHOICE_ROW;
		const height = CHOICE_TOP + choice.options.length * CHOICE_ROW + CHOICE_FOCUS - CHOICE_ROW;
		const shift = Math.min(Math.max(0, focusAt - (CHOICE_VIEW - CHOICE_FOCUS) * 0.42), Math.max(0, height - CHOICE_VIEW + 110));
		setShift(choiceList, 0, -Math.round(shift));
		setFocus(choiceList.children[choice.index], MOVIE_INK);
		return [['OK', 'Select'], ['RETURN', 'Close']];
	};

	const drawHint = (parts) => {
		const shown = parts.filter(Boolean);
		setCount(hint, shown.length, (parent) => create(parent, '', 'span'));
		shown.forEach(([keys, text], i) => {
			const el = hint.children[i];
			const stamp = `${keys}|${text}`;
			if (el.getAttribute('data-keys') === stamp) return;
			el.setAttribute('data-keys', stamp);
			el.textContent = '';
			[].concat(keys).forEach((name) => createCap(el, name));
			setText(create(el, '', 'span'), text);
		});
	};

	let messageTimer = null;
	const message = (text, stays) => {
		clearTimeout(messageTimer);
		setText(messageBox, text || '');
		setShown(messageBox, Boolean(text));
		if (text && !stays) messageTimer = setTimeout(() => message(''), MESSAGE_MS);
	};
	message('');

	return {
		draw: (state) => {
			const isLive = state.page === 'live';
			const isNow = state.page === 'now';
			const isGrid = GRIDS.includes(state.page);
			if (page.getAttribute('data-fast-page') !== state.page) {
				page.setAttribute('data-fast-page', state.page);
				setShown(live, isLive);
				setShown(board, isNow);
				setShown(shelf, !isLive && !isNow);
				setShown(head, !isNow && !isGrid);
				setShown(libraryTitle, isGrid);
				setShown(pageTitle, !isLive);
				setClass(facts, isLive ? 'fast-facts fast-facts-live' : 'fast-facts');
				if (isLive) showLogo(null);
			}
			setText(time, clock(state.now));
			const {blank, hints} = isNow ? drawBoard(state) : isLive ? drawLive(state) : drawShelf(state);
			drawSide(state);
			setText(empty, blank || '');
			setShown(empty, Boolean(blank));
			const choosing = drawChoice(state, isGrid ? wanted.color : NEUTRAL[0]);
			setClass(hint, choosing ? 'fast-hint fast-hint-panel' : 'fast-hint');
			drawHint(choosing || hints);
		},
		message,
		destroy: () => {
			clearTimeout(restTimer);
			clearTimeout(messageTimer);
			root.textContent = '';
			root.removeAttribute('data-fast');
			root.className = '';
		}
	};
};

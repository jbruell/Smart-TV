import {getServerUrl} from '../services/jellyfinApi';
import {
	MENU, WINDOW_MS, baseOf, cellsOf, clock, columnOf, dayName, focusOf, jumpIndex, jumps, minutesLeft, movieById, programAt,
	rowsOf, selectedAt, selectedCell, selectedChannel, top, windowFrom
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
	Handball: ['7,28,66', '#17478c'], 'American football': ['20,40,20', '#2a5a2a'], Basketball: ['60,30,10', '#8a4312'],
	'Ice hockey': ['16,40,58', '#1d5878'], Tennis: ['16,36,70', '#24508f'], Motorsport: ['34,34,38', '#3c3c44'],
	'Winter sport': ['24,42,58', '#2d5a7a'], Cycling: ['50,42,14', '#6d5a12']
};
const NEUTRAL = ['26,26,30', '#26262b'];

const SCRIMS = {
	plain: (c) => `linear-gradient(120deg,rgb(${c}),#141417)`,
	shelf: (c) => `linear-gradient(90deg,rgba(${c},.93) 0,rgba(${c},.84) 40%,rgba(${c},.12) 74%,rgba(${c},0) 100%),linear-gradient(rgba(${c},0) 30%,rgba(${c},.84) 74%)`,
	guide: (c) => `linear-gradient(90deg,rgba(${c},.96) 0,rgba(${c},.86) 60%,rgba(${c},.45) 100%),linear-gradient(rgba(${c},0) 14%,rgba(${c},.86) 42%)`
};

// Fixed sizes, so a position is a calculation and never a measurement.
const HEIGHT = {poster: 342, cast: 244, chip: 112, action: 124};
const STEP = {poster: 240, cast: 200, chip: 330, action: 0};
const KEEP = {poster: 4, cast: 9, chip: 3, action: 9};
const HEADING = 64;
const SHELF_VIEW = 560;
const CHANNEL_ROW = 84;
const PX_PER_MIN = 6.4;
const GROUP_ROW = 72;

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

const has = (raw, type) => !raw?.ImageTags || Boolean(raw.ImageTags[type]);
const imageUrl = (id, type, size, tag) =>
	`${getServerUrl()}/Items/${encodeURIComponent(id)}/Images/${type}?${size}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`;
const posterUrl = (item) => has(item.raw, 'Primary') &&
	imageUrl(item.id, 'Primary', 'fillWidth=214&fillHeight=321&quality=80', item.raw?.ImageTags?.Primary);
const logoUrl = (item) => item && has(item.raw, 'Logo') &&
	imageUrl(item.id, 'Logo', 'maxWidth=620&maxHeight=128&quality=85', item.raw?.ImageTags?.Logo);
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
	if (item?.genre) return state.movies.find((movie) => movie.genres.includes(item.genre));
	const posters = rowsOf(state).find((entry) => entry.kind === 'poster');
	return posters?.items[0] || state.movies[0];
};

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
	},
	cast: (el, person) => {
		const picture = create(el, 'fast-face');
		if (person.tag) appendPicture(picture, imageUrl(person.id, 'Primary', 'maxWidth=150&quality=80', person.tag), '');
		setText(create(el, '', 'b'), person.name);
		setText(create(el, '', 'small'), person.role);
	},
	chip: (el, item) => {
		setText(create(el, '', 'b'), item.title);
		if (item.checked || item.count) setText(create(el, '', 'small'), item.checked ? '✓' : String(item.count));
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
	setText(create(hint, '', 'b'), 'RETURN');
	setText(create(hint, '', 'span'), 'Close Moonfin');
	return () => {
		root.removeChild(page);
		root.className = '';
	};
};

export const createView = (root) => {
	root.setAttribute('data-fast', '');
	setClass(root, 'fast-root');

	const backdrop = create(root, 'fast-layer');
	backdrop.setAttribute('data-backdrop', '');
	const scrim = create(root, 'fast-layer');
	const page = create(root, 'fast-layer');
	const time = create(page, 'fast-clock');
	const menu = create(page, 'fast-menu');
	MENU.forEach((name) => {
		const entry = create(menu);
		entry.setAttribute('data-menu-item', name);
		setText(entry, name);
	});
	const logoBox = create(page, 'fast-logo');
	const title = create(page, 'fast-title');
	const facts = create(page);
	const status = create(facts, '', 'b');
	const details = create(facts, '', 'span');
	const overview = create(facts, '', 'p');
	const pageTitle = create(page, 'fast-page-title');

	const live = create(page);
	const groups = create(create(live, 'fast-groups'));
	const chips = create(live, 'fast-jumps');
	const ticks = create(live, 'fast-ticks');
	setCount(ticks, 6, (parent) => {
		create(parent, '', 'span').style.left = `${parent.children.length * 30 * PX_PER_MIN - 30 * PX_PER_MIN}px`;
	});
	const channelList = create(create(live, 'fast-channels'));
	const nowMark = create(live, 'fast-now');

	const shelf = create(page, 'fast-shelf');
	const rowList = create(shelf, 'fast-rows');
	const empty = create(shelf, 'fast-empty');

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

	const showBackdrop = ({url, color, scrim: name}) => {
		const key = `${url}|${color}`;
		if (key === shownKey) return;
		shownKey = key;
		backdrop.setAttribute('data-backdrop', url);
		if (loadingBackdrop) loadingBackdrop.onload = loadingBackdrop.onerror = null;
		const plain = () => {
			backdrop.textContent = '';
			scrim.style.background = SCRIMS.plain(color);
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
			scrim.style.background = SCRIMS[name](color);
		};
		img.onerror = plain;
		img.src = url;
	};
	const rest = () => {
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

	// ---- live tv ----

	let drawnLineups = null;
	let drawnPrograms = null;
	const channelRows = {};

	const drawGroups = (state) => {
		if (drawnLineups !== state.lineups) {
			drawnLineups = state.lineups;
			setCount(groups, state.lineups.length, (parent) => {
				const el = create(parent);
				create(el, '', 'span');
				create(el, '', 'small');
			});
			state.lineups.forEach(({name, channels}, i) => {
				const running = i ? channels.filter((channel) => programAt(state.programs, channel, state.now)).length : 0;
				setText(groups.children[i].firstChild, name);
				setText(groups.children[i].lastChild, running ? String(running) : '');
			});
		}
		state.lineups.forEach((group, i) => setClass(groups.children[i], i === state.live.group ? 'fast-on' : ''));
		setShift(groups, 0, -Math.max(0, state.live.group - 6) * GROUP_ROW);
	};

	const buildChannel = (state, channel, from) => {
		const el = create(null, programAt(state.programs, channel, state.now) ? 'fast-channel' : 'fast-channel fast-off');
		el.setAttribute('data-channel-row', channel.Id);
		appendPicture(
			create(el, 'fast-channel-logo'),
			has(channel, 'Primary') && imageUrl(channel.Id, 'Primary', 'maxWidth=150&maxHeight=52&quality=90', channel.ImageTags?.Primary),
			channel.Name
		);
		const line = create(el, 'fast-line');
		const cells = {};
		cellsOf(state, channel).forEach(({start, end, program}) => {
			if (end <= from || start >= from + WINDOW_MS) return;
			const left = Math.max(start, from);
			const width = Math.max(2, (Math.min(end, from + WINDOW_MS) - left) / MIN * PX_PER_MIN - 6);
			const cell = create(line, 'fast-cell');
			if (!program) cell.className += ' fast-gap';
			else if (program.start <= state.now) cell.className += ' fast-current';
			cell.style.left = `${(left - from) / MIN * PX_PER_MIN}px`;
			cell.style.width = `${width}px`;
			if (width <= 50) cell.className += ' fast-short';
			if (program?.live && width > 200) setText(create(create(cell, '', 'em'), '', 'i'), 'Live');
			if (program && width > 50) setText(create(cell, '', 'span'), program.title);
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
		setShown(nowMark, state.now < from + WINDOW_MS && state.now >= from);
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
		drawGroups(state);
		drawChannels(state);
		const jump = drawJumps(state);

		setText(title, program ? program.title : state.channels.length ? 'No programme' : 'No channels');
		if (program) {
			setText(status, running ? (program.live ? 'Live' : 'On now') : dayName(program.start, state.now));
			setText(details, DOT + joined([
				`${clock(program.start)} to ${clock(program.end)}`,
				channel.Name,
				program.league && !program.title.includes(program.league) && program.league,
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
		if (!state.menu) {
			if (zone === 'jumps') setFocus(jump, ink);
			else if (zone === 'groups' || !channel) setFocus(groups.children[state.live.group], ink);
			else setFocus(channelRows[state.live.channel].cells[cell.start], ink);
		}
		if (zone === 'groups' || !channel) return [['▲▼', 'Bouquet'], channel && ['OK', 'Channels'], ['◀', 'Menu']];
		if (zone === 'jumps') return [['◀▶', 'Time'], ['▼', 'Channels']];
		return [
			['▲▼◀▶', 'Choose'],
			running && ['OK', 'Watch'],
			!(cell.index && selectedAt(state) > state.now) && ['◀', 'Bouquets']
		];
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
		if (drawnPage !== current) {
			drawnPage = current;
			rowList.textContent = '';
			shelfRows = {};
		}
		let y = 0;
		let focusY = 0;
		const tops = rows.map((entry, i) => {
			const at = y;
			if (i === focus.row) focusY = at;
			y += HEIGHT[entry.kind] + (entry.title ? HEADING : 0);
			return at;
		});
		const near = (i) => Math.abs(i - focus.row) < 3 && i < rows.length;
		Object.keys(shelfRows).forEach((i) => {
			if (near(Number(i))) return;
			rowList.removeChild(shelfRows[i].el);
			delete shelfRows[i];
		});
		for (let i = Math.max(0, focus.row - 2); near(i); i++) {
			let drawn = shelfRows[i];
			if (drawn?.row !== rows[i]) {
				const next = buildRow(rows[i]);
				if (drawn) rowList.replaceChild(next.el, drawn.el);
				else rowList.appendChild(next.el);
				drawn = shelfRows[i] = next;
			}
			const place = `${tops[i]}px`;
			if (drawn.el.style.top !== place) drawn.el.style.top = place;
			const {kind} = rows[i];
			setShift(drawn.line, -Math.max(0, columnOf(state, i) - KEEP[kind]) * STEP[kind], 0);
		}
		setShift(rowList, 0, -Math.min(focusY, Math.max(0, y - SHELF_VIEW)));

		const row = rows[focus.row];
		const hero = heroOf(state, current, row, focus.item);
		setText(empty, rows.length ? '' : 'Nothing here yet');
		setShown(empty, !rows.length);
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
		want({
			url: hero ? backdropUrl(hero) : '', color: hero?.tint || NEUTRAL[0], scrim: 'shelf', hero,
			near: row?.kind === 'poster'
				? [row.items[focus.column + 1], row.items[focus.column - 1], ...[1, -1].map((step) => {
					const next = rows[focus.row + step];
					return next?.kind === 'poster' && next.items[columnOf(state, focus.row + step)];
				})].filter(Boolean)
				: []
		});
		if (!state.menu) setFocus(row ? shelfRows[focus.row].cards[focus.column] : empty);

		const deeper = state.stack.length > 1;
		return [
			['▲▼◀▶', 'Choose'],
			row && ['OK', row.kind === 'action' && !focus.column ? 'Play' : 'Select'],
			current.type === 'all' && ['2 to 9', 'Jump to a letter'],
			!focus.column && ['◀', deeper ? 'Back' : 'Menu'],
			focus.column > 0 && deeper && ['RETURN', 'Back']
		];
	};

	const drawHint = (parts) => {
		const shown = parts.filter(Boolean);
		setCount(hint, shown.length, (parent) => {
			const el = create(parent, '', 'span');
			create(el, '', 'b');
			create(el, '', 'span');
		});
		shown.forEach(([keys, text], i) => {
			setText(hint.children[i].firstChild, keys);
			setText(hint.children[i].lastChild, text);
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
			if (page.getAttribute('data-fast-page') !== state.page) {
				page.setAttribute('data-fast-page', state.page);
				setShown(live, isLive);
				setShown(shelf, !isLive);
				setShown(pageTitle, !isLive);
				setClass(facts, isLive ? 'fast-facts fast-facts-live' : 'fast-facts');
				if (isLive) showLogo(null);
			}
			setText(time, clock(state.now));
			setClass(live, state.menu ? 'fast-dim' : '');
			setClass(shelf, state.menu ? 'fast-shelf fast-dim' : 'fast-shelf');
			const hints = isLive ? drawLive(state) : drawShelf(state);
			const base = state.stack[0].type === 'live' ? 'Live TV' : 'Movies';
			MENU.forEach((name, i) => setClass(menu.children[i], !state.menu && name === base ? 'fast-on' : ''));
			if (state.menu) setFocus(menu.children[state.menuIndex], (isLive && COLORS[selectedCell(state)?.program?.sport] || NEUTRAL)[1]);
			drawHint(state.menu ? [['▲▼', 'Choose'], ['OK', 'Open']] : hints);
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

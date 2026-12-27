import {getServerUrl} from '../services/jellyfinApi';
import {
	DOT, GRIDS, LETTERS, LIBRARIES, LINE_PAGES, PAGES, WINDOW_MS, barOf, baseOf, boardOf, bouquetOf, cellsOf, clock, columnOf, countOf, dayName, duration,
	eventFocus, filmLine, filmTitle, filterOf, focusOf, hasAnime, joined, jumpIndex, jumps, minutesLeft, movieById, noGuide, noticeText, openSeason, overFocus, overRows,
	placeOf, programAt, rowsOf, sectionOf, selectedCell, selectedChannel, startLabel, titlesOf, top, viewsOf, windowFrom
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
// Where the round picture of a sport sits in its large one.
const THUMBS = {Football: '100% 39% / 361%', Darts: '100% 54% / 278%', Snooker: '92% 26% / 458%', Handball: '99% 57% / 361%'};
const LETTER = {'American football': 'NFL', Basketball: 'NBA', 'Ice hockey': 'NHL'};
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
const SECTIONS = {now: 'Now', live: 'Live TV', search: 'Search', settings: 'Settings'};
const MAX_VIEWS = 8;
const CHANNEL_KEYS = 'CH ▲▼';

const SCRIMS = {
	plain: (c) => `linear-gradient(120deg,rgb(${c}),#141417)`,
	shelf: (c) => `linear-gradient(90deg,rgba(${c},.93) 0,rgba(${c},.84) 40%,rgba(${c},.12) 74%,rgba(${c},0) 100%),linear-gradient(rgba(${c},0) 30%,rgba(${c},.84) 74%)`,
	list: (c) => `linear-gradient(90deg,rgba(${c},.94) 0,rgba(${c},.88) 42%,rgba(${c},.5) 64%,rgba(${c},.05) 86%)`,
	guide: (c) => `linear-gradient(90deg,rgba(${c},.96) 0,rgba(${c},.86) 60%,rgba(${c},.45) 100%),linear-gradient(rgba(${c},0) 14%,rgba(${c},.86) 42%)`
};

// Fixed sizes, so a position is a calculation and never a measurement.
const HEIGHT = {poster: 342, cast: 244, action: 124, filter: 112, genre: 242, episode: 318, season: 112, programme: 132, follow: 132, key: 0};
const STEP = {poster: 240, cast: 200, episode: 400, season: 330, programme: 470, follow: 470};
const KEEP = {poster: 4, cast: 9, episode: 2, season: 3, programme: 2, follow: 2};
const EPISODES_DRAWN = 12;
const EPISODES_TURNED = 4;
const PER_LINE = 6;
const HEADING = 64;
const SHELF_VIEW = 600;
const GRID_VIEW = 815;
const SEARCH_VIEW = 630;
const CHANNEL_ROW = 84;
const PX_PER_MIN = 6.4;
const BOARD_BOTTOM = 950;
const BOARD_HEIGHT = 962;
const BOARD_MARGIN = 200;
const LINE = {row: 80, pictured: 100, focus: 104, detail: 158, heading: 76, gap: 24, top: 44};
const LINES_NEAR = 12;
const CHOICE_VIEW = 796;
const LIST_VIEW = 784;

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
const backdropUrl = (item, size = 'maxWidth=1280&quality=70') => {
	const tags = item.raw?.BackdropImageTags;
	return !tags || tags.length ? imageUrl(item.id, 'Backdrop', size, tags?.[0]) : '';
};
const EPISODE_SIZE = 'fillWidth=376&fillHeight=212&quality=75';
const episodeUrl = ({id, raw, show}) => (has(raw, 'Primary')
	? imageUrl(id, 'Primary', EPISODE_SIZE, raw?.ImageTags?.Primary)
	: backdropUrl(show, EPISODE_SIZE));

const qualityOf = (width) => {
	if (!width) return '';
	if (width > 2500) return '4K';
	return width > 1300 ? '1080p' : '720p';
};
const boxFacts = (box, state) => {
	const inside = box.items.map((item) => movieById(state, item.id || item)).filter(Boolean);
	return [`${inside.length} titles`, `${inside.filter((movie) => !movie.played).length} not watched`];
};
const movieFacts = (movie, seasons) => [
	movie.year && String(movie.year),
	movie.series ? seasons && countOf(seasons, 'season', 'seasons') : movie.min && duration(movie.min),
	movie.rating && `★ ${movie.rating.toFixed(1)}`,
	movie.critics && `Critics ${movie.critics}%`,
	movie.age,
	movie.genres.slice(0, 2).join(', '),
	qualityOf(movie.raw?.Width)
];
const stateOf = (movie) => {
	if (movie.pos) return minutesLeft(movie);
	if (movie.unplayed) return countOf(movie.unplayed, 'new episode', 'new episodes');
	return movie.played ? 'Watched' : '';
};
// Specials are no season of their own here.
const seasonCount = ({episodes = []} = {}) =>
	episodes.map(({season}) => season).filter((season, i, all) => season && all.indexOf(season) === i).length;

const timeOf = (seconds) => {
	const all = Math.max(0, Math.floor(seconds || 0));
	const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
	const two = (n) => String(n).padStart(2, '0');
	return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
};

// The title that a card stands for.
const titleAt = (row, column) => {
	const item = row?.items[column];
	if (row?.kind === 'episode') return item?.show;
	return row?.kind === 'poster' ? item : null;
};
// The item the head of a shelf page tells about: the one with the focus, else one that stands for it.
const heroOf = (state, page, row, column) => {
	if (page.type === 'title') return movieById(state, page.id);
	if (row?.kind === 'genre') return row.items[column].posters[0];
	const posters = rowsOf(state).find((entry) => entry.kind === 'poster');
	return titleAt(row, column) || posters?.items[0] || titlesOf(state)[0];
};

const lengthOf = (min) => (min > 59 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')} min` : ''}` : `${min} min`);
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

const appendSeen = (card, parent) => {
	card.setAttribute('data-played', 'true');
	setText(create(parent, 'fast-seen', 'i'), '✓');
};
const appendProgress = (parent, pos) => {
	if (pos) create(create(parent, 'fast-bar', 'span'), '', 'i').style.width = `${pos}%`;
};

const appendThumb = (parent, sport) => {
	const el = create(parent, sport ? 'fast-thumb' : 'fast-thumb fast-plus', 'span');
	const picture = PICTURES[sport];
	if (sport) el.style.background = picture ? `url(${picture}) ${THUMBS[sport]}` : (COLORS[sport] || NEUTRAL)[1];
	if (!picture) setText(el, sport ? LETTER[sport] || sport.charAt(0) : '+');
};

const buildLine = ({name, detail, value, checked, pictured, sport, hook, key, number}) => {
	const el = create(null, ['fast-choice', pictured && 'fast-pictured', detail && 'fast-tall'].filter(Boolean).join(' '));
	el.setAttribute(`data-${hook}`, key);
	setFlag(el, 'data-checked', checked);
	if (pictured) appendThumb(el, sport);
	if (number !== undefined) setText(create(el, 'fast-choice-number', 'i'), String(number));
	const text = create(el, 'fast-choice-text');
	setText(create(text, '', 'span'), name);
	if (detail) setText(create(text, '', 'small'), detail);
	if (checked) setText(create(el, '', 'b'), '✓');
	if (value) setText(create(el, detail ? 'fast-choice-value fast-yields' : 'fast-choice-value', 'small'), value);
	return el;
};
// Lines below each other, of which only the ones near the focus are in the page. A focused line is higher.
const createLines = (parent, view) => {
	const list = create(parent);
	const drawn = {};
	const remove = (i) => {
		drawn[i].els.forEach((el) => list.removeChild(el));
		delete drawn[i];
	};
	return (rows, at) => {
		const near = (i) => Math.abs(i - at) < LINES_NEAR && i < rows.length;
		Object.keys(drawn).forEach((i) => {
			if (!near(Number(i)) || drawn[i].row !== rows[i]) remove(i);
		});
		let y = 0;
		let focusTop = 0;
		let place = 0;
		rows.forEach((row, i) => {
			const [item] = row.items;
			const heading = row.title.trim();
			const start = y;
			if (heading) y += LINE.heading;
			else if (row.title) y += LINE.gap;
			else if (!i) y += LINE.top;
			if (near(i)) {
				if (!drawn[i]) {
					const built = buildLine(item);
					drawn[i] = {row, el: built, els: [built]};
					if (heading) {
						drawn[i].els.unshift(create(null, 'fast-choice-heading'));
						setText(drawn[i].els[0], heading);
					}
				}
				const {el, els} = drawn[i];
				els.forEach((part) => {
					const there = list.children[place++];
					if (there !== part) list.insertBefore(part, there || null);
				});
				if (heading) setShift(els[0], 0, start);
				setShift(el, 0, y);
			}
			if (i === at) {
				focusTop = y;
				y += item.detail ? LINE.detail : LINE.focus;
			} else y += item.pictured ? LINE.pictured : LINE.row;
		});
		setShift(list, 0, -Math.round(Math.min(Math.max(0, focusTop - (view - LINE.focus) * 0.42), Math.max(0, y - view + 110))));
		return drawn[at]?.el;
	};
};

const CARDS = {
	poster: (el, item) => {
		appendPicture(el, posterUrl(item), item.title);
		if (item.played && !item.pos) appendSeen(el, el);
		appendProgress(el, item.pos);
		if (item.box) {
			const badge = create(el, 'fast-badge', 'i');
			badge.setAttribute('data-badge', item.count);
			setText(badge, String(item.count));
		}
	},
	episode: (el, item) => {
		const picture = create(el, 'fast-still');
		appendPicture(picture, episodeUrl(item), '');
		if (item.seen) appendSeen(el, picture);
		appendProgress(picture, item.pos);
		setText(create(el, '', 'b'), item.name);
		setText(create(el, '', 'small'), item.sub);
	},
	season: (el, item) => {
		setText(create(el, '', 'b'), item.title);
		setText(create(el, '', 'small'), String(item.count));
	},
	programme: (el, item) => {
		appendPicture(create(el, 'fast-programme-logo'), channelLogo(item.channel), item.channel.Name);
		const text = create(el);
		setText(create(text, '', 'b'), item.title);
		setText(create(text, '', 'small'), joined([item.when, item.channel.Name]));
	},
	follow: (el, item) => {
		appendThumb(el, item.entry.sp);
		const text = create(el);
		setText(create(text, '', 'b'), item.title);
		setText(create(text, '', 'small'), item.sub);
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
		setText(create(el, '', 'small'), countOf(item.count, 'title', 'titles'));
	},
	action: (el, item) => setText(el, item.title)
};

const createFocus = () => {
	let focused = null;
	return (el, ink = '') => {
		if (focused && focused !== el) {
			focused.removeAttribute('data-focus');
			if (focused.style.color) focused.style.color = '';
		}
		focused = el;
		if (!el) return;
		if (el.getAttribute('data-focus') !== 'true') el.setAttribute('data-focus', 'true');
		if (ink || el.style.color) el.style.color = ink;
	};
};

// Brings the elements in `parent` to the entries and builds only the ones that are new or look different now.
const createKeeper = (parent) => {
	let kept = {};
	return (entries, stampOf, build) => {
		const next = {};
		entries.forEach((entry, i) => {
			const stamp = stampOf(entry);
			let drawn = kept[entry.id];
			if (drawn?.stamp !== stamp) {
				if (drawn) parent.removeChild(drawn.el);
				drawn = build(entry);
				drawn.stamp = stamp;
			}
			delete kept[entry.id];
			next[entry.id] = drawn;
			if (parent.children[i] !== drawn.el) parent.insertBefore(drawn.el, parent.children[i] || null);
		});
		while (parent.children.length > entries.length) parent.removeChild(parent.lastChild);
		kept = next;
		return next;
	};
};

const drawHint = (hint, parts) => {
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

const createMessage = (root) => {
	const box = create(root, 'fast-message');
	box.setAttribute('data-message', '');
	let timer = null;
	const message = (text, stays) => {
		clearTimeout(timer);
		setText(box, text || '');
		setShown(box, Boolean(text));
		if (text && !stays) timer = setTimeout(() => message(''), MESSAGE_MS);
	};
	message('');
	return message;
};

const createNotice = (root) => {
	let box = null;
	let drawn = null;
	return (state) => {
		const {notice} = state;
		if (drawn === notice) return;
		drawn = notice;
		if (box) root.removeChild(box);
		box = notice && create(root, 'fast-message fast-notice');
		if (!notice) return;
		box.setAttribute('data-notice', '');
		setText(create(box, '', 'span'), noticeText(state));
		createCap(box, 'RED');
		setText(create(box, '', 'span'), 'Now');
	};
};

const doneOf = ({start, end}, now) => `${Math.max(2, Math.min(100, (now - start) / (end - start) * 100))}%`;

const tileStamp = ({big, late, back, event}) => [big, late, back, event.title, event.channel.Id, event.sport].join('|');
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
	const done = running && doneOf(event, now);
	if (done && parts.done !== done) bar.firstChild.style.width = parts.done = done;
};

// ---- over the player ----

const OVER = {x: 86, w: 684, top: 8, big: 234, small: 108, late: 100, gap: 10, view: 806, near: 12};
const CHANNEL = {row: 98, focus: 168, top: 44, view: 796};

// The rows of the Now list with their headings between them, from top to bottom.
const nowEntries = (rows, now) => {
	const entries = [];
	let y = OVER.top;
	rows.forEach(({id, event, back, heading}, i) => {
		if (heading !== rows[i - 1]?.heading) {
			entries.push({id: heading, heading, row: i, y: y + (i ? 6 : 0)});
			y += i ? 48 : 44;
		}
		const late = Boolean(i) && event.start > now;
		const h = i ? OVER[late ? 'late' : 'small'] : OVER.big;
		entries.push({id, event, back, big: !i, late, row: i, x: OVER.x, y, w: OVER.w, h});
		y += h + OVER.gap;
	});
	return {entries, height: y};
};
const buildNowEntry = (entry) => {
	if (entry.heading) {
		const el = create(null, 'fast-label');
		setText(el, entry.heading);
		el.style.top = `${entry.y}px`;
		return {el};
	}
	const parts = buildTile(entry);
	parts.el.setAttribute('data-over-item', entry.id);
	setFlag(parts.el, 'data-go-back', entry.back);
	return parts;
};
const buildChannelRow = ({id, channel, program}) => {
	const el = create(null, program ? 'fast-over-channel' : 'fast-over-channel fast-off');
	el.setAttribute('data-over-item', id);
	appendPicture(create(el, 'fast-over-logo'), channelLogo(channel), channel.Name);
	const text = create(el, 'fast-over-names');
	(program ? namesOf(program) : [channel.Name]).forEach((name) => setText(create(text, 'fast-team', 'span'), name));
	setText(create(text, '', 'small'), program ? `${channel.Name}, until ${clock(program.end)}` : 'No programme now');
	const bar = program && create(el, 'fast-bar', 'span');
	return {el, done: bar && create(bar, '', 'i')};
};

// The bar at the foot of the player: what plays, or what starts.
const createBar = () => {
	const bar = create(null, 'fast-over-bar');
	const logo = create(bar, 'fast-over-logo');
	const name = create(bar, 'fast-over-title');
	const line = create(bar, 'fast-over-line');
	const times = create(bar, 'fast-over-times');
	const from = create(times, '', 'span');
	const done = create(create(times, 'fast-bar', 'span'), '', 'i');
	const until = create(times, '', 'span');
	const barHint = create(bar, 'fast-hint');
	let logoOf = null;

	const drawTimes = ({seconds, length}) => {
		setText(from, timeOf(seconds));
		setText(until, timeOf(length));
		const width = `${length ? Math.min(100, seconds / length * 100).toFixed(2) : 0}%`;
		if (done.style.width !== width) done.style.width = width;
	};
	const draw = ({channel, program, film, loading}, {over, now}) => {
		setFlag(bar, 'data-live-bar', !film);
		setFlag(bar, 'data-film-bar', film && !loading);
		// A film that starts keeps the empty space, so its title stays where it is.
		setShown(logo, !film || loading);
		if (!film && logoOf !== channel.Id) {
			logoOf = channel.Id;
			logo.textContent = '';
			appendPicture(logo, channelLogo(channel), channel.Name);
		}
		if (film) setText(name, filmTitle(film));
		else setText(name, program ? program.title : channel.Name);
		if (loading && !film) bar.setAttribute('data-loading', 'live');
		else bar.removeAttribute('data-loading');
		bar.style.background = loading && !film ? SCRIMS.plain((COLORS[program?.sport] || NEUTRAL)[0]) : '';
		setClass(done.parentNode, loading ? 'fast-bar fast-moving' : 'fast-bar');
		setShown(times, Boolean(film || loading || program));
		if (loading) {
			setText(line, joined(['Loading', ...(film ? [filmLine(film)] : [program?.info, program && `until ${clock(program.end)}`])]));
			setText(from, '');
			setText(until, '');
			done.style.width = '';
			drawHint(barHint, [!film && [CHANNEL_KEYS, 'Channel'], ['RETURN', 'Leave']]);
		} else if (film) {
			setText(line, filmLine(film));
			drawTimes(over);
			drawHint(barHint, [
				['OK', over.paused ? 'Play' : 'Pause'], ['◀ ▶', `Skip ${over.seekStep} s`],
				['▼', over.isEpisode ? 'Episodes, subtitles' : 'Subtitles, audio'], ['RED', 'Now'], ['RETURN', 'Leave']
			]);
		} else {
			setText(line, program ? joined([leagueOf(program), program.info, channel.Name]) : 'No programme now');
			if (program) {
				setText(from, clock(program.start));
				setText(until, clock(program.end));
				done.style.width = doneOf(program, now);
			}
			drawHint(barHint, [
				['OK', over.paused ? 'Play' : 'Pause'], [CHANNEL_KEYS, 'Channel'], ['◀', 'Channel list'], ['▼', 'Subtitles, audio'],
				['RED', 'Now'], ['RETURN', 'Leave']
			]);
		}
	};
	return {el: bar, draw, drawTimes};
};

// The same picture as on the title page, so it comes from the cache.
const startPicture = (item) => (item.BackdropImageTags?.length
	? backdropUrl({id: item.Id, raw: item})
	: backdropUrl({id: item.ParentBackdropItemId, raw: {BackdropImageTags: item.ParentBackdropImageTags || []}}));

// What shows from the key that starts a channel or a film until its player is there.
export const createStartScreen = (parent, {channel, item}, state) => {
	const screen = create(parent, 'fast-load fast-load-screen fast-start');
	const bar = createBar();
	if (channel) bar.draw({channel, program: programAt(state.programs, channel, state.now), loading: true}, state);
	else {
		screen.setAttribute('data-loading', 'title');
		const url = startPicture(item);
		if (url) {
			const img = create(screen, '', 'img');
			const shade = create(screen, 'fast-load-shade');
			img.alt = '';
			img.onerror = () => {
				screen.removeChild(img);
				screen.removeChild(shade);
			};
			img.src = url;
		}
		bar.draw({film: item, loading: true}, state);
	}
	screen.appendChild(bar.el);
	return screen;
};

// The lists, the bar and the messages over the player. The video lies behind the page, so what is not shown is not in it.
export const createOver = () => {
	const layer = create(document.body, 'fast-root fast-over');
	const attach = (el, shown) => {
		if (shown === Boolean(el.parentNode)) return;
		if (shown) layer.insertBefore(el, layer.firstChild);
		else layer.removeChild(el);
	};
	const setFocus = createFocus();

	const panel = create(null, 'fast-panel');
	const title = create(panel, 'fast-panel-title');
	const box = create(panel, 'fast-over-list');
	const list = create(box);
	const keep = createKeeper(list);
	const empty = create(panel, 'fast-label fast-over-empty');
	const choices = create(panel, 'fast-choices');
	const drawChoices = createLines(choices, CHOICE_VIEW);
	const hint = create(panel, 'fast-hint');
	let shade = null;

	const bar = createBar();

	const pause = create(null, 'fast-over-pause');
	setCount(pause, 2, (parent) => create(parent, '', 'i'));
	const number = create(null, 'fast-message');
	number.setAttribute('data-number', '');
	const message = createMessage(layer);
	const drawNotice = createNotice(layer);

	const drawNow = (state, rows, at) => {
		const {entries, height} = nowEntries(rows, state.now);
		const near = entries.filter(({row}) => Math.abs(row - at) < OVER.near);
		const drawn = keep(near, (entry) => (entry.heading ? `${entry.heading}|${entry.y}` : tileStamp(entry)), buildNowEntry);
		near.forEach((entry) => entry.event && updateTile(drawn[entry.id], entry, state.now));
		const focus = entries.find((entry) => entry.event && entry.row === at);
		setShift(list, 0, focus ? -Math.max(0, Math.min(focus.y + focus.h - 600, height - (OVER.view - 20))) : 0);
		setText(empty, rows.length ? '' : 'Nothing else you follow is on now');
		const event = focus?.event;
		const [color, ink] = COLORS[event?.sport] || NEUTRAL;
		setFocus(focus ? drawn[focus.id].el : null, focus?.late ? ink : '');
		drawHint(hint, [event && ['OK', event.start <= state.now ? 'Watch' : 'Show in the guide'], ['RETURN', 'Close']]);
		return color;
	};
	const drawChannels = (state, rows, at) => {
		const near = rows.map((row, i) => ({...row, i})).filter(({i}) => Math.abs(i - at) < OVER.near);
		const drawn = keep(near, ({channel, program}) => `${channel.Name}|${program?.id}|${program?.end}`, buildChannelRow);
		const topOf = (i) => CHANNEL.top + i * CHANNEL.row + (i > at ? CHANNEL.focus - CHANNEL.row : 0);
		near.forEach(({id, program, i}) => {
			setShift(drawn[id].el, 0, topOf(i));
			const width = program && doneOf(program, state.now);
			if (width && drawn[id].done.style.width !== width) drawn[id].done.style.width = width;
		});
		const wanted = Math.max(0, topOf(at) - (CHANNEL.view - CHANNEL.focus) * 0.42);
		setShift(list, 0, -Math.round(Math.min(wanted, Math.max(0, topOf(rows.length) - CHANNEL.view + 110))));
		setText(empty, '');
		const [color, ink] = COLORS[rows[at]?.program?.sport] || NEUTRAL;
		setFocus(rows[at] ? drawn[rows[at].id].el : null, ink);
		drawHint(hint, [['OK', 'Watch'], [CHANNEL_KEYS, 'Bouquet'], ['RETURN', 'Close']]);
		return color;
	};
	const drawMenu = (state, rows, at) => {
		const {list: open, episodes, episodesFailed} = state.over;
		let missing = '';
		if (open === 'episodes' && !rows.length) {
			if (episodesFailed) missing = 'The episodes did not load';
			else missing = episodes ? 'No episodes' : 'Loading';
		}
		setText(empty, missing);
		const [color, ink] = NEUTRAL;
		setFocus(drawChoices(rows, at) || null, ink);
		drawHint(hint, open === 'panel' ? [['OK', 'Choose'], ['RETURN', 'Close']] : [['OK', 'Play'], ['RETURN', 'Back']]);
		return color;
	};
	return {
		draw: (state) => {
			const {over} = state;
			attach(panel, Boolean(over.list));
			if (over.list) {
				panel.setAttribute('data-over', over.list);
				const menu = over.list === 'panel' || over.list === 'episodes';
				setText(title, menu ? '' : over.list === 'now' ? 'Now' : bouquetOf(state).name);
				setShown(box, !menu);
				setShown(choices, menu);
				if (!menu) drawChoices([], 0);
				const rows = overRows(state);
				const drawList = menu ? drawMenu : over.list === 'now' ? drawNow : drawChannels;
				const color = drawList(state, rows, overFocus(state, rows));
				if (shade !== color) panel.style.background = `rgba(${shade = color},.96)`;
			}
			const shown = barOf(state);
			attach(bar.el, Boolean(shown));
			if (shown) bar.draw(shown, state);
			attach(pause, Boolean(over.paused && !over.list && !over.busy && !over.controls));
			attach(number, Boolean(over.typed));
			if (over.typed) setText(number, `Channel ${over.typed}`);
			drawNotice(state);
		},
		message,
		// Called twice a second, so it writes only the times of a film bar that is in the page.
		moved: (video) => {
			if (bar.el.parentNode && !video.live) bar.drawTimes(video);
		},
		destroy: () => {
			message('');
			document.body.removeChild(layer);
		}
	};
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
	const pageEntries = PAGES.map((name, i) => {
		const entry = create(pages);
		entry.setAttribute('data-page', name);
		const caps = create(entry, 'fast-keys', 'span');
		PAGE_CAPS[i].forEach((cap) => createCap(caps, cap));
		setText(create(entry, '', 'span'), name);
		return entry;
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

	const search = create(page);
	const typed = create(search, 'fast-title fast-typed');
	typed.setAttribute('data-typed', '');
	const digits = create(search, 'fast-digits');
	LETTERS.slice(1).forEach((letters, i) => {
		const digit = create(digits, '', 'span');
		digit.setAttribute('data-key', i + 1);
		setText(create(digit, '', 'b'), String(i + 1));
		setText(create(digit, '', 'span'), letters || 'Delete');
	});
	const note = create(search, 'fast-note');
	note.setAttribute('data-note', '');

	const board = create(page, 'fast-board');
	const boardMoved = create(board, 'fast-board-moved');
	const boardTitle = create(boardMoved, 'fast-label');
	const laterTitle = create(boardMoved, 'fast-label fast-label-later');
	setText(laterTitle, 'Later today');
	const tileList = create(boardMoved);
	const chooseTile = create(boardMoved, 'fast-tile fast-late fast-choose');
	setText(chooseTile, '＋  Choose your sports');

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

	const listBox = create(page, 'fast-choices fast-list');
	const drawLines = createLines(listBox, LIST_VIEW);

	const empty = create(page, 'fast-empty');
	empty.setAttribute('data-empty', '');

	const panel = create(page, 'fast-panel');
	const panelTitle = create(panel, 'fast-panel-title');
	const drawChoices = createLines(create(panel, 'fast-choices'), CHOICE_VIEW);

	const hint = create(page, 'fast-hint');
	hint.setAttribute('data-hint', '');
	const setFocus = createFocus();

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
		const section = SECTIONS[sectionOf(state)] || LIBRARIES[state.library].page;
		PAGES.forEach((name, i) => setFlag(pageEntries[i], 'data-active', name === section));
		const at = PAGES.indexOf('Anime');
		if (!hasAnime(state)) pageEntries[at].remove();
		else if (!pageEntries[at].parentNode) pages.insertBefore(pageEntries[at], pageEntries[at + 1]);
		const {label, names, index} = viewsOf(state);
		const first = Math.max(0, Math.min(index - 4, names.length - MAX_VIEWS));
		const shown = names.slice(first, first + MAX_VIEWS);
		setShown(views, names.length > 0);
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

	const keepTiles = createKeeper(tileList);

	const drawBoard = (state) => {
		const {tiles: all, title: heading, choose} = boardOf(state);
		const focus = all[eventFocus(state)] || choose;
		const event = focus === choose ? null : focus.event;
		const shift = Math.max(0, focus.y + focus.h - BOARD_BOTTOM);
		setShift(boardMoved, 0, -shift);
		setText(boardTitle, heading);
		setShown(laterTitle, all.some((tile) => tile.late));
		const near = all.filter((tile) => tile.y < shift + BOARD_HEIGHT + BOARD_MARGIN && tile.y + tile.h > shift - BOARD_MARGIN);
		const tiles = keepTiles(near, tileStamp, buildTile);
		near.forEach((tile) => updateTile(tiles[tile.id], tile, state.now));
		const place = `${choose.y}px`;
		if (chooseTile.style.top !== place) chooseTile.style.top = place;

		const [color, ink] = COLORS[event?.sport] || NEUTRAL;
		want({url: '', color, scrim: 'plain', hero: null, near: []});
		setFocus(event ? tiles[focus.id].el : chooseTile, focus.late ? ink : '');
		const sports = viewsOf(state).names.length > 1;
		return {
			blank: all.length ? '' : state.channels.length ? 'Nothing you follow is in the guide' : 'The server sent no channels. Trying again.',
			hints: [
				['OK', !event ? 'Open' : event.start <= state.now ? 'Watch' : 'Show in the guide'],
				sports && [CHANNEL_KEYS, 'Sport'],
				!all.length && ['RETURN', 'Close Moonfin']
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
		return {
			hints: [
				['OK', cell.start > state.now ? 'Watch this channel now' : 'Watch'],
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
		return {row: entry, el, line: create(el, 'fast-cards'), cards: {}};
	};
	const buildCard = (kind, item) => {
		const card = create(null, 'fast-card');
		card.setAttribute('data-card', item.id);
		CARDS[kind](card, item);
		return card;
	};
	// A season can be long, so only the episodes around the focus are in the page. They change a few at a time.
	const firstCard = ({kind, items}, column) => (kind === 'episode'
		? Math.max(0, Math.min(items.length - EPISODES_DRAWN, Math.floor((column - KEEP.episode) / EPISODES_TURNED) * EPISODES_TURNED))
		: 0);
	const fillCards = (drawn, first) => {
		if (drawn.first === first) return;
		drawn.first = first;
		const {row: {kind, items}, line, cards} = drawn;
		const end = kind === 'episode' ? Math.min(items.length, first + EPISODES_DRAWN) : items.length;
		drawn.cards = {};
		for (let i = first; i < end; i++) {
			drawn.cards[i] = cards[i] || buildCard(kind, items[i]);
			delete cards[i];
		}
		Object.keys(cards).forEach((i) => line.removeChild(cards[i]));
		for (let i = first; i < end; i++) {
			const next = line.children[i - first];
			if (next !== drawn.cards[i]) line.insertBefore(drawn.cards[i], next || null);
		}
	};

	// Draws the rows near the focus and gives the focused card its frame.
	const drawRows = (state, className, height) => {
		const current = top(state);
		const rows = rowsOf(state);
		const focus = focusOf(state);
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
		const reach = {genres: 3, search: 4}[current.type] || 2;
		const near = (i) => Math.abs(i - focus.row) <= reach && i < rows.length;
		Object.keys(shelfRows).forEach((i) => {
			if (near(Number(i))) return;
			rowList.removeChild(shelfRows[i].el);
			delete shelfRows[i];
		});
		for (let i = Math.max(0, focus.row - reach); near(i); i++) {
			const {kind, items} = rows[i];
			// The number keys of the search have their fixed place above the rows.
			if (kind === 'key') continue;
			let drawn = shelfRows[i];
			if (drawn?.row !== rows[i]) {
				const next = buildRow(rows[i]);
				if (drawn) rowList.replaceChild(next.el, drawn.el);
				else rowList.appendChild(next.el);
				drawn = shelfRows[i] = next;
			}
			const place = `${tops[i]}px`;
			if (drawn.el.style.top !== place) drawn.el.style.top = place;
			const column = columnOf(state, i);
			fillCards(drawn, firstCard(rows[i], column));
			// A line of a grid fits on the screen and stays where it is.
			if (STEP[kind] && (kind !== 'poster' || items.length > PER_LINE)) {
				setShift(drawn.line, (drawn.first - Math.max(0, column - KEEP[kind])) * STEP[kind], 0);
			}
			if (kind === 'season') items.forEach(({season}, at) => setFlag(drawn.cards[at], 'data-current', season === openSeason(state, current)));
		}
		// The focused row goes to the top, at a row boundary and no further than the end of the list.
		const last = y - height;
		const limit = last > 0 ? [...tops, y].find((at) => at >= last) : 0;
		const onFirstLine = current.type === 'all' && focus.row < 2;
		setShift(rowList, 0, onFirstLine ? 0 : -Math.min(tops[focus.row] || 0, limit));
		setClass(shelf, className);

		const row = rows[focus.row];
		if (!row) setFocus(empty);
		else setFocus(row.kind === 'key' ? digits.children[focus.column] : shelfRows[focus.row].cards[focus.column]);
		return {rows, focus, row};
	};

	const drawFacts = (state, hero, row, item) => {
		const current = top(state);
		setText(pageTitle, current.title || '');
		setText(title, hero ? hero.title : current.title || LIBRARIES[state.library].page);
		let label = '';
		let known = [];
		if (row?.kind === 'episode') {
			label = placeOf(item);
			known = [item.title, item.min && duration(item.min)];
		} else if (hero?.box) known = boxFacts(hero, state);
		else if (hero) {
			label = stateOf(hero);
			known = movieFacts(hero, current.type === 'title' && seasonCount(state.details[hero.id]));
		}
		setText(status, label);
		setText(details, (label && DOT) + joined(known));
		setText(overview, (row?.kind === 'episode' && item.overview) || (hero?.box ? hero.raw?.Overview : hero?.overview) || '');
		showLogo(hero);
	};

	const missingText = (state, list) => {
		const {word} = LIBRARIES[state.library];
		return state.failed[list] ? `The ${word} did not load. Trying again.` : `The ${word} are not loaded yet`;
	};

	const okHint = (state, row, {column, item}) => {
		const {type} = top(state);
		if (row.kind === 'programme') return item.start <= state.now ? 'Watch' : 'Show in the guide';
		if (row.kind === 'follow') return 'Follow';
		if (row.kind === 'filter') return 'Change';
		if (row.kind === 'episode' && type === 'title') return 'Play';
		if (row.kind === 'action') return column ? 'Select' : 'Play';
		return 'Open';
	};

	const drawShelf = (state) => {
		const current = top(state);
		const grid = GRIDS.includes(current.type);
		const {rows, focus, row} = drawRows(state, grid ? 'fast-shelf fast-grid' : 'fast-shelf', grid ? GRID_VIEW : SHELF_VIEW);
		const hero = heroOf(state, current, row, focus.column);
		const {genre, sort} = filterOf(state);
		if (grid) {
			const all = `${genre === 'All' ? 'All' : genre} ${LIBRARIES[state.library].word}`;
			setText(libraryName, current.type === 'all' ? all : current.type === 'genres' ? 'Genres' : 'Collections');
			setText(libraryCount, current.type === 'all' ? String(current.count) : '');
		} else drawFacts(state, hero, row, focus.item);
		want({
			url: hero ? backdropUrl(hero) : '', color: hero?.tint || NEUTRAL[0], scrim: grid ? 'guide' : 'shelf', hero: grid ? null : hero,
			near: !grid && titleAt(row, focus.column)
				? [titleAt(row, focus.column + 1), titleAt(row, focus.column - 1), ...[1, -1].map((step) => {
					const next = rows[focus.row + step];
					return next && titleAt(next, columnOf(state, focus.row + step));
				})].filter(Boolean)
				: []
		});

		const list = state.library === 'movies' ? 'movies' : 'shows';
		const sorted = current.type === 'all';
		const below = state.stack.length > 1;
		let blank = '';
		if (!below && !state[list]) blank = missingText(state, list);
		else if (sorted && rows.length === 1 && titlesOf(state).length) blank = 'Nothing matches these filters';
		else if (current.type === 'person' && !state.people[current.id]) blank = 'The titles are not loaded yet';
		else if (rows.length === (sorted ? 1 : 0)) blank = 'Nothing here yet';
		return {
			blank,
			hints: [
				row && ['OK', okHint(state, row, focus)],
				sorted && focus.row === 1 && ['▲', 'Filter'],
				sorted && ['1', `Sort: ${sort}`],
				sorted && ['2–9', 'Letter'],
				sectionOf(state) !== 'search' && [CHANNEL_KEYS, 'View'],
				sorted && genre !== 'All' && ['RETURN', 'All genres'],
				below && ['RETURN', 'Back']
			]
		};
	};

	// ---- search ----

	let drawnText = null;

	const drawSearch = (state) => {
		const {text} = top(state);
		const {rows, focus, row} = drawRows(state, 'fast-shelf fast-found', SEARCH_VIEW);
		if (drawnText !== text) {
			drawnText = text;
			typed.textContent = text ? '' : 'Search';
			text.split('').forEach((digit) => {
				const el = create(typed, '', 'span');
				setText(el, digit);
				setText(create(el, '', 'small'), LETTERS[digit]);
			});
		}
		want({url: '', color: NEUTRAL[0], scrim: 'plain', hero: null, near: []});

		const found = rows.length > 1;
		const missing = ['movies', 'shows', 'actors'].filter((list) => !state[list]);
		const failed = missing.some((list) => state.failed[list]) && 'Jellyfin did not answer. Trying again.';
		let blank = '';
		if (!text) blank = 'Press each number once. For “Brave”, press 2 7 2 8 3.\nYou find movies, shows, anime, people, teams and TV programmes.';
		else if (!found) {
			blank = missing.length ? failed || 'Searching. Not everything is loaded yet.' : 'Nothing found. Press 1 to delete the last letter.';
		}
		setText(note, found && missing.length ? failed || 'Not everything is loaded yet' : '');
		const typing = ['2–9', 'Type'];
		const deleting = ['1', 'Delete'];
		return {
			blank,
			hints: row.kind === 'key' ? [typing, deleting, found && ['▼', 'Results']] : [['OK', okHint(state, row, focus)], deleting, typing]
		};
	};

	// ---- settings ----

	const drawList = (state) => {
		const current = top(state);
		const rows = rowsOf(state);
		const {row, item} = focusOf(state);
		const sport = item?.sport || current.sport;
		const [color, ink] = COLORS[sport] || NEUTRAL;
		setText(title, current.title);
		want({url: PICTURES[sport] || '', color, scrim: 'list', hero: null, near: []});
		setFocus(drawLines(rows, row) || empty, ink);
		return {
			blank: rows.length ? '' : 'Nothing in the guide yet',
			hints: [
				item && ['OK', 'Select'],
				sectionOf(state) === 'settings' && [CHANNEL_KEYS, 'View'],
				!['settings', 'sports'].includes(current.type) && ['RETURN', 'Back']
			]
		};
	};

	// ---- filter panel ----

	let drawnChoice = null;
	let choiceRows = [];

	const drawChoice = (state, color) => {
		const {choice} = state;
		setShown(panel, Boolean(choice));
		if (drawnChoice !== choice) {
			drawnChoice = choice;
			choiceRows = (choice?.options || []).map(({value, count}) => ({title: '', items: [{
				name: value, value: count === undefined ? '' : String(count), checked: value === filterOf(state)[choice.key], hook: 'choice', key: value
			}]}));
			if (!choice) drawChoices([], 0);
		}
		if (!choice) return null;
		panel.style.background = `rgba(${color},.97)`;
		setText(panelTitle, choice.key.charAt(0).toUpperCase() + choice.key.slice(1));
		setFocus(drawChoices(choiceRows, choice.index), MOVIE_INK);
		return [['OK', 'Select'], ['RETURN', 'Close']];
	};

	const message = createMessage(root);
	const drawNotice = createNotice(root);

	return {
		draw: (state) => {
			const isLive = state.page === 'live';
			const isNow = state.page === 'now';
			const isSearch = state.page === 'search';
			const isGrid = GRIDS.includes(state.page);
			const isList = Boolean(LINE_PAGES[state.page]);
			if (page.getAttribute('data-fast-page') !== state.page) {
				page.setAttribute('data-fast-page', state.page);
				setShown(live, isLive);
				setShown(board, isNow);
				setShown(shelf, !isLive && !isNow && !isList);
				setShown(listBox, isList);
				setShown(head, !isNow && !isGrid && !isSearch);
				setShown(search, isSearch);
				setShown(libraryTitle, isGrid);
				setShown(pageTitle, !isLive && !isList);
				setShown(facts, !isList);
				setClass(facts, isLive ? 'fast-facts fast-facts-live' : 'fast-facts');
				if (isLive || isList) showLogo(null);
			}
			setText(time, clock(state.now));
			const drawPage = {now: drawBoard, live: drawLive, search: drawSearch}[state.page] || (isList ? drawList : drawShelf);
			const {blank, hints} = drawPage(state);
			drawSide(state);
			setText(empty, blank || '');
			setShown(empty, Boolean(blank));
			const choosing = drawChoice(state, isGrid ? wanted.color : NEUTRAL[0]);
			setClass(hint, choosing ? 'fast-hint fast-hint-panel' : 'fast-hint');
			drawHint(hint, choosing || hints);
			drawNotice(state);
		},
		message,
		destroy: () => {
			clearTimeout(restTimer);
			message('');
			root.textContent = '';
			root.removeAttribute('data-fast');
			root.className = '';
		}
	};
};

import {parseYouTubeLink} from './youtubeLink';

const ID = 'dQw4w9WgXcQ';

test.each([
	`https://www.youtube.com/watch?v=${ID}`,
	`https://m.youtube.com/watch?app=desktop&v=${ID}`,
	`https://youtu.be/${ID}?si=abc`,
	`https://youtube.com/shorts/${ID}?si=abc`,
	`https://www.youtube.com/live/${ID}`,
	`Look at this: https://youtu.be/${ID}. So good`
])('finds the video in %s', (text) => {
	expect(parseYouTubeLink(text)).toEqual({videoId: ID, startSeconds: 0});
});

test.each(['\u201d', '\u2026', '*', '!).'])('finds a link followed by %s', (after) => {
	expect(parseYouTubeLink(`https://youtu.be/${ID}${after}`)).toEqual({videoId: ID, startSeconds: 0});
	expect(parseYouTubeLink(`https://youtu.be/${ID}?t=90${after}`)).toEqual({videoId: ID, startSeconds: 90});
});

test('a long run of punctuation does not stall the parser', () => {
	const started = Date.now();
	expect(parseYouTubeLink('https://x/' + '!'.repeat(100000) + 'x')).toBeNull();
	expect(parseYouTubeLink(`https://youtu.be/${ID}?t=` + '1'.repeat(100000) + 'hh').startSeconds).toBe(0);
	expect(Date.now() - started).toBeLessThan(1000);
});

test.each([
	['?t=90', 90],
	['?t=90s', 90],
	['?si=x&t=1m30s', 90],
	['?t=1h2m3s', 3723],
	['?t=soon', 0]
])('starts where %s says', (query, seconds) => {
	expect(parseYouTubeLink(`https://youtu.be/${ID}${query}`).startSeconds).toBe(seconds);
});

test.each([
	null,
	'',
	'dinner is ready',
	`https://example.com/watch?v=${ID}`,
	`https://youtube.com.evil.example/watch?v=${ID}`,
	`https://example.com/?u=youtu.be/${ID}`,
	'https://www.youtube.com/@somechannel',
	'https://youtu.be/dQw4w9WgXc',
	'https://youtu.be/dQw4w9WgXcQQ'
])('ignores %s', (text) => {
	expect(parseYouTubeLink(text)).toBeNull();
});

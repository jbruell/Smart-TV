import {createPlexApi, setPlexClient, withEveryMethod} from './plexClient';

test('passes calls to the client that was set, and throws without one', () => {
	expect(() => createPlexApi({})).toThrow();
	expect(() => withEveryMethod({}, [])).toThrow();

	setPlexClient({
		createPlexApi: (options) => ({options}),
		withEveryMethod: (plexApi, methodNames) => ({plexApi, methodNames})
	});

	expect(createPlexApi('o')).toEqual({options: 'o'});
	expect(withEveryMethod('p', ['a'])).toEqual({plexApi: 'p', methodNames: ['a']});
});

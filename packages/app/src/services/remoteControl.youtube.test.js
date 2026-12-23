import * as remoteControl from './remoteControl';

const LINK = 'https://youtu.be/dQw4w9WgXcQ?t=5';

const display = (args) => remoteControl.handleMessage({
	MessageType: 'GeneralCommand',
	Data: {Name: 'DisplayMessage', Arguments: args}
});

const connect = (controls) => remoteControl.setAppControls({current: controls});

test('a YouTube link plays instead of showing as a message', async () => {
	const app = {playYouTube: jest.fn(() => true), showMessage: jest.fn()};
	connect(app);
	await display({Text: LINK, Header: 'Phone'});
	expect(app.playYouTube.mock.calls).toEqual([[{videoId: 'dQw4w9WgXcQ', startSeconds: 5}]]);
	expect(app.showMessage).not.toHaveBeenCalled();
});

test.each([
	['refuses', {playYouTube: () => false}],
	['cannot play YouTube', {}]
])('the link shows as a message when the app %s', async (name, controls) => {
	const app = {...controls, showMessage: jest.fn()};
	connect(app);
	await display({Text: `  ${LINK} `, Header: 'Phone'});
	expect(app.showMessage.mock.calls).toEqual([[LINK, 'Phone']]);
});

test('other messages show as before and blank ones are dropped', async () => {
	const app = {playYouTube: jest.fn(), showMessage: jest.fn()};
	connect(app);
	await display({Text: ' dinner '});
	await display({Text: '   '});
	expect(app.showMessage.mock.calls).toEqual([['dinner', null]]);
	expect(app.playYouTube).not.toHaveBeenCalled();
});

import {act, render} from '@testing-library/react';
import Player from './Player';

jest.mock('react/jsx-dev-runtime', () => {
	const React = require('react');
	return {jsxDEV: (type, props, key, staticChildren) => {
		const config = key === undefined ? props : {...props, key};
		return staticChildren && Array.isArray(props.children)
			? React.createElement(type, config, ...props.children)
			: React.createElement(type, config);
	}};
});
const mockTizen = {on: true};
const mockGate = {answer: new Promise(() => {})};
jest.mock('../../platform', () => ({isTizen: () => mockTizen.on, getPlatform: () => 'tizen'}));
jest.mock('@enact/i18n/$L', () => ({__esModule: true, default: (text) => text}));
jest.mock('../../services/blockedContentGate', () => ({isBlockedNow: () => false, isBlocked: () => mockGate.answer}));
jest.mock('../../components/LoadingAnimation', () => ({label}) => <div>{label}</div>);
jest.mock('../../services/jellyfinApi', () => ({getServerUrl: () => 'http://server'}));
jest.mock('./TizenPlayer', () => () => null);

test('the wait for the item is the loading page on Tizen and the old layer elsewhere', () => {
	const {unmount, container} = render(<Player item={{Id: 'm'}} />);
	expect(document.querySelector('[data-loading="page"]')).not.toBeNull();
	expect(container.textContent).not.toContain('Loading Stream');
	unmount();
	mockTizen.on = false;
	const view = render(<Player item={{Id: 'm'}} />);
	expect(document.querySelector('[data-loading]')).toBeNull();
	expect(view.container.textContent).toContain('Loading Stream...');
});

test('the start screen of a launch stands in while the item is checked', () => {
	mockTizen.on = true;
	const screen = document.createElement('div');
	render(<Player item={{Id: 'm'}} launch={{screen}} />);
	expect(screen.isConnected).toBe(true);
	expect(document.querySelector('[data-loading]')).toBeNull();
});

test('a player that opens without the fast page ends the start screen', async () => {
	mockTizen.on = true;
	mockGate.answer = Promise.resolve(false);
	const screen = document.body.appendChild(document.createElement('div'));
	const launch = {screen};
	render(<Player item={{Id: 'm'}} launch={launch} overPlayer={null} />);
	await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
	expect(launch.screen).toBeNull();
	expect(screen.isConnected).toBe(false);
});

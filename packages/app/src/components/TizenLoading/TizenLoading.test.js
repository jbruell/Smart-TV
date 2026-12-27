import {fireEvent, render} from '@testing-library/react';

import LoadingSpinner from '../LoadingSpinner';
import {LoadingLine, LoadingPage, LoadingPlate, LoadingScreen} from '.';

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
jest.mock('../../platform', () => ({isTizen: () => mockTizen.on}));
jest.mock('../../services/jellyfinApi', () => ({getServerUrl: () => 'http://server'}));
jest.mock('@enact/sandstone/Spinner', () => ({size}) => <div data-spinner={size} />);

const loader = () => document.querySelector('[data-loading]');
const text = () => loader().textContent.replace(/\s+/g, ' ');

beforeEach(() => {
	mockTizen.on = true;
});

test('a film screen shows its backdrop, year and length, and drops a picture that fails', () => {
	render(<LoadingScreen item={{Id: 'm1', Name: 'Heat', ProductionYear: 1995, RunTimeTicks: 96 * 600000000, BackdropImageTags: ['t']}} />);
	expect(loader().dataset.loading).toBe('title');
	expect(text()).toContain('HeatLoading · 1995 · 1 h 36 min');
	const picture = document.querySelector('img');
	expect(picture.getAttribute('src')).toContain('/Items/m1/Images/Backdrop');
	fireEvent.error(picture);
	expect(document.querySelector('img')).toBeNull();
	expect(text()).toContain('Heat');
});

test('an episode shows the series, its place and the backdrop of the parent', () => {
	render(<LoadingScreen item={{Id: 'e', Type: 'Episode', Name: 'Pilot', SeriesName: 'Dark', ParentIndexNumber: 1, IndexNumber: 2, ParentBackdropItemId: 's', ParentBackdropImageTags: ['t']}} />);
	expect(text()).toContain('DarkLoading · Season 1, episode 2: Pilot');
	expect(document.querySelector('img').getAttribute('src')).toContain('/Items/s/Images/Backdrop');
});

test('a channel screen names the channel keys, and has no picture without a backdrop', () => {
	render(<LoadingScreen item={{Id: 'c', Type: 'TvChannel', Name: 'One'}} />);
	expect(text()).toContain('OneLoadingCH ▲▼ChannelRETURNLeave');
	expect(document.querySelector('img')).toBeNull();
});

test('page, plate and line each carry one marker', () => {
	[[<LoadingPage key="a" />, 'page'], [<LoadingPlate key="b" label="Loading" />, 'plate'], [<LoadingLine key="c" />, 'line']].forEach(([element, marker]) => {
		const {unmount} = render(element);
		expect(document.querySelectorAll('[data-loading]')).toHaveLength(1);
		expect(loader().dataset.loading).toBe(marker);
		unmount();
	});
});

test('the spinner is the line on Tizen and the sandstone one elsewhere', () => {
	const {unmount} = render(<LoadingSpinner message="Wait" />);
	expect(loader().dataset.loading).toBe('line');
	expect(text()).toBe('Wait');
	expect(document.querySelector('[data-spinner]')).toBeNull();
	unmount();
	mockTizen.on = false;
	render(<LoadingSpinner size="small" />);
	expect(loader()).toBeNull();
	expect(document.querySelector('[data-spinner]').dataset.spinner).toBe('small');
});

test('the page gives way to the start screen of the launch', () => {
	const screen = document.createElement('div');
	screen.setAttribute('data-loading', 'title');
	const {unmount} = render(<LoadingPage launch={{screen}} />);
	expect(document.querySelectorAll('[data-loading]')).toHaveLength(1);
	expect(loader()).toBe(screen);
	unmount();
	render(<LoadingPage launch={{screen: null}} />);
	expect(loader().dataset.loading).toBe('page');
});

import {render, screen} from '@testing-library/react';

import {KickoffNotice} from './index';

// The CLI ships a second copy of React, so the component's JSX goes through the copy under test.
jest.mock('react/jsx-dev-runtime', () => {
	const React = require('react');
	return {
		Fragment: React.Fragment,
		jsxDEV: (type, {children, ...props}, key, isStaticChildren) => {
			const config = key === undefined ? props : {...props, key};
			if (children === undefined) return React.createElement(type, config);
			return isStaticChildren ? React.createElement(type, config, ...children) : React.createElement(type, config, children);
		}
	};
});

test('renders nothing without a notice, and the switch hint only where the app allows OK', () => {
	const {container, rerender} = render(<KickoffNotice notice={null} />);
	expect(container.firstChild).toBeNull();
	const notice = {id: 'kickoff:1', title: 'Bayern – Dortmund', item: {Id: 'a'}, lineup: []};
	rerender(<KickoffNotice notice={notice} />);
	expect(screen.getByText('Bayern – Dortmund')).toBeTruthy();
	expect(screen.getByText('In Live TV')).toBeTruthy();
	rerender(<KickoffNotice notice={notice} canSwitch />);
	expect(screen.getByText('OK to switch')).toBeTruthy();
	expect(screen.getByRole('status').hasAttribute('tabindex')).toBe(false);
});

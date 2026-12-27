import {useEffect} from 'react';
import {createRoot} from 'react-dom/client';

import App, {localeStringsReady} from './App';
import {installRemoteHelpKeys} from './components/RemoteHelp/remoteHelpKeys';
import {createPlexApi, withEveryMethod} from './services/plexApi';
import {setPlexClient} from './services/plexClient';
import {createSiloApi, withEverySiloMethod} from './services/siloApi';
import {scrollAtPointerEdges} from './utils/pointerEdgeScroll';

setPlexClient({createPlexApi, withEveryMethod, createSiloApi, withEverySiloMethod});
installRemoteHelpKeys(window);
scrollAtPointerEdges();

const Shown = ({onShown, children}) => {
	useEffect(onShown, [onShown]);
	return children;
};

// Resolves once the app is on the page. The locale strings arrive in their own chunk, so the first render waits
// for them. Otherwise the app paints English and swaps a frame later.
export const mountCurrentApp = async ({launch, onExit, overPlayer} = {}) => {
	await localeStringsReady;
	const root = createRoot(document.getElementById('root'));
	let mounted = true;
	const unmount = () => {
		if (mounted) root.unmount();
		mounted = false;
	};
	// React can't unmount from inside one of its own effects, which is where onExit comes from.
	const leave = onExit && (() => setTimeout(() => {
		if (!mounted) return;
		unmount();
		onExit();
	}, 0));
	await new Promise((resolve) => {
		root.render(<Shown onShown={resolve}><App launch={launch} onExit={leave} overPlayer={overPlayer} /></Shown>);
	});
	return unmount;
};

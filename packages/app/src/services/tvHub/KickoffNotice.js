// Display-only kickoff card. It never takes focus or keys: the app decides where OK switches
// and says so through canSwitch, else the hint reads "In Live TV" (phase B 13.1).

import $L from '@enact/i18n/$L';

import css from './KickoffNotice.module.less';

export const KickoffNotice = ({notice, canSwitch = false}) => {
	if (!notice) return null;
	return (
		<div className={css.notice} role="status" aria-live="polite" data-kickoff-id={notice.id}>
			<span className={css.label}>{$L('Kickoff')}</span>
			<span className={css.title}>{notice.title}</span>
			<span className={css.hint}>{canSwitch ? $L('OK to switch') : $L('In Live TV')}</span>
		</div>
	);
};

export default KickoffNotice;

import Spinner from '@enact/sandstone/Spinner';
import {isTizen} from '../../platform';
import {LoadingLine} from '../TizenLoading';
import css from './LoadingSpinner.module.less';

const LoadingSpinner = ({message, size, className}) => (
	<div className={css.container}>
		{isTizen() ? <LoadingLine small={size === 'small'} message={message} /> : <Spinner size={size} className={className} />}
		{!isTizen() && message && <div className={css.message}>{message}</div>}
	</div>
);

export default LoadingSpinner;

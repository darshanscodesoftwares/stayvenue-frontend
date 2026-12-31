import toast from 'react-hot-toast';
import { translate } from '@/i18n/language';

/** Says how a save went. A clash says it with a popup of its own. */
export function savedToast(
  result: unknown,
  message: string,
  waiting = translate(
    'Saved on this device. It will sync when the server is reached.',
  ),
) {
  const { sync } = (result ?? {}) as { sync?: string };
  if (sync !== 'attention') toast.success(sync ? waiting : message);
}

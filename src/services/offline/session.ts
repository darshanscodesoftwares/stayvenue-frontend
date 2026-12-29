import type { Account } from '@/features/auth/session';
import { clearCache, deleteMeta, readMeta, writeMeta } from './db';

// How long a device may open the app without the server confirming the sign-in.
const offlineDays = 7;
const logoutFlag = 'src.logout-pending';

type Remembered = { account: Account; confirmedAt: number };

export async function rememberAccount(account: Account) {
  localStorage.removeItem(logoutFlag);
  const owner = await readMeta<string>('owner');
  if (owner && owner !== account.id) await clearCache();
  await writeMeta('owner', account.id);
  await writeMeta('account', {
    account,
    confirmedAt: Date.now(),
  } satisfies Remembered);
}

export async function rememberedAccount() {
  const saved = await readMeta<Remembered>('account');
  return saved && Date.now() - saved.confirmedAt < offlineDays * 86_400_000
    ? saved.account
    : undefined;
}

/** An expired session stops offline access. Saved records are kept. */
export const forgetAccount = () => deleteMeta('account');

/** Explicit sign-out removes customer data from this device. */
export async function clearLocalData() {
  await forgetAccount();
  await clearCache();
}

export const deferLogout = () => localStorage.setItem(logoutFlag, '1');
export const logoutPending = () => localStorage.getItem(logoutFlag) === '1';
export const logoutSent = () => localStorage.removeItem(logoutFlag);

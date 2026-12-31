import { createSlice } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';

export type Account = {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'staff';
  active: boolean;
  updated_at?: string;
  /** Set while this device still has changes to send. */
  sync?: 'pending' | 'attention';
};
type Session = { checked: boolean; account: Account | null; error: string };
const initialState: Session = { checked: false, account: null, error: '' };

const session = createSlice({
  name: 'session',
  initialState,
  reducers: {
    signedIn: (_state, action: PayloadAction<Account>) => ({
      checked: true,
      account: action.payload,
      error: '',
    }),
    signedOut: () => ({ checked: true, account: null, error: '' }),
    sessionError: (_state, action: PayloadAction<string>) => ({
      checked: true,
      account: null,
      error: action.payload,
    }),
  },
});
export const { signedIn, signedOut, sessionError } = session.actions;
export const sessionReducer = session.reducer;

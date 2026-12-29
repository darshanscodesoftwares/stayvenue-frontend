import { demoMode } from '@/services/demoMode';
import { LanguageSwitcher } from '@/i18n/LanguageSwitcher';
import { useTranslation } from '@/i18n/useLanguage';
import { ArrowRight, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useAppDispatch } from '@/hooks/store';
import { errorMessage, save } from '@/services/api';
import { rememberAccount } from '@/services/offline/session';
import { signedIn, type Account } from './session';

type Credentials = { email: string; password: string };
export function LoginPage({
  appName,
  sessionIssue,
}: {
  appName: string;
  sessionIssue: string;
}) {
  const t = useTranslation();
  const dispatch = useAppDispatch();
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<Credentials>({
    defaultValues: demoMode
      ? { email: 'owner@stayvenue.test', password: 'StayVenueDemo#6Q9x' }
      : { email: '', password: '' },
  });
  const login = handleSubmit(async (value) => {
    setError('');
    try {
      const account = await save<Account>('/auth/login', value);
      if (!demoMode) await rememberAccount(account);
      dispatch(signedIn(account));
    } catch (cause) {
      setError(errorMessage(cause));
    }
  });
  return (
    <main className="login-page">
      <section className="login-form-area">
        <div className="login-header">
          <div className="login-brand">
            <img className="brand-logo" src="/src-logo.png" alt="SRC" />
            <span>{appName}</span>
          </div>
          <LanguageSwitcher />
        </div>
        <div className="login-form-wrap">
          <h1>{t('Welcome back.')}</h1>
          <p>{t('Sign in to manage your stays, events, and billing.')}</p>
          <form onSubmit={login} className="login-form">
            <label className="field">
              <span>{t('Email address')}</span>
              <input
                {...register('email', { required: true })}
                required
                type="email"
                autoComplete="username"
                placeholder="you@example.com"
              />
            </label>
            <label className="field">
              <span>{t('Password')}</span>
              <span className="password-field">
                <input
                  {...register('password', { required: true })}
                  required
                  type={visible ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder={t('Enter your password')}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={visible ? t('Hide password') : t('Show password')}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </span>
            </label>
            {(error || sessionIssue) && (
              <p className="form-error" role="alert">
                {t(error || sessionIssue)}
              </p>
            )}
            <button
              className="button primary login-submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? t('Signing in…') : t('Sign in')}
              <ArrowRight size={18} />
            </button>
          </form>
        </div>
        <div className="login-footer">
          <LockKeyhole size={15} /> {t('Staff workspace')}
        </div>
      </section>
      <div className="login-visual" aria-hidden="true" />
    </main>
  );
}

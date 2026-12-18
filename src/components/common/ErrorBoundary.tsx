import { translate as t } from '@/i18n/language';
import { Component, type ErrorInfo, type ReactNode } from 'react';

export class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('StayVenue render failed', error, info.componentStack);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-4 px-6">
          <h1 className="text-2xl font-semibold">
            {t('We couldn’t load StayVenue')}
          </h1>
          <button
            className="justify-self-start underline"
            onClick={() => location.reload()}
          >
            {t('Reload the page')}
          </button>
        </main>
      );
    }

    return this.props.children;
  }
}

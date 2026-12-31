import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import App from '@/App';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { watchForUpdates } from '@/services/appUpdate';
import { store } from '@/store';
import '@/styles/global.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('Missing application root element');
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) watchForUpdates();

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <Provider store={store}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </Provider>
    </ErrorBoundary>
  </StrictMode>,
);

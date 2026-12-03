import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FirebaseProvider } from './lib/firebase.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  const win = window as unknown as { gm_authFailure?: () => void };
  win.gm_authFailure = () => {
    window.dispatchEvent(
      new CustomEvent('gmp-quota-exceeded', {
        detail: {
          message:
            'Google Maps authorization or quota verification failed. Please check billing/key status in your Google Cloud project.',
        },
      }),
    );
  };

  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    origConsoleError(...args);
    const text = args.map((a) => (typeof a === 'string' ? a : String(a))).join(' ');
    if (text.includes('OverQuotaMapError') || text.includes('QuotaExceededError')) {
      window.dispatchEvent(
        new CustomEvent('gmp-quota-exceeded', {
          detail: {
            message:
              'Google Maps quota has been exceeded for this session. Switch to a billed Cloud project or upgrade access to continue.',
          },
        }),
      );
    }
  };
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <FirebaseProvider>
      <App />
    </FirebaseProvider>
  </ErrorBoundary>,
);

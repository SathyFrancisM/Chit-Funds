import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { LanguageProvider } from './context/LanguageContext';
import { storageService } from './services/storage';

const root = createRoot(document.getElementById('root')!);

root.render(
  <main className="brand-splash min-h-screen flex flex-col items-center justify-center px-6 text-center text-white">
    <img
      src="/sri-karpagam-logo.png"
      alt="SRI KARPAGAM SMALL SAVINGS"
      className="h-20 w-20 rounded-full object-contain shadow-lg"
    />
    <h1 className="company-name mt-5 text-xl sm:text-2xl font-bold tracking-wide">
      SRI KARPAGAM SMALL SAVINGS
    </h1>
    <div className="mt-4 flex items-center gap-2.5 text-sm text-white/85">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
      <span>Loading your workspace…</span>
    </div>
  </main>
);

void storageService.initializeLocalDatabase().then(
  () => {
    root.render(
      <StrictMode>
        <LanguageProvider>
          <App />
        </LanguageProvider>
      </StrictMode>
    );
  },
  (error: unknown) => {
    if (import.meta.env.DEV) {
      console.error('Startup initialization failed:', error);
    }
    root.render(
      <main className="brand-splash min-h-screen flex items-center justify-center px-6">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center text-neutral-900 shadow-xl">
          <h1 className="text-lg font-bold">Unable to open your workspace</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Something went wrong while starting the application. Please refresh the page and try again.
          </p>
        </div>
      </main>
    );
  }
);

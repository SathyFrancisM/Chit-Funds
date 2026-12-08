import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { LanguageProvider } from './context/LanguageContext';
import { storageService } from './services/storage';

const root = createRoot(document.getElementById('root')!);

root.render(
  <main className="min-h-screen bg-neutral-50 p-8 text-sm text-neutral-700">
    Opening the private SRI KARPAGAM SMALL SAVINGS database…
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
    const message = error instanceof Error ? error.message : 'The local database could not be opened.';
    root.render(
      <main className="min-h-screen bg-neutral-50 p-8 text-sm text-rose-900">
        <h1 className="text-lg font-bold">SRI KARPAGAM SMALL SAVINGS could not open its local database</h1>
        <p className="mt-2">{message}</p>
        <p className="mt-2">Your existing records were not cleared. Restart the app after resolving this database error.</p>
      </main>
    );
  }
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { LanguageProvider } from './context/LanguageContext';
import { storageService } from './services/storage';

const root = createRoot(document.getElementById('root')!);
const MINIMUM_STARTUP_ANIMATION_MS = 2200;
const startupStartedAt = Date.now();

root.render(
  <main className="brand-splash brand-splash--intro relative min-h-screen flex flex-col items-center justify-center overflow-hidden px-6 text-center text-white">
    <div className="brand-splash-sparkles" aria-hidden="true">
      {['✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧'].map((symbol, index) => (
        <span key={index}>{symbol}</span>
      ))}
    </div>
    <div className="brand-splash-content flex flex-col items-center">
      <div className="brand-logo-sparkle">
        <img
          src="/sri-karpagam-logo.png"
          alt="SRI KARPAGAM SMALL SAVINGS"
          className="startup-app-logo h-28 w-28 rounded-full object-contain bg-white p-2 shadow-2xl sm:h-36 sm:w-36"
        />
        <div className="brand-logo-sparkles" aria-hidden="true">
          {['✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧'].map((symbol, index) => (
            <span key={index}>{symbol}</span>
          ))}
        </div>
      </div>
      <h1 className="company-name mt-6 text-2xl sm:text-4xl font-bold tracking-wide">
        SRI KARPAGAM SMALL SAVINGS
      </h1>
      <p className="mt-2 text-sm sm:text-base text-white/85">
        ஸ்ரீ கற்பகம் சிறுசேமிப்புத் திட்டம்
      </p>
    </div>
  </main>
);

void storageService.initializeLocalDatabase().then(
  async () => {
    const remainingDelay = Math.max(
      0,
      MINIMUM_STARTUP_ANIMATION_MS - (Date.now() - startupStartedAt)
    );
    if (remainingDelay > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, remainingDelay));
    }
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

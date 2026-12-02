import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Prevent third-party browser wallet extension scripts (inpage.js) from surfacing
// cross-origin iframe Location.origin SecurityErrors in embedded preview frames.
window.addEventListener(
  'error',
  (event) => {
    if (
      event.filename?.startsWith('chrome-extension://') &&
      event.error?.name === 'SecurityError'
    ) {
      event.preventDefault();
    }
  },
  true
);

createRoot(document.getElementById('root')!).render(<App />);

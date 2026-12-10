import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router';
import {App} from './App';
import {installClientLog} from './shared/lib/client-log';
import './shared/ui/loading-strip.css';

// Requests, errors and page changes of the browser go to apps/frontend/logs (through the backend).
installClientLog();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root was not found in index.html');
}

// React 19: client entry uses createRoot (never the legacy ReactDOM render API).
createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

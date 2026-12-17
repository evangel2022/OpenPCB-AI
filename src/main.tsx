// SPDX-License-Identifier: Apache-2.0
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/canvas.css';
import './styles/viewer3d.css';
import './styles/assistant.css';
import './styles/local-project.css';
import './styles/p1-workflow.css';
import './styles/responsive.css';
import { App } from './app/App';
import { useStore } from './core/state/store';

// Expose the demo store for the automated smoke/screenshot harness (diagnostics only).
declare global {
  interface Window {
    __openpcbStore?: typeof useStore;
  }
}
if (typeof window !== 'undefined') {
  window.__openpcbStore = useStore;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

/**
 * Browser entrypoint. It installs only the Host SDK/Renderer and talks to Demo Gateway over HTTP.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createHttpConversationGateway } from '@a2ui-mesh/react-host-sdk';

import { App } from './app/App.js';
import { DemoErrorBoundary } from './app/DemoErrorBoundary.js';
import './styles.css';

/**
 * The browser owns only the HTTP Host adapter. Demo orchestration and Business Ports run in the
 * two backend Demo processes; consuming projects provide equivalent project-owned deployments.
 */
const gateway = createHttpConversationGateway();
const gatewayUrl = `${window.location.origin}/api/demo-gateway`;

const rootElement = document.querySelector<HTMLElement>('#root');
if (rootElement === null) throw new Error('REACT_DEMO_ROOT_MISSING');

createRoot(rootElement).render(
  <StrictMode>
    <DemoErrorBoundary>
      <App gateway={gateway} gatewayUrl={gatewayUrl} />
    </DemoErrorBoundary>
  </StrictMode>,
);

/**
 * React composition for the single free conversational entrypoint.
 */
import { DemoShell } from '../components/DemoShell.js';
import { DynamicConversationSurface } from '../components/DynamicConversationSurface.js';
import type { HostConversationGatewayPort } from '@a2ui-mesh/contracts';

interface AppProps {
  readonly gateway: HostConversationGatewayPort;
  readonly gatewayUrl: string;
}

/** Keeps the product-neutral host shell separate from Gateway and business implementations. */
export function App({ gateway, gatewayUrl }: AppProps) {
  return (
    <DemoShell>
      <DynamicConversationSurface gateway={gateway} gatewayUrl={gatewayUrl} />
    </DemoShell>
  );
}

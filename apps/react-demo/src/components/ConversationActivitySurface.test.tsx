/**
 * Browser-level Trusted Host interaction proof for an inline A2UI Activity.
 *
 * The test sends a renderer Action through the same host-owned modal boundary as the Demo and
 * verifies that no payment Action reaches the Gateway until the user explicitly confirms it.
 */
// @vitest-environment jsdom

import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { digestCheckpointOperations, type WireCheckpoint } from '@a2ui-mesh/contracts';
import type { ReactConversationActivityTurn } from '@a2ui-mesh/react-host-sdk';
import { MESH_GENERATIVE_G3_CATALOG_ID } from '@a2ui-mesh/react-antd';

import { ConversationActivitySurface } from './ConversationActivitySurface.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

Object.defineProperty(globalThis, 'matchMedia', {
  configurable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    addEventListener: vi.fn(),
    matches: false,
    media: query,
    removeEventListener: vi.fn(),
  })),
});

afterEach(() => {
  document.body.replaceChildren();
});

async function paymentCheckpoint(): Promise<WireCheckpoint> {
  const surfaceId = 'surface-payment-host';
  const operations: WireCheckpoint['operations'] = [
    {
      version: 'v0.9',
      createSurface: { catalogId: MESH_GENERATIVE_G3_CATALOG_ID, sendDataModel: false, surfaceId },
    },
    {
      version: 'v0.9',
      updateComponents: {
        surfaceId,
        components: [
          { id: 'root', component: 'Column', children: ['payment-action'] },
          { id: 'payment-label', component: 'Text', text: '打开安全支付' },
          {
            id: 'payment-action',
            component: 'Button',
            action: { event: { context: {}, name: 'payment.open' } },
            child: 'payment-label',
            variant: 'primary',
          },
        ],
      },
    },
    { version: 'v0.9', updateDataModel: { path: '/', surfaceId, value: {} } },
  ];
  return {
    catalogId: MESH_GENERATIVE_G3_CATALOG_ID,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId,
    surfaceRevision: 1,
  };
}

describe('ConversationActivitySurface Trusted Host', () => {
  it('requires explicit host confirmation before dispatching payment.open', async () => {
    const container = document.createElement('main');
    document.body.append(container);
    const root = createRoot(container);
    const checkpoint = await paymentCheckpoint();
    const activity: ReactConversationActivityTurn = {
      checkpoint,
      kind: 'activity',
      messageId: 'activity-payment',
      role: 'assistant',
      status: 'committed',
    };
    const dispatchAction = vi.fn(() => Promise.resolve());

    act(() =>
      root.render(
        createElement(ConversationActivitySurface, {
          actionExecution: undefined,
          activity,
          dispatchAction,
        }),
      ),
    );
    await vi.waitFor(() => expect(container.textContent).toContain('打开安全支付'));
    const openButton = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('打开安全支付'),
    );
    if (openButton === undefined) throw new Error('payment action is missing');
    act(() => openButton.click());

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('已进入隔离的 Trusted Host'),
    );
    expect(dispatchAction).not.toHaveBeenCalled();
    const confirmButton = [...document.body.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('确认并继续支付'),
    );
    if (confirmButton === undefined) throw new Error('trusted confirmation is missing');
    await act(() => {
      confirmButton.click();
      return Promise.resolve();
    });
    await vi.waitFor(() => expect(dispatchAction).toHaveBeenCalledOnce());
    expect(dispatchAction.mock.calls[0]?.[0]).toMatchObject({ name: 'payment.open' });

    act(() => root.unmount());
  });

  it('projects recovered Host Action state into the surface and restores interaction after failure', async () => {
    const container = document.createElement('main');
    document.body.append(container);
    const root = createRoot(container);
    const checkpoint = await paymentCheckpoint();
    const activity: ReactConversationActivityTurn = {
      checkpoint,
      kind: 'activity',
      messageId: 'activity-action-feedback',
      role: 'assistant',
      status: 'committed',
    };
    const dispatchAction = vi.fn(() => Promise.resolve());

    act(() =>
      root.render(
        createElement(ConversationActivitySurface, {
          actionExecution: {
            actionName: 'payment.open',
            phase: 'submitting',
            sourceComponentId: 'payment-action',
            surfaceId: checkpoint.surfaceId,
            timestamp: '2026-08-17T08:00:00.000Z',
          },
          activity,
          dispatchAction,
        }),
      ),
    );

    await vi.waitFor(() => {
      const button = container.querySelector<HTMLButtonElement>(
        '[data-a2ui-component-id="payment-action"]',
      );
      // A recovered submitting snapshot did not originate from this remounted button. The Host
      // therefore disables it without falsely showing that this local button initiated the call.
      expect(button?.classList.contains('ant-btn-loading')).toBe(false);
      expect(button?.disabled).toBe(true);
      expect(container.textContent).toContain('正在提交操作');
    });

    act(() =>
      root.render(
        createElement(ConversationActivitySurface, {
          actionExecution: {
            actionName: 'payment.open',
            errorMessage: 'SAFE_ACTION_FAILURE',
            phase: 'failed',
            sourceComponentId: 'payment-action',
            surfaceId: checkpoint.surfaceId,
            timestamp: '2026-08-17T08:00:00.000Z',
          },
          activity,
          dispatchAction,
        }),
      ),
    );

    await vi.waitFor(() => {
      const button = container.querySelector<HTMLButtonElement>(
        '[data-a2ui-component-id="payment-action"]',
      );
      expect(button?.classList.contains('ant-btn-loading')).toBe(false);
      expect(button?.disabled).toBe(false);
      expect(container.textContent).toContain('操作失败，请重试');
      expect(container.textContent).toContain('SAFE_ACTION_FAILURE');
    });

    act(() => root.unmount());
  });
});

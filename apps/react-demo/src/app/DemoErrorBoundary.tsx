/**
 * Last-resort presentation boundary around the private React experience.
 *
 * Errors are reduced to stable public codes so an unexpected Renderer failure cannot leak mock
 * ViewData into screenshots or replace the host navigation shell.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface DemoErrorBoundaryProps {
  readonly children: ReactNode;
}

interface DemoErrorBoundaryState {
  readonly error?: Error;
}

/**
 * Prevents one demo scenario from blanking the complete host shell.
 *
 * The boundary intentionally exposes a stable error code instead of arbitrary exception details:
 * later mock Business Ports may contain realistic data, and errors must not become an accidental
 * data-exfiltration path in screenshots or browser-test artifacts.
 */
export class DemoErrorBoundary extends Component<DemoErrorBoundaryProps, DemoErrorBoundaryState> {
  override state: DemoErrorBoundaryState = {};

  static getDerivedStateFromError(error: unknown): DemoErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error('UNKNOWN_DEMO_ERROR') };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // The scaffold logs only the stable name/message and component stack. No scenario ViewData is
    // serialized here; future scenarios must keep the same redaction boundary.
    console.error('A2UI_MESH_DEMO_RENDER_FAILED', {
      componentStack: info.componentStack,
      errorName: error.name,
      message: error.message,
    });
  }

  override render(): ReactNode {
    if (this.state.error === undefined) return this.props.children;
    return (
      <main className="fatal-error" role="alert">
        <h1>Demo 无法继续渲染</h1>
        <p>错误已被隔离。请重置体验环境后重试。</p>
        <code>A2UI_MESH_DEMO_RENDER_FAILED</code>
      </main>
    );
  }
}

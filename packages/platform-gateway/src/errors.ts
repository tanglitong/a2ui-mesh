import type { ConversationRuntimeReasonCode } from '@a2ui-mesh/conversation-runtime';

export type PlatformGatewayErrorCode =
  | 'ACTION_AUTHORITY_INVALID'
  | 'ACTION_IN_PROGRESS'
  | 'AUTH_SCOPE_MISMATCH'
  | 'CONVERSATION_CLOSED'
  | 'CONVERSATION_CONFLICT'
  | 'CONVERSATION_NOT_FOUND'
  | 'CONVERSATION_MESSAGES_UNSUPPORTED'
  | 'ENDPOINT_RESPONSE_INVALID'
  | 'ENTRYPOINT_NOT_FOUND'
  | 'ENTRYPOINT_ORIGIN_DENIED'
  | 'GATEWAY_URL_MISMATCH'
  | 'INVALID_ROUTE'
  | 'PROJECT_SCOPE_MISMATCH'
  | 'SURFACE_CONFLICT'
  | 'SURFACE_NOT_CURRENT'
  | 'THREAD_REGISTRATION_CONFLICT'
  | ConversationRuntimeReasonCode;

export class PlatformGatewayError extends Error {
  readonly code: PlatformGatewayErrorCode;

  constructor(code: PlatformGatewayErrorCode, message: string = code, options?: ErrorOptions) {
    super(message, options);
    this.name = 'PlatformGatewayError';
    this.code = code;
  }
}

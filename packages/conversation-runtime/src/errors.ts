export type ConversationRuntimeReasonCode =
  | 'CANCEL_REQUEST_CONFLICT'
  | 'CONVERSATION_NOT_FOUND'
  | 'CONVERSATION_SCOPE_MISMATCH'
  | 'EVENT_AFTER_TERMINAL'
  | 'EVENT_SEQUENCE_INVALID'
  | 'HISTORY_CURSOR_STALE'
  | 'HISTORY_CURSOR_UNKNOWN'
  | 'MESSAGE_ID_DIGEST_CONFLICT'
  | 'RUN_ALREADY_STARTED'
  | 'RUN_ALREADY_TERMINAL'
  | 'RUN_ID_CONFLICT'
  | 'RUN_IN_PROGRESS'
  | 'RUN_NOT_FOUND'
  | 'RUN_START_REQUIRED'
  | 'SNAPSHOT_INVALID'
  | 'SURFACE_CONVERSATION_SCOPE_MISMATCH';

/** A stable, machine-readable failure raised only after unknown input has been validated. */
export class ConversationRuntimeError extends Error {
  readonly reasonCode: ConversationRuntimeReasonCode;

  constructor(
    reasonCode: ConversationRuntimeReasonCode,
    message: string = reasonCode,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ConversationRuntimeError';
    this.reasonCode = reasonCode;
  }
}

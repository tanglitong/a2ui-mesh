export type AgentRuntimeReasonCode =
  | 'ADAPTER_NOT_FOUND'
  | 'ADAPTER_PROTOCOL_INVALID'
  | 'ARTIFACT_INVALID'
  | 'CANDIDATE_SCHEMA_INVALID'
  | 'EXECUTION_CANCELLED'
  | 'MODEL_INPUT_INVALID'
  | 'READ_TOOL_LOOP_LIMIT_REACHED'
  | 'READ_TOOL_RESULT_INVALID'
  | 'OUTPUT_REJECTED'
  | 'POLICY_NOT_FOUND'
  | 'PROFILE_DENIED'
  | 'PROFILE_NOT_FOUND'
  | 'PROJECTION_TOO_LARGE'
  | 'PROMPT_DENIED'
  | 'PROMPT_NOT_FOUND'
  | 'PROVIDER_FAILED'
  | 'PROVIDER_TIMEOUT'
  | 'PURPOSE_DENIED'
  | 'RESTRICTED_DATA_DENIED'
  | 'SERVER_FIELD_FORGERY'
  | 'SOURCE_PATH_MISSING'
  | 'SUBJECT_AUTH_INVALID'
  | 'TOOL_AUTHORITY_STALE'
  | 'TOOL_INPUT_ADDITIONAL_PROPERTY'
  | 'TOOL_INPUT_RANGE_INVALID'
  | 'TOOL_INPUT_REQUIRED_FIELD_MISSING'
  | 'TOOL_EXECUTION_FAILED'
  | 'TOOL_INPUT_TYPE_INVALID'
  | 'TOOL_NOT_REGISTERED';

export class AgentRuntimeError extends Error {
  readonly reasonCode: AgentRuntimeReasonCode;

  constructor(
    reasonCode: AgentRuntimeReasonCode,
    message: string = reasonCode,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'AgentRuntimeError';
    this.reasonCode = reasonCode;
  }
}

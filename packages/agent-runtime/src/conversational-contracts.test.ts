import { describe, expect, it } from 'vitest';

import fixtures from '../../../docs/contracts/dynamic-v2/dynamic-v2-provider.fixtures.json' with { type: 'json' };

import {
  ConversationalContractError,
  parseActiveConversationTaskContext,
  parseAgentTurnDecisionCandidate,
} from './conversational-contracts.js';

describe('Dynamic V2 conversational provider contracts', () => {
  for (const testCase of fixtures.cases.filter(
    ({ definition }) => definition !== 'GenerativeUiPlanCandidate',
  )) {
    it(testCase.caseId, () => {
      const parse =
        testCase.definition === 'AgentTurnDecisionCandidate'
          ? parseAgentTurnDecisionCandidate
          : parseActiveConversationTaskContext;
      if (testCase.expectedValid) {
        expect(() => parse(testCase.value)).not.toThrow();
      } else {
        expect(() => parse(testCase.value)).toThrow(ConversationalContractError);
      }
    });
  }
});

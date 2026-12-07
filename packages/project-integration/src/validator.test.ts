import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { digestJson, parseJsonObject } from '@a2ui-mesh/contracts';
import { describe, expect, it } from 'vitest';

import {
  ProjectIntegrationValidationError,
  ProjectIntegrationValidator,
  type ProjectIntegrationSchemaTarget,
} from './index.js';

interface SuiteCase {
  readonly caseId: string;
  readonly fixtureFileSha256: string;
  readonly fixturePath: string;
  readonly reasonCode: string;
  readonly schemaExpectation: 'fail' | 'pass';
  readonly schemaTarget: ProjectIntegrationSchemaTarget;
  readonly semanticExpectation: 'fail' | 'not_run' | 'pass';
}

interface ValidationSuite {
  readonly payload: { readonly cases: readonly SuiteCase[] };
}

const repositoryRoot = path.resolve(import.meta.dirname, '../../..');

async function readJson(relativePath: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(repositoryRoot, relativePath), 'utf8')) as unknown;
}

async function createValidator(): Promise<ProjectIntegrationValidator> {
  return new ProjectIntegrationValidator(
    await readJson('docs/contracts/project-integration-v1.schema.json'),
  );
}

function clone<Value>(value: Value): Value {
  return structuredClone(value);
}

async function replaceFirstAssembly(
  bundle: Record<string, unknown>,
  mutate: (payload: Record<string, unknown>) => void,
): Promise<void> {
  const assemblies = bundle['viewDataAssemblies'] as Record<string, unknown>[];
  const assembly = assemblies[0];
  if (assembly === undefined) throw new Error('fixture is missing assembly');
  const payload = clone(assembly['payload']) as Record<string, unknown>;
  mutate(payload);
  assembly['payload'] = payload;
  assembly['payloadDigest'] = await digestJson(parseJsonObject(payload));
}

describe('ProjectIntegrationValidator', () => {
  it('executes the content-addressed 21-case validation suite with exact outcomes', async () => {
    const validator = await createValidator();
    const suite = (await readJson(
      'docs/contracts/project-integration-v1.fixture-set.json',
    )) as ValidationSuite;

    expect(suite.payload.cases).toHaveLength(21);
    for (const testCase of suite.payload.cases) {
      const relativePath = `docs/contracts/${testCase.fixturePath}`;
      const source = await readFile(path.join(repositoryRoot, relativePath));
      expect(createHash('sha256').update(source).digest('hex'), testCase.caseId).toBe(
        testCase.fixtureFileSha256,
      );
      const fixture = JSON.parse(source.toString('utf8')) as unknown;

      if (testCase.schemaExpectation === 'pass' && testCase.semanticExpectation === 'pass') {
        const result = await validator.validate(testCase.schemaTarget, fixture);
        expect(result.reasonCode, testCase.caseId).toBe(testCase.reasonCode);
        expect(result.digest).toMatch(/^[a-f0-9]{64}$/);
        expect(result.value).not.toBe(fixture);
        continue;
      }

      try {
        await validator.validate(testCase.schemaTarget, fixture);
        throw new Error(`${testCase.caseId} unexpectedly passed`);
      } catch (error) {
        expect(error, testCase.caseId).toBeInstanceOf(ProjectIntegrationValidationError);
        const validationError = error as ProjectIntegrationValidationError;
        expect(validationError.reasonCode, testCase.caseId).toBe(testCase.reasonCode);
        expect(validationError.target, testCase.caseId).toBe(testCase.schemaTarget);
        expect(validationError.phase, testCase.caseId).toBe(
          testCase.schemaExpectation === 'fail' ? 'schema' : 'semantic',
        );
        if (validationError.phase === 'schema')
          expect(validationError.details.length).toBeGreaterThan(0);
      }
    }
  });

  it('rejects non-JSON and non-object external inputs before schema evaluation', async () => {
    const validator = await createValidator();
    for (const value of [undefined, 1, 'bundle', { invalid: BigInt(1) }]) {
      await expect(validator.validate('project_bundle', value)).rejects.toMatchObject({
        phase: 'schema',
        reasonCode: 'project-integration-input-invalid',
        target: 'project_bundle',
      });
    }
  });

  it('validates source revision manifests as an independently addressable target', async () => {
    const validator = await createValidator();
    const fixture = (await readJson(
      'docs/contracts/fixtures/required-read-failure.valid.json',
    )) as { sourceRevisionSet: unknown };
    const result = await validator.validate('source_revision_set', fixture.sourceRevisionSet);
    expect(result.reasonCode).toBe('valid-source-revision-set');
  });

  it('accepts corrected standalone cross-artifact evidence', async () => {
    const validator = await createValidator();

    const binding = (await readJson(
      'docs/contracts/fixtures/binding-partition-mismatch.invalid.json',
    )) as Record<string, unknown>;
    (binding['binding'] as Record<string, unknown>)['partition'] = clone(
      binding['bundlePartition'],
    );
    await expect(validator.validate('binding_partition', binding)).resolves.toMatchObject({
      reasonCode: 'valid-business-binding-partition',
    });

    const action = (await readJson(
      'docs/contracts/fixtures/host-action-injection.invalid.json',
    )) as Record<string, Record<string, unknown>>;
    const templateActionInjection = action['templateActionInjection'];
    expect(templateActionInjection).toBeDefined();
    if (templateActionInjection === undefined) throw new Error('fixture is missing injection');
    templateActionInjection['actionId'] = 'order.details.open';
    await expect(validator.validate('host_action_injection', action)).resolves.toMatchObject({
      reasonCode: 'valid-host-action-injection',
    });

    const evidence = (await readJson(
      'docs/contracts/fixtures/host-evidence-membership.invalid.json',
    )) as Record<string, unknown>;
    evidence['selectedEvidence'] = clone(evidence['certifiedEvidence']);
    await expect(validator.validate('host_evidence_membership', evidence)).resolves.toMatchObject({
      reasonCode: 'valid-host-evidence-membership',
    });

    const outcomes = (await readJson('docs/contracts/fixtures/outcome-coverage.invalid.json')) as {
      nodeOutcomes: unknown[];
    };
    outcomes.nodeOutcomes = outcomes.nodeOutcomes.slice(0, 1);
    await expect(validator.validate('assembly_evidence', outcomes)).resolves.toMatchObject({
      reasonCode: 'valid-assembly-evidence',
    });

    const receipt = (await readJson(
      'docs/contracts/fixtures/read-receipt-origin.invalid.json',
    )) as { businessPortBinding: { ref: string } };
    receipt.businessPortBinding.ref = 'urn:a2ui:business-binding:customer.get:project-a:test:1';
    await expect(validator.validate('read_execution_receipt', receipt)).resolves.toMatchObject({
      reasonCode: 'valid-read-receipt-origin',
    });

    const manifest = (await readJson(
      'docs/contracts/fixtures/runtime-plugin-entrypoint.invalid.json',
    )) as { entrypointPath: string; files: { path: string }[] };
    const firstFile = manifest.files[0];
    expect(firstFile).toBeDefined();
    if (firstFile === undefined) throw new Error('fixture is missing plugin files');
    manifest.entrypointPath = firstFile.path;
    await expect(validator.validate('runtime_plugin_manifest', manifest)).resolves.toMatchObject({
      reasonCode: 'valid-runtime-plugin-manifest',
    });
  });

  it('evaluates both links in the expiry chain and classifies generic schema failures', async () => {
    const validator = await createValidator();
    const expiry = (await readJson('docs/contracts/fixtures/expiry-chain.invalid.json')) as Record<
      string,
      unknown
    >;
    expiry['viewDataExpiresAt'] = '2026-08-13T08:04:00Z';
    expiry['checkpointExpiresAt'] = '2026-08-13T08:03:59Z';
    await expect(validator.validate('expiry_chain', expiry)).resolves.toMatchObject({
      reasonCode: 'valid-expiry-chain',
    });

    expiry['checkpointExpiresAt'] = '2026-08-13T08:04:01Z';
    expiry['viewDataExpiresAt'] = '2026-08-13T08:04:00Z';
    await expect(validator.validate('expiry_chain', expiry)).rejects.toMatchObject({
      reasonCode: 'expiry-chain-exceeds-source',
    });

    await expect(validator.validate('project_bundle', {})).rejects.toMatchObject({
      phase: 'schema',
      reasonCode: 'project-integration-schema-invalid',
    });
  });

  it('rejects registration and release drift independently of partition drift', async () => {
    const validator = await createValidator();
    const binding = (await readJson(
      'docs/contracts/fixtures/binding-partition-mismatch.invalid.json',
    )) as Record<string, unknown>;
    const bindingPayload = binding['binding'] as Record<string, unknown>;
    bindingPayload['partition'] = clone(binding['bundlePartition']);
    bindingPayload['registrationId'] = 'project-b.customer-detail';
    await expect(validator.validate('binding_partition', binding)).rejects.toMatchObject({
      reasonCode: 'business-binding-registration-mismatch',
    });

    const propagation = (await readJson(
      'docs/contracts/fixtures/component-binding-propagation.valid.json',
    )) as Record<string, Record<string, unknown>>;
    const compileInput = propagation['validatedCompileInput'];
    expect(compileInput).toBeDefined();
    if (compileInput === undefined) throw new Error('fixture is missing compile input');
    compileInput['scenarioRelease'] = {
      ref: 'urn:a2ui:scenario-release:other:1',
      payloadDigest: 'f'.repeat(64),
    };
    await expect(
      validator.validate('component_binding_propagation', propagation),
    ).rejects.toMatchObject({ reasonCode: 'component-binding-scenario-release-mismatch' });
  });

  it('validates project-BFF membership and rejects a mismatched aggregate Port', async () => {
    const validator = await createValidator();
    const valid = (await readJson(
      'docs/contracts/fixtures/single-read-no-extension.valid.json',
    )) as Record<string, unknown>;
    await replaceFirstAssembly(valid, (assembly) => {
      const requirement = (assembly['requirements'] as Record<string, unknown>[])[0];
      if (requirement === undefined) throw new Error('fixture is missing requirement');
      delete assembly['executionMode'];
      delete assembly['requirements'];
      delete assembly['consistencyGroups'];
      delete assembly['maxConcurrency'];
      delete assembly['optionalFailure'];
      assembly['assemblyOwner'] = 'project_bff';
      assembly['assemblyId'] = 'customer-summary.project-bff';
      assembly['aggregateReadPortContractRef'] = requirement['portContractRef'];
      assembly['aggregateReadPortContractPayloadDigest'] = requirement['portContractPayloadDigest'];
      assembly['aggregateRequirementId'] = 'customer.aggregate';
      assembly['resultSlot'] = 'customer';
      assembly['internalFanoutOpaqueToGateway'] = true;
    });
    await expect(validator.validate('project_bundle', valid)).resolves.toMatchObject({
      reasonCode: 'valid-single-read-no-extension',
    });

    const invalid = clone(valid);
    await replaceFirstAssembly(invalid, (assembly) => {
      assembly['aggregateReadPortContractPayloadDigest'] = '0'.repeat(64);
    });
    await expect(validator.validate('project_bundle', invalid)).rejects.toMatchObject({
      reasonCode: 'assembly-port-requirement-mismatch',
    });
  });

  it('rejects duplicate slots, dependency-source drift, parallel dependencies and node deadline drift', async () => {
    const validator = await createValidator();
    const source = (await readJson('docs/contracts/fixtures/customer-detail.valid.json')) as Record<
      string,
      unknown
    >;

    const duplicateSlot = clone(source);
    await replaceFirstAssembly(duplicateSlot, (assembly) => {
      const requirements = assembly['requirements'] as Record<string, unknown>[];
      const first = requirements[0];
      const second = requirements[1];
      if (first === undefined || second === undefined)
        throw new Error('fixture requirements missing');
      second['resultSlot'] = first['resultSlot'];
    });
    await expect(validator.validate('project_bundle', duplicateSlot)).rejects.toMatchObject({
      reasonCode: 'assembly-requirement-or-slot-not-unique',
    });

    const ambiguousInput = clone(source);
    await replaceFirstAssembly(ambiguousInput, (assembly) => {
      const requirements = assembly['requirements'] as Record<string, unknown>[];
      const first = requirements[0];
      if (first === undefined) throw new Error('fixture requirement missing');
      first['inputBindings'] = [
        { targetPointer: '', source: { kind: 'trusted_input', pointer: '' } },
        { targetPointer: '/customerId', source: { kind: 'trusted_input', pointer: '/customerId' } },
      ];
    });
    await expect(validator.validate('project_bundle', ambiguousInput)).rejects.toMatchObject({
      reasonCode: 'assembly-input-target-ambiguous',
    });

    const sourceDrift = clone(source);
    await replaceFirstAssembly(sourceDrift, (assembly) => {
      const requirements = assembly['requirements'] as Record<string, unknown>[];
      const dependent = requirements.find((entry) => entry['requirementId'] === 'department');
      if (dependent === undefined) throw new Error('dependent requirement missing');
      dependent['inputBindings'] = [
        {
          targetPointer: '/departmentId',
          source: { kind: 'trusted_input', pointer: '/departmentId' },
        },
      ];
    });
    await expect(validator.validate('project_bundle', sourceDrift)).rejects.toMatchObject({
      reasonCode: 'assembly-dependency-input-source-mismatch',
    });

    const parallelDependency = clone(source);
    await replaceFirstAssembly(parallelDependency, (assembly) => {
      assembly['executionMode'] = 'parallel';
    });
    await expect(validator.validate('project_bundle', parallelDependency)).rejects.toMatchObject({
      reasonCode: 'parallel-assembly-has-dependencies',
    });

    const deadlineDrift = clone(source);
    await replaceFirstAssembly(deadlineDrift, (assembly) => {
      assembly['totalDeadlineMs'] = 500;
    });
    await expect(validator.validate('project_bundle', deadlineDrift)).rejects.toMatchObject({
      reasonCode: 'assembly-node-exceeds-deadline',
    });
  });

  it('fails construction when the supplied authority is not the integration schema', () => {
    expect(() => new ProjectIntegrationValidator({ type: 'object' })).toThrow(
      'Project Integration Schema must define $id',
    );
  });
});

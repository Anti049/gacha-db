// Smoke test: proves the workspace links resolve, so `bun test` has something to run before Phase 1 adds real tests.
import { expect, test } from 'bun:test';
import * as core from '@gp/core';

test('@gp/core resolves through the workspace', () => {
	expect(core).toBeDefined();
});

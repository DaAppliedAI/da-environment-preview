import { z } from 'zod';
import type { HarnessError } from './errors.ts';
import type { PortResult } from './authority.ts';

// W10 release: these versions are independent of SPEC_VERSION and the wire revision.
export const STORED_FORMATS = { checkpoint: 1, run: 1, effect: 1, command: 1, task: 1 } as const;
export class StoredFormatError extends Error {
  readonly error: HarnessError;
  constructor() {
    const message = 'This record uses a newer stored format. Use a compatible reader or an explicit migration before recovery.';
    super(`harness.checkpoint_incompatible: ${message}`);
    this.name = 'StoredFormatError';
    this.error = { owner: 'harness', code: 'harness.checkpoint_incompatible', retry: 'after_fix', message, traceId: 'stored-format', spanId: 'read', correlationId: 'stored-format' };
  }
}
/** Check before parsing a schema that could discard fields. Missing means format 1. */
export function readStoredFormat<T>(value: T, kind: keyof typeof STORED_FORMATS = 'run'): T {
  if (value && typeof value === 'object' && 'format' in value && typeof value.format === 'number' && value.format > STORED_FORMATS[kind]) throw new StoredFormatError();
  return value;
}
export const storedFormat = (kind: keyof typeof STORED_FORMATS) => z.int().positive().superRefine(value => { readStoredFormat({ format: value }, kind); });
export function storedResult<T>(read: () => T): PortResult<T> {
  try { return { ok: true, value: read() }; }
  catch (error) { if (error instanceof StoredFormatError) return { ok: false, error: error.error }; throw error; }
}

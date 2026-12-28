/** Terminal session helpers (S7 CD-6). */

let counter = 0;

/**
 * Build an operation id accepted by the Rust `validate_operation_id` rule:
 * 1..=64 ASCII alphanumerics, '-' or '_'.
 */
export function newTerminalOperationId(now = Date.now()): string {
  counter += 1;
  const stamp = Math.max(0, Math.floor(now)).toString(36);
  const tail = (counter % 46656).toString(36);
  return `hi-term-${stamp}-${tail}`.slice(0, 64);
}

export const OPERATION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function terminalErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    const message = record.message ?? record.userMessage;
    if (typeof message === 'string' && message) return message;
    try {
      return JSON.stringify(error);
    } catch {
      return 'The command could not be completed.';
    }
  }
  return 'The command could not be completed.';
}

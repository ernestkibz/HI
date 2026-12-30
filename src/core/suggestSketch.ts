/**
 * Suggest Sketch (M2) — turns an AI reply into reviewable document actions.
 *
 * The model is asked to answer with a fenced ```hi-proposal JSON block that
 * lists command names registered on the open document. Those actions are only
 * ever *proposals*: nothing is executed until a human accepts them.
 */

export interface SketchAction {
  command: string;
  args?: unknown;
  summary?: string;
}

export interface SketchBlock {
  actions: SketchAction[];
  /** Text of the reply with the proposal block removed. */
  text: string;
}

const FENCE = /```hi-proposal\s*([\s\S]*?)```/i;

/** Pull a ```hi-proposal { ... } block out of a reply. Returns null when absent. */
export function extractSketchProposal(text: string): SketchBlock | null {
  const match = FENCE.exec(text);
  if (!match) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1].trim());
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  const rawActions = record.actions;
  if (!Array.isArray(rawActions)) return null;

  const actions: SketchAction[] = [];
  for (const raw of rawActions) {
    if (typeof raw !== 'object' || raw === null) continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.command !== 'string' || !item.command.trim()) continue;
    actions.push({
      command: item.command.trim(),
      args: item.args,
      summary: typeof item.summary === 'string' ? item.summary : undefined,
    });
  }
  if (actions.length === 0) return null;

  return { actions, text: text.replace(FENCE, '').trim() };
}

export interface SketchCheck {
  action: SketchAction;
  ok: boolean;
  reason?: string;
}

/** Check that every proposed action names a command the open document knows. */
export function checkSketchActions(
  actions: SketchAction[],
  knownCommands: readonly string[],
): SketchCheck[] {
  const known = new Set(knownCommands);
  return actions.map((action) => {
    const name = action.command.trim();
    if (!name) return { action, ok: false, reason: 'Missing command name' };
    if (!known.has(name)) {
      return { action, ok: false, reason: `Unknown command for this document: ${name}` };
    }
    return { action: { ...action, command: name }, ok: true };
  });
}

/** Short human label for a proposal, falling back to the command name. */
export function sketchActionLabel(action: SketchAction): string {
  if (action.summary && action.summary.trim()) return action.summary.trim();
  return action.command;
}

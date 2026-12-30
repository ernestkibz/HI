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

/** Name of the function the model may call to suggest a document command. */
export const SKETCH_TOOL_NAME = 'hi_command';

/**
 * Tool definition offered to models that support native function calling.
 * Calling it does not change the document: the call is turned into a proposal
 * that the human still has to accept.
 */
export function sketchTool(commandNames: readonly string[]): {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
} {
  return {
    name: SKETCH_TOOL_NAME,
    description:
      'Suggest one change to the open document. It becomes a proposal the human must accept; ' +
      'it is not applied automatically. Only use command names from the allowed list.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', enum: [...commandNames], description: 'Command name to run.' },
        args: { type: 'object', description: 'Arguments for the command.' },
        summary: { type: 'string', description: 'One short sentence describing the change.' },
      },
      required: ['command'],
      additionalProperties: false,
    },
  };
}

export interface SketchToolCall {
  name: string;
  arguments: string;
}

/** Name of the function the model may call to ask the human to take over. */
export const HANDOFF_TOOL_NAME = 'hi_handoff';

/**
 * Tool definition for an AI-side handoff request. Calling it does not move
 * permissions and does not change the document: it creates a handoff request
 * the human accepts or declines.
 */
export function handoffTool(): {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
} {
  return {
    name: HANDOFF_TOOL_NAME,
    description:
      'Ask the human to take over or make a decision. Use it when the work needs a human choice ' +
      'you cannot settle from the document. It creates a handoff request the human accepts or ' +
      'declines; it does not change your permissions or the document.',
    parameters: {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description: 'One or two sentences: what is done and what the human is asked to do.',
        },
        openDecisions: {
          type: 'array',
          items: { type: 'string' },
          description: 'Questions or decisions for the human.',
        },
      },
      required: ['summary'],
      additionalProperties: false,
    },
  };
}

export interface HandoffRequest {
  summary: string;
  openDecisions: string[];
}

/** Pull handoff requests out of model tool calls, reporting the ones that did not parse. */
export function handoffRequestsFromToolCalls(calls: readonly SketchToolCall[]): {
  requests: HandoffRequest[];
  problems: string[];
} {
  const requests: HandoffRequest[] = [];
  const problems: string[] = [];

  for (const call of calls) {
    if (call.name !== HANDOFF_TOOL_NAME) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(call.arguments || '{}');
    } catch {
      problems.push('A handoff request arrived with arguments that were not valid JSON');
      continue;
    }
    if (typeof parsed !== 'object' || parsed === null) {
      problems.push('A handoff request had no argument object');
      continue;
    }
    const record = parsed as Record<string, unknown>;
    const summary = typeof record.summary === 'string' ? record.summary.trim() : '';
    if (!summary) {
      problems.push('A handoff request was missing its summary');
      continue;
    }
    const openDecisions = Array.isArray(record.openDecisions)
      ? record.openDecisions.filter((item): item is string => typeof item === 'string' && !!item.trim())
      : [];
    requests.push({ summary, openDecisions });
  }

  return { requests, problems };
}

/** Turn model tool calls into sketch actions, reporting the ones that did not parse. */
export function actionsFromToolCalls(calls: readonly SketchToolCall[]): {
  actions: SketchAction[];
  problems: string[];
} {
  const actions: SketchAction[] = [];
  const problems: string[] = [];

  for (const call of calls) {
    // Handoff requests are handled by handoffRequestsFromToolCalls.
    if (call.name === HANDOFF_TOOL_NAME) continue;
    if (call.name !== SKETCH_TOOL_NAME) {
      problems.push(`Ignored an unsupported tool call: ${call.name}`);
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(call.arguments || '{}');
    } catch {
      problems.push('A suggested command arrived with arguments that were not valid JSON');
      continue;
    }
    if (typeof parsed !== 'object' || parsed === null) {
      problems.push('A suggested command had no argument object');
      continue;
    }
    const record = parsed as Record<string, unknown>;
    if (typeof record.command !== 'string' || !record.command.trim()) {
      problems.push('A suggested command was missing its command name');
      continue;
    }
    actions.push({
      command: record.command.trim(),
      args: record.args,
      summary: typeof record.summary === 'string' ? record.summary : undefined,
    });
  }

  return { actions, problems };
}

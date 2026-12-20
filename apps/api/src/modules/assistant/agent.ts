import {
  ASSISTANT_MAX_TOOL_CALLS,
  type AssistantReplyDto,
  type BookingProposalDto,
  type ChatMessage,
  type Role,
} from '@ev-share/shared';
import type { AgentTurn, ChatModel, ToolResult } from './provider';
import { buildSystemPrompt } from './systemPrompt';
import { runTool, TOOL_SPECS, type ToolContext } from './tools';

export interface AgentInput {
  model: ChatModel;
  /** Only the first name and roles reach the model (see systemPrompt.ts). */
  user: { name: string; roles: readonly Role[] };
  messages: ChatMessage[];
  tools: ToolContext;
}

const TOO_MANY_STEPS =
  'Sorry, that needed too many steps. Could you ask one thing at a time, for example the place first?';
const LIMIT_REACHED = {
  error: `Tool limit reached for this message (${ASSISTANT_MAX_TOOL_CALLS}). Answer with what you have, or ask the user to narrow the question down.`,
};

/**
 * One user message: the model may call tools (at most ASSISTANT_MAX_TOOL_CALLS in total),
 * sees their results, and finally answers in text. A booking it proposes is returned with
 * the answer, so the app can show the Confirm card.
 */
export async function runAssistant({
  model,
  user,
  messages,
  tools,
}: AgentInput): Promise<AssistantReplyDto> {
  const system = buildSystemPrompt({ name: user.name, roles: user.roles, now: tools.clock.now() });
  const turns: AgentTurn[] = messages.map((message) => ({
    kind: message.role,
    text: message.text,
  }));
  let used = 0;
  let limitReported = false;
  let proposal: BookingProposalDto | null = null;

  for (;;) {
    const reply = await model.generate({ system, turns, tools: TOOL_SPECS });
    if (reply.calls.length === 0) {
      return {
        reply: reply.text || 'Sorry, I have no answer to that. Could you rephrase?',
        proposal,
      };
    }
    // The model keeps asking for tools after being told the limit is reached: stop here.
    if (limitReported) return { reply: TOO_MANY_STEPS, proposal };

    turns.push({ kind: 'toolCalls', calls: reply.calls, raw: reply.raw });
    const results: ToolResult[] = [];
    for (const call of reply.calls) {
      let output: unknown;
      if (used >= ASSISTANT_MAX_TOOL_CALLS) {
        output = LIMIT_REACHED;
        limitReported = true;
      } else {
        used++;
        output = await runTool(call, tools);
        if (isProposal(output))
          proposal =
            (await tools.proposals.get(tools.viewer.userId, output.proposalId))?.dto ?? proposal;
      }
      results.push({ ...(call.id && { id: call.id }), name: call.name, output });
    }
    turns.push({ kind: 'toolResults', results });
  }
}

const isProposal = (output: unknown): output is { proposalId: string } =>
  typeof output === 'object' &&
  output !== null &&
  'proposalId' in output &&
  typeof output.proposalId === 'string';

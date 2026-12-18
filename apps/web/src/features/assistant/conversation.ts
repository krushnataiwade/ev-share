import {
  ASSISTANT_MAX_HISTORY,
  ASSISTANT_MAX_REPLY_TEXT,
  type BookingProposalDto,
  type ChatMessage,
} from '@ev-share/shared';

/** What happened to a proposal card. Only the newest open one can still be confirmed. */
export type ProposalState = 'open' | 'booked' | 'cancelled' | 'replaced';

/** One bubble in the chat. Lives only in the open page: nothing is saved in the browser. */
export interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  proposal?: BookingProposalDto;
  proposalState?: ProposalState;
}

let counter = 0;
export const entryId = () => `entry-${++counter}`;

/** The newest messages in the shape the server accepts (it sees at most 20). */
export function historyForServer(entries: ChatEntry[]): ChatMessage[] {
  return entries.slice(-ASSISTANT_MAX_HISTORY).map(({ role, text }) => ({
    role,
    text: text.slice(0, ASSISTANT_MAX_REPLY_TEXT),
  }));
}

/** Adds the assistant's answer. A new proposal replaces any open one (the server keeps one). */
export function withReply(
  entries: ChatEntry[],
  reply: string,
  proposal: BookingProposalDto | null,
): ChatEntry[] {
  const kept = proposal
    ? entries.map((e) =>
        e.proposalState === 'open' ? { ...e, proposalState: 'replaced' as const } : e,
      )
    : entries;
  return [
    ...kept,
    {
      id: entryId(),
      role: 'assistant',
      text: reply,
      ...(proposal && { proposal, proposalState: 'open' as const }),
    },
  ];
}

/** Marks a card booked or cancelled and adds a short note, so the model knows what happened. */
export function settleProposal(
  entries: ChatEntry[],
  entry: string,
  state: 'booked' | 'cancelled',
  note: string,
): ChatEntry[] {
  return [
    ...entries.map((e) => (e.id === entry ? { ...e, proposalState: state } : e)),
    { id: entryId(), role: 'assistant', text: note },
  ];
}

/** "Asha" from "Asha Rao". */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

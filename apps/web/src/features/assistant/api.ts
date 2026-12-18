import type { AssistantReplyDto, BookingDto, ChatMessage } from '@ev-share/shared';
import { apiRequest } from '@/lib/api';

export const assistantApi = {
  /** The conversation so far, ending with the user's new message. */
  chat: (messages: ChatMessage[]) =>
    apiRequest<AssistantReplyDto>('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ messages }),
    }),
  /** The user pressed Confirm on a proposal card: only this books. */
  confirm: (proposalId: string) =>
    apiRequest<BookingDto>('/assistant/confirm', {
      method: 'POST',
      body: JSON.stringify({ proposalId }),
    }),
};

import { useMutation } from '@tanstack/react-query';
import { useAfterBookingChange } from '@/features/bookings/hooks';
import { assistantApi } from './api';

export function useAssistantChat() {
  return useMutation({ mutationFn: assistantApi.chat });
}

export function useConfirmProposal() {
  const afterChange = useAfterBookingChange();
  return useMutation({ mutationFn: assistantApi.confirm, onSuccess: afterChange });
}

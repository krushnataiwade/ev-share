import type {
  AuthSession,
  AuthUser,
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
} from '@ev-share/shared';
import { apiRequest } from '@/lib/api';

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export const authApi = {
  register: (input: RegisterInput) =>
    apiRequest<AuthSession>('/auth/register', { ...post(input), auth: false }),
  login: (input: LoginInput) =>
    apiRequest<AuthSession>('/auth/login', { ...post(input), auth: false }),
  logout: () => apiRequest<void>('/auth/logout', { method: 'POST', auth: false }),
  changePassword: (input: ChangePasswordInput) => apiRequest<void>('/auth/password', post(input)),
  updateProfile: (input: UpdateProfileInput) =>
    apiRequest<AuthUser>('/users/me', { method: 'PATCH', body: JSON.stringify(input) }),
};

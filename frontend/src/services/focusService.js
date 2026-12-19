import { apiRequest } from './api';

export const focusService = {
  getSessions: () => apiRequest('/focus'),
  createSession: (payload) => apiRequest('/focus', { method: 'POST', body: payload }),
};

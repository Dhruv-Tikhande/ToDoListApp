import { apiRequest } from './api';

export const profileService = {
  getProfile: () => apiRequest('/profile'),
  updateProfile: (payload) => apiRequest('/profile', { method: 'PUT', body: payload }),
  changePassword: (payload) => apiRequest('/profile/password', { method: 'PUT', body: payload }),
};

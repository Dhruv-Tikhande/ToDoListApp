import { apiRequest } from './api';

export const authService = {
  register: (payload) => apiRequest('/auth/register', { method: 'POST', body: payload }),
  verifyOtp: (payload) => apiRequest('/auth/verify-otp', { method: 'POST', body: payload }),
  resendOtp: (payload) => apiRequest('/auth/resend-otp', { method: 'POST', body: payload }),
  login: (payload) => apiRequest('/auth/login', { method: 'POST', body: payload }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  getMe: () => apiRequest('/auth/me'),
};

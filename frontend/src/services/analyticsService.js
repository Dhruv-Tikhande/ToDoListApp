import { apiRequest } from './api';

export const analyticsService = {
  getAnalytics: (range = '30d') => apiRequest(`/analytics?range=${encodeURIComponent(range)}`),
};

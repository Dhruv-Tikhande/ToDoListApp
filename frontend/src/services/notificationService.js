import { apiRequest } from './api';

export const notificationService = {
  getNotifications: () => apiRequest('/notifications'),
  markRead: (id) => apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => apiRequest('/notifications/read-all', { method: 'PATCH' }),
  dismiss: (id) => apiRequest(`/notifications/${id}`, { method: 'DELETE' }),
};

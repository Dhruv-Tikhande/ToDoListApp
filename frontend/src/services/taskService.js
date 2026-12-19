import { apiRequest } from './api';

export const taskService = {
  getStats: () => apiRequest('/tasks/stats'),
  getTasks: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        query.set(key, value);
      }
    });
    const qs = query.toString();
    return apiRequest(`/tasks${qs ? `?${qs}` : ''}`);
  },
  createTask: (payload) => apiRequest('/tasks', { method: 'POST', body: payload }),
  updateTask: (id, payload) => apiRequest(`/tasks/${id}`, { method: 'PUT', body: payload }),
  toggleTask: (id) => apiRequest(`/tasks/${id}/toggle`, { method: 'PATCH' }),
  deleteTask: (id) => apiRequest(`/tasks/${id}`, { method: 'DELETE' }),
};

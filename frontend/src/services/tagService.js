import { apiRequest } from './api';

export const tagService = {
  getTags: () => apiRequest('/tags'),
  createTag: (payload) => apiRequest('/tags', { method: 'POST', body: payload }),
  updateTag: (id, payload) => apiRequest(`/tags/${id}`, { method: 'PUT', body: payload }),
  deleteTag: (id) => apiRequest(`/tags/${id}`, { method: 'DELETE' }),
};

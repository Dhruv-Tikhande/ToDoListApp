import { useState } from 'react';
import { Pencil, Plus, Tag as TagIcon, Trash2, X } from 'lucide-react';
import { tagService } from '../services/tagService';
import { TAG_COLORS } from '../utils/tagColors';

export default function TagManagerModal({ isOpen, tags, onClose, onTagsChanged }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('indigo');
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const resetForm = () => {
    setName('');
    setColor('indigo');
    setEditingId(null);
    setError('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Tag name is required.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await tagService.updateTag(editingId, { name: name.trim(), color });
      } else {
        await tagService.createTag({ name: name.trim(), color });
      }
      resetForm();
      await onTagsChanged();
    } catch (err) {
      setError(err.message || 'Failed to save tag.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setError('');
    try {
      await tagService.deleteTag(id);
      if (editingId === id) resetForm();
      await onTagsChanged();
    } catch (err) {
      setError(err.message || 'Failed to delete tag.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <TagIcon className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Manage Tags</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., College, Work, Urgent"
              maxLength={40}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {editingId ? 'Update' : 'Add'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(TAG_COLORS).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                onClick={() => setColor(key)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  color === key
                    ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900'
                    : 'opacity-75 hover:opacity-100'
                } ${cfg.badge}`}
              >
                <span className={`h-2 w-2 rounded-full ${cfg.dot}`} />
                {cfg.label}
              </button>
            ))}
          </div>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-500 underline hover:text-slate-700 dark:text-slate-400"
            >
              Cancel editing
            </button>
          )}
        </form>

        <div className="mt-5 max-h-60 space-y-2 overflow-y-auto border-t border-slate-100 pt-4 dark:border-slate-800">
          {tags.length === 0 ? (
            <p className="text-center text-sm text-slate-500 dark:text-slate-400">
              No personal tags created yet.
            </p>
          ) : (
            tags.map((t) => {
              const cfg = TAG_COLORS[t.color] || TAG_COLORS.indigo;
              return (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.badge}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
                    {t.name}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(t.id);
                        setName(t.name);
                        setColor(t.color);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(t.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

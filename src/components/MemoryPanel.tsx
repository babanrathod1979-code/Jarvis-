import { FormEvent, useState } from 'react';
import { Bookmark, Plus, Trash2, X } from 'lucide-react';
import { MemoryCategory, MemoryEntry } from '../core/types';

interface MemoryPanelProps {
  memories: MemoryEntry[];
  onAddMemory: (input: { content: string; category: MemoryCategory }) => string | null;
  onRemoveMemory: (id: string) => void;
}

export function MemoryPanel({
  memories,
  onAddMemory,
  onRemoveMemory,
}: MemoryPanelProps) {
  const [showForm, setShowForm] = useState(false);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('preference');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const err = onAddMemory({ content, category });
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setContent('');
    setShowForm(false);
  };

  return (
    <section
      aria-label="Operator Memory Vault"
      className="flex flex-col bg-[#0D1420] border border-slate-800/80 rounded-lg overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Persistent Memory
          </h2>
          <p className="font-mono text-xs tabular-nums text-slate-400">
            {memories.length} {memories.length === 1 ? 'Record' : 'Records'} Stored Locally
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowForm((prev) => !prev);
            setError(null);
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-500/10 px-3 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors whitespace-nowrap shrink-0"
        >
          {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{showForm ? 'Cancel' : 'Add Memory'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="border-b border-slate-800/80 bg-[#070B12] p-4 space-y-3"
        >
          <div>
            <label htmlFor="mem-content" className="block text-xs font-medium text-slate-300 mb-1">
              Preference, Project, or Instruction
            </label>
            <input
              id="mem-content"
              type="text"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="e.g. Preparing for JEE Physics; prefer Python examples"
              className="h-9 w-full rounded border border-slate-700 bg-[#0D1420] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="flex items-end justify-between gap-3">
            <div className="flex-1">
              <label htmlFor="mem-category" className="block text-xs font-medium text-slate-300 mb-1">
                Category
              </label>
              <select
                id="mem-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                className="h-9 w-full rounded border border-slate-700 bg-[#0D1420] px-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                <option value="preference">Preference</option>
                <option value="project">Ongoing Project</option>
                <option value="instruction">Instruction</option>
              </select>
            </div>

            <button
              type="submit"
              className="h-9 rounded bg-cyan-500 px-4 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
            >
              Save Memory
            </button>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-400">
              {error}
            </p>
          )}
        </form>
      )}

      <div className="divide-y divide-slate-800/70 max-h-[280px] overflow-y-auto">
        {memories.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-6 text-center">
            <Bookmark className="h-5 w-5 text-slate-500" />
            <p className="text-sm text-slate-300">No operator memories stored yet.</p>
            <p className="text-xs text-slate-500 max-w-xs">
              Say &ldquo;Remember that...&rdquo; or click Add Memory to store preferences, projects, or instructions.
            </p>
          </div>
        ) : (
          memories.map((mem) => (
            <div
              key={mem.id}
              data-testid={`memory-item-${mem.id}`}
              className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-slate-800/30 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-100 leading-snug">{mem.content}</p>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400 capitalize">
                  {mem.category} · Updated {mem.updatedAt}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onRemoveMemory(mem.id)}
                aria-label={`Delete memory "${mem.content}"`}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-rose-500/10 hover:text-rose-400 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

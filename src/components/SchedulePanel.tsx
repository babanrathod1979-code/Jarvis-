import { FormEvent, useState } from 'react';
import { Calendar, Check, Plus, Trash2, X } from 'lucide-react';
import { ScheduleCategory, ScheduleEvent } from '../core/types';

interface SchedulePanelProps {
  schedule: ScheduleEvent[];
  onAddEvent: (input: {
    title: string;
    time: string;
    durationMinutes: number;
    location: string;
    category: ScheduleCategory;
  }) => string | null;
  onToggleComplete: (id: string) => void;
  onRemoveEvent: (id: string) => void;
}

export function SchedulePanel({
  schedule,
  onAddEvent,
  onToggleComplete,
  onRemoveEvent,
}: SchedulePanelProps) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('16:00');
  const [duration, setDuration] = useState('45');
  const [location, setLocation] = useState('Workshop Console');
  const [category, setCategory] = useState<ScheduleCategory>('briefing');
  const [error, setError] = useState<string | null>(null);

  const pendingCount = schedule.filter((e) => !e.completed).length;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const err = onAddEvent({
      title,
      time,
      durationMinutes: Number(duration) || 30,
      location,
      category,
    });
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setTitle('');
    setShowForm(false);
  };

  return (
    <section
      aria-label="Daily Schedule"
      className="flex flex-col bg-[#0D1420] border border-slate-800/80 rounded-lg overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Schedule &amp; Itinerary
          </h2>
          <p className="font-mono text-xs tabular-nums text-slate-400">
            {pendingCount} Pending · {schedule.length} Total Today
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
          <span>{showForm ? 'Cancel' : 'Add Event'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="border-b border-slate-800/80 bg-[#070B12] p-4 space-y-3"
        >
          <div>
            <label htmlFor="sched-title" className="block text-xs font-medium text-slate-300 mb-1">
              Event Title
            </label>
            <input
              id="sched-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Mark XLIII Calibration"
              className="h-9 w-full rounded border border-slate-700 bg-[#0D1420] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="sched-time" className="block text-xs font-medium text-slate-300 mb-1">
                Time (24h or AM/PM)
              </label>
              <input
                id="sched-time"
                type="text"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                placeholder="14:00"
                className="h-9 w-full rounded border border-slate-700 bg-[#0D1420] px-3 font-mono text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sched-duration" className="block text-xs font-medium text-slate-300 mb-1">
                Duration (min)
              </label>
              <input
                id="sched-duration"
                type="number"
                min={5}
                max={480}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="h-9 w-full rounded border border-slate-700 bg-[#0D1420] px-3 font-mono text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="sched-location" className="block text-xs font-medium text-slate-300 mb-1">
                Location
              </label>
              <input
                id="sched-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="h-9 w-full rounded border border-slate-700 bg-[#0D1420] px-3 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sched-category" className="block text-xs font-medium text-slate-300 mb-1">
                Category
              </label>
              <select
                id="sched-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ScheduleCategory)}
                className="h-9 w-full rounded border border-slate-700 bg-[#0D1420] px-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                <option value="briefing">Briefing</option>
                <option value="engineering">Engineering</option>
                <option value="security">Security</option>
                <option value="personal">Personal</option>
              </select>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-400">
              {error}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="h-9 rounded bg-cyan-500 px-4 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
            >
              Save Event
            </button>
          </div>
        </form>
      )}

      <div className="divide-y divide-slate-800/70 max-h-[320px] overflow-y-auto">
        {schedule.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-6 text-center">
            <Calendar className="h-5 w-5 text-slate-500" />
            <p className="text-sm text-slate-300">No commitments scheduled today.</p>
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="h-8 rounded border border-slate-700 px-3 text-xs text-slate-200 hover:border-cyan-400"
            >
              Schedule First Event
            </button>
          </div>
        ) : (
          schedule.map((evt) => (
            <div
              key={evt.id}
              data-testid={`schedule-item-${evt.id}`}
              className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-800/30 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onToggleComplete(evt.id)}
                  aria-label={`Mark "${evt.title}" ${evt.completed ? 'pending' : 'complete'}`}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border transition-colors ${
                    evt.completed
                      ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                      : 'border-slate-600 bg-[#070B12] text-transparent hover:border-cyan-400'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>

                <div className="min-w-0">
                  <p
                    className={`truncate text-sm font-medium ${
                      evt.completed ? 'line-through text-slate-500' : 'text-slate-100'
                    }`}
                  >
                    {evt.title}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-slate-400 truncate">
                    {evt.time} · {evt.durationMinutes}m · {evt.location} ·{' '}
                    <span className="capitalize">{evt.category}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onRemoveEvent(evt.id)}
                aria-label={`Delete "${evt.title}"`}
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

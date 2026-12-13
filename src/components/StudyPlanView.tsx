import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Loader2,
  MessageSquare,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PaperFinish, StudyDay, StudyPlan, Subject } from '../types';
import { readSseStream } from '../utils/sse';

interface StudyPlanViewProps {
  paperFinish: PaperFinish;
  plans: StudyPlan[];
  onSavePlan: (plan: StudyPlan) => void;
  onToggleTask: (planId: string, dayNumber: number, taskId: string) => void;
  onDeletePlan: (planId: string) => void;
  onAskTutor: (prompt: string, subject: Subject) => void;
  onLaunchPractice: (subject: Subject, topic: string) => void;
}

const SUBJECTS: Subject[] = [
  'Mathematics',
  'Science',
  'History',
  'Computer Science',
  'Literature & Writing',
];

function paperClass(finish: PaperFinish): string {
  switch (finish) {
    case 'ruled':
      return 'live-paper-ruled';
    case 'dots':
      return 'live-paper-dots';
    case 'obsidian':
      return 'bg-[#09090b]';
    case 'grid':
    default:
      return 'live-paper-grid';
  }
}

export const StudyPlanView: React.FC<StudyPlanViewProps> = ({
  paperFinish,
  plans,
  onSavePlan,
  onToggleTask,
  onDeletePlan,
  onAskTutor,
  onLaunchPractice,
}) => {
  const [subject, setSubject] = useState<Subject>('Mathematics');
  const [goal, setGoal] = useState('Master Calculus Derivatives, Integrals, and Optimization');
  const [currentLevel, setCurrentLevel] = useState('Intermediate');
  const [daysCount, setDaysCount] = useState(5);
  const [dailyMinutes, setDailyMinutes] = useState(45);
  const [weakAreas, setWeakAreas] = useState('Chain rule with trig functions, related rates');
  const [loading, setLoading] = useState(false);
  const [streamingMore, setStreamingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(plans[0]?.id ?? null);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0] ?? null;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim()) return;

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setLoading(true);
    setStreamingMore(true);
    setError(null);

    const planId = `plan-${Date.now()}`;
    let draftPlan: StudyPlan = {
      id: planId,
      planTitle: `${subject} Study Plan`,
      subject,
      summary: goal.trim(),
      strategyTips: [],
      days: [],
      createdAt: Date.now(),
    };

    try {
      const res = await fetch('/api/study-plan/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          subject,
          goal,
          currentLevel,
          daysCount,
          dailyMinutes,
          weakAreas,
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Could not create study plan.');
      }

      await readSseStream(res, (event, data) => {
        if (event === 'day' && data.day && typeof data.day === 'object') {
          const day = data.day as StudyDay;
          draftPlan = {
            ...draftPlan,
            days: [...draftPlan.days, day],
          };
          onSavePlan(draftPlan);
          setSelectedPlanId(planId);
          if (draftPlan.days.length === 1) {
            setLoading(false);
          }
        } else if (event === 'done') {
          draftPlan = {
            ...draftPlan,
            planTitle:
              typeof data.planTitle === 'string' && data.planTitle.trim()
                ? data.planTitle
                : draftPlan.planTitle,
            summary:
              typeof data.summary === 'string' && data.summary.trim()
                ? data.summary
                : draftPlan.summary,
            strategyTips: Array.isArray(data.strategyTips)
              ? (data.strategyTips as string[])
              : draftPlan.strategyTips,
          };
          onSavePlan(draftPlan);
          setSelectedPlanId(planId);
        } else if (event === 'error') {
          throw new Error(
            typeof data.message === 'string' ? data.message : 'Could not create study plan.'
          );
        }
      });

      if (draftPlan.days.length === 0) {
        throw new Error('No study plan days returned. Please try again.');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError((err as Error).message);
      }
    } finally {
      if (streamAbortRef.current === controller) {
        setLoading(false);
        setStreamingMore(false);
      }
    }
  };

  const totalTasks = activePlan
    ? activePlan.days.reduce((acc, d) => acc + d.tasks.length, 0)
    : 0;
  const completedTasks = activePlan
    ? activePlan.days.reduce(
        (acc, d) => acc + d.tasks.filter((t) => Boolean(t.completed)).length,
        0
      )
    : 0;
  const progressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return (
    <div className={`h-full overflow-y-auto ${paperClass(paperFinish)}`}>
      <div className="mx-auto max-w-5xl px-3.5 py-5 sm:px-8 sm:py-8 space-y-6 sm:space-y-8">
        <div className="space-y-1.5 sm:space-y-2 max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
            Personalized Study Plans
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Build an adaptive multi-day study roadmap tailored to your exam timeline, weak areas,
            and daily schedule—then jump directly into guided lessons or practice quizzes.
          </p>
        </div>

        {/* Plan Builder Form */}
        <form
          onSubmit={(e) => void handleGenerate(e)}
          className="rounded-xl border border-zinc-800 bg-[#101014]/95 p-3.5 sm:p-5 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">Subject</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value as Subject)}
                className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
              >
                {SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                Exam or Learning Goal
              </label>
              <input
                type="text"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                required
                placeholder="e.g., Prepare for AP Biology Unit 4 Exam"
                className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">Current Level</label>
              <select
                value={currentLevel}
                onChange={(e) => setCurrentLevel(e.target.value)}
                className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                Duration (Days)
              </label>
              <select
                value={daysCount}
                onChange={(e) => setDaysCount(Number(e.target.value))}
                className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
              >
                {[3, 5, 7, 10, 14].map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                Daily Time (min)
              </label>
              <select
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Number(e.target.value))}
                className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
              >
                {[20, 30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m}>
                    {m} min/day
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">Weak Areas</label>
              <input
                type="text"
                value={weakAreas}
                onChange={(e) => setWeakAreas(e.target.value)}
                placeholder="Topics to prioritize..."
                className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-2 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Calendar className="h-4 w-4" />
              )}
              <span>{loading ? 'Building Study Plan...' : 'Build Study Plan'}</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="rounded-lg border border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Saved Plans Selector */}
        {plans.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {plans.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPlanId(p.id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activePlan?.id === p.id
                    ? 'border-red-600 bg-red-600 text-white'
                    : 'border-zinc-800 bg-[#121216] text-zinc-300 hover:text-white'
                }`}
              >
                {p.planTitle}
              </button>
            ))}
          </div>
        )}

        {/* Active Study Plan Details */}
        {activePlan && (
          <section className="space-y-6">
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e12]/95 p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <div className="text-xs font-medium text-red-400">
                    {activePlan.subject} · {activePlan.days.length}-Day Plan
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    {activePlan.planTitle}
                  </h2>
                  <p className="text-sm text-zinc-400 leading-relaxed">{activePlan.summary}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right tabular-nums">
                    <div className="text-xl font-bold text-white">{progressPct}%</div>
                    <div className="text-xs text-zinc-400">
                      {completedTasks} / {totalTasks} tasks done
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeletePlan(activePlan.id)}
                    title="Delete study plan"
                    className="rounded-md border border-zinc-800 bg-[#141418] p-2 text-zinc-400 hover:border-red-700 hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-red-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {activePlan.strategyTips.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                  {activePlan.strategyTips.slice(0, 3).map((tip, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-zinc-800/80 bg-[#141418] p-3 text-xs text-zinc-300 leading-relaxed"
                    >
                      <span className="font-semibold text-red-400">Tip {i + 1}:</span> {tip}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Day-by-Day Roadmap */}
            <div className="space-y-4">
              {activePlan.days.map((day) => (
                <div
                  key={day.dayNumber}
                  className="rounded-xl border border-zinc-800 bg-[#0e0e12]/95 overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-4 border-b border-zinc-800 bg-[#131318] px-5 py-3">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-semibold text-red-400 tabular-nums">
                        Day {String(day.dayNumber).padStart(2, '0')}
                      </span>
                      <h3 className="text-sm font-semibold text-white">{day.theme}</h3>
                    </div>
                    <span className="text-xs text-zinc-400 tabular-nums">
                      ~{day.estimatedMinutes} min
                    </span>
                  </div>

                  <div className="divide-y divide-zinc-800/70">
                    {day.tasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5"
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => onToggleTask(activePlan.id, day.dayNumber, task.id)}
                            aria-label={`Mark ${task.title} complete`}
                            className={`mt-0.5 flex h-7 w-7 sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                              task.completed
                                ? 'border-red-600 bg-red-600 text-white'
                                : 'border-zinc-700 bg-[#16161b] hover:border-red-500'
                            }`}
                          >
                            {task.completed && <Check className="h-4 w-4 sm:h-3.5 sm:w-3.5" />}
                          </button>

                          <div className="space-y-0.5">
                            <div
                              className={`text-sm font-medium ${
                                task.completed ? 'line-through text-zinc-500' : 'text-zinc-100'
                              }`}
                            >
                              {task.title}
                            </div>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {task.description}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 pl-10 sm:pl-0">
                          <button
                            type="button"
                            onClick={() =>
                              onAskTutor(
                                `Teach me this topic from my ${activePlan.subject} study plan step-by-step: ${task.topicPrompt}`,
                                activePlan.subject
                              )
                            }
                            className="inline-flex min-h-[38px] sm:min-h-0 items-center gap-1 rounded-md border border-zinc-800 bg-[#16161b] px-3 py-1.5 sm:px-2.5 text-xs text-zinc-300 hover:border-red-600/50 hover:text-white transition-colors whitespace-nowrap shrink-0"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>Learn</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onLaunchPractice(activePlan.subject, task.topicPrompt)}
                            className="inline-flex min-h-[38px] sm:min-h-0 items-center gap-1 rounded-md border border-red-600/40 bg-red-600/15 px-3 py-1.5 sm:px-2.5 text-xs font-medium text-red-300 hover:bg-red-600 hover:text-white transition-colors whitespace-nowrap shrink-0"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Practice</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {streamingMore && (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-zinc-800/80 bg-[#0e0e12]/80 py-3 text-xs text-zinc-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-red-400" />
                  <span>Loading remaining days...</span>
                </div>
              )}
            </div>
          </section>
        )}

        {plans.length === 0 && !loading && (
          <div className="rounded-xl border border-zinc-800/80 bg-[#0e0e12]/80 p-8 text-center space-y-2">
            <BookOpen className="mx-auto h-7 w-7 text-red-500" />
            <div className="text-sm font-medium text-zinc-200">No study plan generated yet</div>
            <p className="text-xs text-zinc-400">
              Set your exam or topic goal above and click Build Study Plan to create an interactive
              schedule.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

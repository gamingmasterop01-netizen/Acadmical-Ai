import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Loader2,
  MessageSquare,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { PaperFinish, PracticeProblem, PracticeSet, Subject } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { readSseStream } from '../utils/sse';

interface PracticeLabProps {
  paperFinish: PaperFinish;
  initialSubject?: Subject;
  initialTopic?: string;
  onAskTutor: (prompt: string, subject: Subject) => void;
}

const SUBJECT_PRESETS: Record<Subject, string[]> = {
  'All Subjects': ['Critical Reasoning', 'Algebraic Modeling', 'Scientific Method', 'World History'],
  Mathematics: ['Quadratic Equations', 'Calculus Derivatives & Integrals', 'Linear Algebra & Matrices', 'Probability & Combinatorics'],
  Science: ['Stoichiometry & Balancing Equations', 'Newtonian Mechanics & Forces', 'Cellular Respiration & ATP', 'Thermodynamics'],
  History: ['Causes of World War I', 'The Industrial Revolution', 'Constitutional Democracy', 'Cold War Geopolitics'],
  'Computer Science': ['Big-O Time Complexity', 'Dynamic Programming', 'Binary Trees & Graphs', 'Recursion & Backtracking'],
  'Literature & Writing': ['Rhetorical Analysis', 'Thesis & Argument Structure', 'Literary Devices & Theme', 'Academic Grammar'],
};

const DIFFICULTIES = ['Foundational', 'Intermediate', 'Advanced', 'Competition'];

interface AttemptState {
  answer: string;
  checked: boolean;
  isCorrect: boolean;
  feedback?: string;
  showHint: boolean;
  showSolution: boolean;
}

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

export const PracticeLab: React.FC<PracticeLabProps> = ({
  paperFinish,
  initialSubject,
  initialTopic,
  onAskTutor,
}) => {
  const [subject, setSubject] = useState<Subject>(
    initialSubject && initialSubject !== 'All Subjects' ? initialSubject : 'Mathematics'
  );
  const [topic, setTopic] = useState<string>(initialTopic || 'Quadratic Equations');
  const [difficulty, setDifficulty] = useState<string>('Intermediate');
  const [count, setCount] = useState<number>(5);

  const [loading, setLoading] = useState(false);
  const [streamingMore, setStreamingMore] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [practiceSet, setPracticeSet] = useState<PracticeSet | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [attempts, setAttempts] = useState<Record<string, AttemptState>>({});
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (initialSubject && initialSubject !== 'All Subjects') {
      setSubject(initialSubject);
    }
    if (initialTopic) {
      setTopic(initialTopic);
    }
  }, [initialSubject, initialTopic]);

  const handleGenerate = async (customTopic?: string) => {
    const activeTopic = (customTopic ?? topic).trim() || SUBJECT_PRESETS[subject][0];
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setLoading(true);
    setStreamingMore(true);
    setError(null);
    setPracticeSet(null);
    setCurrentIndex(0);
    setAttempts({});

    let receivedCount = 0;

    try {
      const res = await fetch('/api/practice/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          subject,
          topic: activeTopic,
          difficulty,
          count,
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Could not generate practice problems.');
      }

      await readSseStream(res, (event, data) => {
        if (event === 'item' && data.problem && typeof data.problem === 'object') {
          const problem = data.problem as PracticeProblem;
          receivedCount++;
          setPracticeSet((prev) => {
            if (!prev) {
              return {
                setTitle: `${subject}: ${activeTopic}`,
                subject,
                difficulty,
                problems: [problem],
              };
            }
            return {
              ...prev,
              problems: [...prev.problems, problem],
            };
          });
          if (receivedCount === 1) {
            setLoading(false);
          }
        } else if (event === 'done') {
          const finalTitle = typeof data.setTitle === 'string' ? data.setTitle : '';
          if (finalTitle) {
            setPracticeSet((prev) => (prev ? { ...prev, setTitle: finalTitle } : prev));
          }
        } else if (event === 'error') {
          throw new Error(
            typeof data.message === 'string'
              ? data.message
              : 'Could not generate practice problems.'
          );
        }
      });

      if (receivedCount === 0) {
        throw new Error('No practice problems were returned. Please try a different topic.');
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

  const currentProblem = practiceSet?.problems[currentIndex];
  const currentAttempt: AttemptState = currentProblem
    ? attempts[currentProblem.id] ?? {
        answer: '',
        checked: false,
        isCorrect: false,
        showHint: false,
        showSolution: false,
      }
    : {
        answer: '',
        checked: false,
        isCorrect: false,
        showHint: false,
        showSolution: false,
      };

  const updateAttempt = (problemId: string, patch: Partial<AttemptState>) => {
    setAttempts((prev) => ({
      ...prev,
      [problemId]: {
        ...(prev[problemId] ?? {
          answer: '',
          checked: false,
          isCorrect: false,
          showHint: false,
          showSolution: false,
        }),
        ...patch,
      },
    }));
  };

  const handleCheckAnswer = async () => {
    if (!currentProblem || !currentAttempt.answer.trim()) return;

    if (currentProblem.type === 'multiple-choice' && currentProblem.options.length > 0) {
      const isCorrect =
        currentAttempt.answer.trim().toLowerCase() ===
        currentProblem.correctAnswer.trim().toLowerCase();
      updateAttempt(currentProblem.id, {
        checked: true,
        isCorrect,
        showSolution: true,
        feedback: isCorrect
          ? 'Correct! Review the step-by-step verification below.'
          : `Expected answer: ${currentProblem.correctAnswer}`,
      });
      return;
    }

    setGrading(true);
    try {
      const res = await fetch('/api/practice/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: currentProblem.question,
          expectedAnswer: currentProblem.correctAnswer,
          studentAnswer: currentAttempt.answer,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Grading failed.');

      updateAttempt(currentProblem.id, {
        checked: true,
        isCorrect: Boolean(data.isCorrect),
        feedback: data.feedback || data.correctedNote || '',
        showSolution: true,
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGrading(false);
    }
  };

  const checkedCount = practiceSet
    ? practiceSet.problems.filter((p) => attempts[p.id]?.checked).length
    : 0;
  const correctCount = practiceSet
    ? practiceSet.problems.filter((p) => attempts[p.id]?.isCorrect).length
    : 0;

  return (
    <div className={`h-full overflow-y-auto ${paperClass(paperFinish)}`}>
      <div className="mx-auto max-w-5xl px-3.5 py-5 sm:px-8 sm:py-8 space-y-6 sm:space-y-8">
        {/* Header */}
        <div className="space-y-1.5 sm:space-y-2 max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
            Interactive Practice Lab
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Generate tailored problem sets across Math, Science, History, and Coding with instant
            AI grading, progressive hints, and full step-by-step solutions.
          </p>
        </div>

        {/* Generator Control Deck */}
        <section className="rounded-xl border border-zinc-800 bg-[#101014]/95 p-3.5 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">Subject</label>
              <select
                value={subject}
                onChange={(e) => {
                  const nextSubj = e.target.value as Subject;
                  setSubject(nextSubj);
                  setTopic(SUBJECT_PRESETS[nextSubj][0]);
                }}
                className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
              >
                {(Object.keys(SUBJECT_PRESETS) as Subject[])
                  .filter((s) => s !== 'All Subjects')
                  .map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                Topic or Concept
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleGenerate();
                }}
                placeholder="e.g., Integration by Parts, Ideal Gas Law, Treaty of Versailles"
                className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-400">Difficulty</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-2.5 py-2 text-base sm:text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-400">Problems</label>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="min-h-[42px] sm:min-h-0 w-full rounded-md border border-zinc-800 bg-[#16161b] px-2.5 py-2 text-base sm:text-sm text-zinc-100 focus:border-red-600 focus:outline-none"
                >
                  {[3, 5, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} items
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap sm:overflow-visible">
              {SUBJECT_PRESETS[subject].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setTopic(preset);
                    void handleGenerate(preset);
                  }}
                  className={`min-h-[38px] sm:min-h-0 rounded-md border px-2.5 py-1 text-xs transition-colors whitespace-nowrap shrink-0 ${
                    topic === preset
                      ? 'border-red-600/60 bg-red-600/15 text-red-300'
                      : 'border-zinc-800 bg-[#16161b] text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleGenerate()}
              className="w-full sm:w-auto inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-2 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>{loading ? 'Generating Set...' : 'Generate Problems'}</span>
            </button>
          </div>
        </section>

        {error && (
          <div className="rounded-lg border border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Active Practice Problem Stage */}
        {practiceSet && currentProblem && (
          <section className="rounded-xl border border-zinc-800 bg-[#0e0e12]/95 overflow-hidden">
            {/* Progress Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 px-6 py-4 bg-[#121217]">
              <div>
                <h2 className="text-base font-semibold text-white">{practiceSet.setTitle}</h2>
                <p className="text-xs text-zinc-400 tabular-nums">
                  {practiceSet.subject} · {practiceSet.difficulty} · Problem {currentIndex + 1} of{' '}
                  {practiceSet.problems.length}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-zinc-300 tabular-nums">
                <span>
                  Score: <strong className="text-white">{correctCount}</strong> / {checkedCount}{' '}
                  checked
                </span>
                <button
                  type="button"
                  onClick={() => setAttempts({})}
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-white transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Problem Navigator Dots */}
            <div className="flex items-center gap-1.5 border-b border-zinc-800/70 px-4 sm:px-6 py-2.5 bg-[#0b0b0e] overflow-x-auto no-scrollbar">
              {practiceSet.problems.map((p, idx) => {
                const st = attempts[p.id];
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-9 sm:h-7 min-w-[36px] sm:min-w-[28px] rounded px-2 text-xs font-medium tabular-nums transition-colors shrink-0 ${
                      idx === currentIndex
                        ? 'bg-red-600 text-white'
                        : st?.checked
                        ? st.isCorrect
                          ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/60'
                          : 'bg-red-950/60 text-red-300 border border-red-800/60'
                        : 'bg-zinc-900 text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
              {streamingMore && (
                <span className="ml-2 inline-flex items-center gap-1.5 text-xs text-zinc-400 shrink-0">
                  <Loader2 className="h-3 w-3 animate-spin text-red-400" />
                  <span>Loading more...</span>
                </span>
              )}
            </div>

            {/* Question Body */}
            <div className="p-4 sm:p-6 space-y-5 sm:space-y-6">
              <div className="text-xs font-medium text-red-400">{currentProblem.topic}</div>
              <MarkdownRenderer content={currentProblem.question} />

              {/* Answer Input */}
              {currentProblem.type === 'multiple-choice' && currentProblem.options.length > 0 ? (
                <div className="grid grid-cols-1 gap-2.5">
                  {currentProblem.options.map((option, optIdx) => {
                    const selected = currentAttempt.answer === option;
                    const isCorrectOption =
                      currentAttempt.checked &&
                      option.trim().toLowerCase() ===
                        currentProblem.correctAnswer.trim().toLowerCase();
                    const isWrongSelected =
                      currentAttempt.checked && selected && !currentAttempt.isCorrect;

                    return (
                      <button
                        key={`${currentProblem.id}-opt-${optIdx}`}
                        type="button"
                        disabled={currentAttempt.checked}
                        onClick={() => updateAttempt(currentProblem.id, { answer: option })}
                        className={`flex min-h-[48px] items-start gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                          isCorrectOption
                            ? 'border-emerald-600 bg-emerald-950/30 text-emerald-100'
                            : isWrongSelected
                            ? 'border-red-600 bg-red-950/40 text-red-100'
                            : selected
                            ? 'border-red-600 bg-red-600/15 text-white'
                            : 'border-zinc-800 bg-[#141418] text-zinc-200 hover:border-zinc-700'
                        }`}
                      >
                        <span className="mt-0.5 font-mono text-xs text-zinc-400">
                          {String.fromCharCode(65 + optIdx)}.
                        </span>
                        <div className="flex-1 min-w-0">
                          <MarkdownRenderer content={option} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                    Your Answer
                  </label>
                  <textarea
                    rows={3}
                    disabled={currentAttempt.checked}
                    value={currentAttempt.answer}
                    onChange={(e) =>
                      updateAttempt(currentProblem.id, { answer: e.target.value })
                    }
                    placeholder="Write your final answer or step-by-step reasoning..."
                    className="w-full rounded-lg border border-zinc-800 bg-[#141418] p-3 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none disabled:opacity-75"
                  />
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {!currentAttempt.checked && (
                    <button
                      type="button"
                      disabled={!currentAttempt.answer.trim() || grading}
                      onClick={() => void handleCheckAnswer()}
                      className="inline-flex min-h-[42px] sm:min-h-0 items-center gap-2 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                    >
                      {grading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ArrowRight className="h-3.5 w-3.5" />
                      )}
                      <span>{grading ? 'Checking...' : 'Check Answer'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      updateAttempt(currentProblem.id, {
                        showHint: !currentAttempt.showHint,
                      })
                    }
                    className="inline-flex min-h-[42px] sm:min-h-0 items-center gap-1.5 rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>{currentAttempt.showHint ? 'Hide Hint' : 'Show Hint'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateAttempt(currentProblem.id, {
                        showSolution: !currentAttempt.showSolution,
                      })
                    }
                    className="inline-flex min-h-[42px] sm:min-h-0 items-center gap-1.5 rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>
                      {currentAttempt.showSolution ? 'Hide Solution' : 'Reveal Step-by-Step'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onAskTutor(
                      `Help me understand this ${practiceSet.subject} problem step-by-step:\n\n${currentProblem.question}`,
                      practiceSet.subject
                    )
                  }
                  className="inline-flex min-h-[42px] sm:min-h-0 items-center gap-1.5 rounded-md border border-red-600/40 bg-red-600/10 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-600 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Ask Tutor About This</span>
                </button>
              </div>

              {/* Feedback Banner */}
              {currentAttempt.checked && (
                <div
                  className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${
                    currentAttempt.isCorrect
                      ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-100'
                      : 'border-red-700/60 bg-red-950/35 text-red-100'
                  }`}
                >
                  {currentAttempt.isCorrect ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  )}
                  <div className="space-y-1">
                    <div className="font-semibold">
                      {currentAttempt.isCorrect ? 'Correct Answer' : 'Needs Review'}
                    </div>
                    {currentAttempt.feedback && (
                      <div className="text-xs opacity-90">{currentAttempt.feedback}</div>
                    )}
                  </div>
                </div>
              )}

              {/* Hint Box */}
              {currentAttempt.showHint && (
                <div className="rounded-lg border border-zinc-800 bg-[#141418] p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-red-400">Tutor Hint</div>
                  <MarkdownRenderer content={currentProblem.hint} />
                </div>
              )}

              {/* Full Step-by-Step Explanation */}
              {currentAttempt.showSolution && (
                <div className="rounded-lg border border-zinc-800 bg-[#111115] p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                    <span className="text-xs font-semibold text-red-400">
                      Step-by-Step Solution
                    </span>
                    <span className="text-xs text-zinc-400">
                      Answer: <strong className="text-white">{currentProblem.correctAnswer}</strong>
                    </span>
                  </div>
                  <MarkdownRenderer content={currentProblem.stepByStepExplanation} />
                  <div className="border-t border-zinc-800/80 pt-2.5 text-xs text-zinc-300">
                    <strong className="text-white">Key Takeaway:</strong>{' '}
                    {currentProblem.keyTakeaway}
                  </div>
                </div>
              )}

              {/* Prev / Next Footer */}
              <div className="flex items-center justify-between border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-[42px] sm:min-h-0 items-center gap-1.5 rounded-md border border-zinc-800 bg-[#141418] px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-zinc-300 hover:text-white disabled:opacity-40 transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={currentIndex >= practiceSet.problems.length - 1}
                  onClick={() =>
                    setCurrentIndex((i) => Math.min(practiceSet.problems.length - 1, i + 1))
                  }
                  className="inline-flex min-h-[42px] sm:min-h-0 items-center gap-1.5 rounded-md border border-zinc-800 bg-[#141418] px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-zinc-300 hover:text-white disabled:opacity-40 transition-colors"
                >
                  <span>Next Problem</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

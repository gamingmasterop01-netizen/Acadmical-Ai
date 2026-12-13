import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Gamepad2,
  HelpCircle,
  Loader2,
  RotateCcw,
  Sparkles,
  Timer,
  Trophy,
  XCircle,
} from 'lucide-react';
import { PaperFinish } from '../types';
import { readSseStream } from '../utils/sse';

interface FunModeViewProps {
  paperFinish: PaperFinish;
}

type FunGameType = 'trivia-blitz' | 'mystery-clues' | 'riddle-duel';
type FunLanguage = 'english' | 'urdu' | 'hindi';

interface FunItem {
  id: string;
  prompt: string;
  clues: string[];
  options: string[];
  correctAnswer: string;
  funFact: string;
}

const FUN_CATEGORIES = [
  'Science & Space',
  'Math Paradoxes',
  'Weird History',
  'Tech & Gaming',
  'All Fun Mix',
];

const FUN_LANGUAGES: Array<{ id: FunLanguage; label: string }> = [
  { id: 'urdu', label: 'اردو · Urdu' },
  { id: 'english', label: 'English' },
  { id: 'hindi', label: 'हिन्दी · Hindi' },
];

const HIGH_SCORE_KEY = 'redink_fun_highscore_v1';
const FUN_LANGUAGE_KEY = 'redink_fun_language_v1';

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

export const FunModeView: React.FC<FunModeViewProps> = ({ paperFinish }) => {
  const [gameType, setGameType] = useState<FunGameType>('trivia-blitz');
  const [category, setCategory] = useState<string>('Science & Space');
  const [language, setLanguage] = useState<FunLanguage>(() => {
    try {
      const saved = localStorage.getItem(FUN_LANGUAGE_KEY);
      if (saved === 'urdu' || saved === 'hindi' || saved === 'english') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'english';
  });
  const [loading, setLoading] = useState(false);
  const [streamingMore, setStreamingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const [roundTitle, setRoundTitle] = useState<string>('');
  const [items, setItems] = useState<FunItem[]>([]);
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [revealedClues, setRevealedClues] = useState(1);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(HIGH_SCORE_KEY) || 0) || 0;
    } catch {
      return 0;
    }
  });
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [finished, setFinished] = useState(false);

  const currentItem = items[index];
  const isPlaying = items.length > 0 && !finished;

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isPlaying || gameType !== 'trivia-blitz') return;
    if (secondsLeft <= 0) {
      setFinished(true);
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying, gameType, secondsLeft]);

  useEffect(() => {
    if (score > bestScore) {
      setBestScore(score);
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(score));
      } catch {
        // Ignore storage errors
      }
    }
  }, [score, bestScore]);

  useEffect(() => {
    try {
      localStorage.setItem(FUN_LANGUAGE_KEY, language);
    } catch {
      // Ignore storage errors
    }
  }, [language]);

  const startNewGame = async (
    overrideGame?: FunGameType,
    overrideCategory?: string,
    overrideLanguage?: FunLanguage
  ) => {
    const activeGame = overrideGame ?? gameType;
    const activeCategory = overrideCategory ?? category;
    const activeLanguage = overrideLanguage ?? language;

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setLoading(true);
    setStreamingMore(true);
    setError(null);
    setItems([]);
    setRoundTitle(activeCategory);
    setFinished(false);
    setIndex(0);
    setSelectedOption(null);
    setRevealedClues(1);
    setScore(0);
    setStreak(0);
    setSecondsLeft(60);

    let receivedCount = 0;

    try {
      const res = await fetch('/api/fun/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          game: activeGame,
          category: activeCategory,
          language: activeLanguage,
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Could not start game.');
      }

      await readSseStream(res, (event, data) => {
        if (event === 'item' && data.item && typeof data.item === 'object') {
          const item = data.item as FunItem;
          receivedCount++;
          setItems((prev) => [...prev, item]);
          if (receivedCount === 1) {
            setLoading(false);
          }
        } else if (event === 'done') {
          if (typeof data.title === 'string' && data.title.trim()) {
            setRoundTitle(data.title);
          }
        } else if (event === 'error') {
          throw new Error(
            typeof data.message === 'string' ? data.message : 'Could not start game.'
          );
        }
      });

      if (receivedCount === 0) {
        throw new Error('No game questions returned. Try again.');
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

  const handlePickOption = (option: string) => {
    if (!currentItem || selectedOption !== null) return;
    setSelectedOption(option);

    const isCorrect =
      option.trim().toLowerCase() === currentItem.correctAnswer.trim().toLowerCase();

    if (isCorrect) {
      const nextStreak = streak + 1;
      const multiplier = Math.min(3, nextStreak);
      const basePoints =
        gameType === 'mystery-clues' ? Math.max(10, 50 - revealedClues * 10) : 20;
      setStreak(nextStreak);
      setScore((prev) => prev + basePoints * multiplier);
    } else {
      setStreak(0);
    }
  };

  const handleNext = () => {
    if (index >= items.length - 1) {
      setFinished(true);
      return;
    }
    setIndex((i) => i + 1);
    setSelectedOption(null);
    setRevealedClues(1);
  };

  return (
    <div className={`h-full overflow-y-auto ${paperClass(paperFinish)}`}>
      <div className="mx-auto max-w-4xl px-3.5 py-5 sm:px-8 sm:py-8 space-y-5 sm:space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4">
          <div className="space-y-1.5 sm:space-y-2 max-w-xl">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
              Brain Arcade
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Take a quick study break with fast trivia blitzes, progressive mystery clues, and
              clever riddles on black &amp; red live paper.
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs text-zinc-300 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="h-4 w-4 text-red-400" />
              <span>
                Best Score: <strong className="text-white">{bestScore}</strong>
              </span>
            </span>
          </div>
        </div>

        {/* Game Controls */}
        <section className="rounded-xl border border-zinc-800 bg-[#101014]/95 p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full sm:w-auto items-center gap-1 rounded-lg bg-[#16161b] p-1 border border-zinc-800 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'trivia-blitz', label: 'Trivia Blitz' },
                  { id: 'mystery-clues', label: 'Mystery Clues' },
                  { id: 'riddle-duel', label: 'Riddle Duel' },
                ] as Array<{ id: FunGameType; label: string }>
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGameType(g.id)}
                  className={`flex-1 sm:flex-initial min-h-[38px] sm:min-h-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    gameType === g.id
                      ? 'bg-red-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void startNewGame()}
              className="w-full sm:w-auto inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-2 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Gamepad2 className="h-4 w-4" />
              )}
              <span>{loading ? 'Loading Game...' : items.length ? 'New Round' : 'Start Game'}</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap sm:overflow-visible">
              {FUN_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[38px] sm:min-h-0 rounded-md border px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                    category === cat
                      ? 'border-red-600/60 bg-red-600/15 text-red-300'
                      : 'border-zinc-800 bg-[#16161b] text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div
              className="flex w-full sm:w-auto items-center gap-1 rounded-lg bg-[#16161b] p-1 border border-zinc-800"
              title="Select game language (Urdu, English, Hindi)"
            >
              {FUN_LANGUAGES.map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setLanguage(lang.id)}
                  className={`flex-1 sm:flex-initial min-h-[36px] sm:min-h-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    language === lang.id
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-lg border border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Active Game Stage */}
        {isPlaying && currentItem && (
          <section className="rounded-xl border border-zinc-800 bg-[#0d0d11]/95 overflow-hidden">
            {/* Live Score & Timer Strip */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 bg-[#131318] px-6 py-3.5 text-xs tabular-nums">
              <div className="font-semibold text-white">
                {roundTitle} · Question {index + 1} of {items.length}
              </div>

              <div className="flex items-center gap-5">
                {gameType === 'trivia-blitz' && (
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      secondsLeft <= 12 ? 'text-red-400' : 'text-zinc-200'
                    }`}
                  >
                    <Timer className="h-3.5 w-3.5" />
                    <span>{secondsLeft}s</span>
                  </span>
                )}

                <span className="inline-flex items-center gap-1 text-zinc-200">
                  <Flame className="h-3.5 w-3.5 text-red-400" />
                  <span>Streak {streak}x</span>
                </span>

                <span className="font-semibold text-white">Score: {score}</span>
              </div>
            </div>

            <div
              dir={language === 'urdu' ? 'rtl' : 'ltr'}
              className="p-6 space-y-5"
            >
              <h2 className="font-display text-xl font-semibold text-white leading-snug">
                {currentItem.prompt}
              </h2>

              {/* Clues / Hints */}
              {currentItem.clues && currentItem.clues.length > 0 && (
                <div className="space-y-2">
                  {gameType === 'mystery-clues' ? (
                    <>
                      <div className="space-y-2">
                        {currentItem.clues.slice(0, revealedClues).map((clue, cIdx) => (
                          <div
                            key={cIdx}
                            className="rounded-lg border border-zinc-800 bg-[#141419] px-4 py-2.5 text-sm text-zinc-200"
                          >
                            <span className="font-mono text-xs text-red-400 me-2">
                              Clue {cIdx + 1}:
                            </span>
                            {clue}
                          </div>
                        ))}
                      </div>
                      {selectedOption === null && revealedClues < currentItem.clues.length && (
                        <button
                          type="button"
                          onClick={() => setRevealedClues((c) => c + 1)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-[#16161b] px-3 py-1.5 text-xs text-zinc-300 hover:border-red-600/50 hover:text-white transition-colors"
                        >
                          <HelpCircle className="h-3.5 w-3.5 text-red-400" />
                          <span>
                            Reveal Clue {revealedClues + 1} (Next clue lowers bonus)
                          </span>
                        </button>
                      )}
                    </>
                  ) : (
                    selectedOption === null && (
                      <div>
                        {revealedClues > 1 ? (
                          <div className="rounded-lg border border-zinc-800 bg-[#141419] px-4 py-2.5 text-xs text-zinc-300">
                            <span className="font-semibold text-red-400 me-1.5">Hint:</span>
                            {currentItem.clues[0]}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setRevealedClues(2)}
                            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-red-300 transition-colors"
                          >
                            <HelpCircle className="h-3.5 w-3.5" />
                            <span>Need a hint?</span>
                          </button>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}

              {/* Answer Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {currentItem.options.map((opt, oIdx) => {
                  const isPicked = selectedOption === opt;
                  const isCorrectOpt =
                    selectedOption !== null &&
                    opt.trim().toLowerCase() === currentItem.correctAnswer.trim().toLowerCase();
                  const isWrongPicked = selectedOption !== null && isPicked && !isCorrectOpt;

                  return (
                    <button
                      key={`${currentItem.id}-opt-${oIdx}`}
                      type="button"
                      disabled={selectedOption !== null}
                      onClick={() => handlePickOption(opt)}
                      className={`flex min-h-[48px] items-center gap-3 rounded-lg border px-4 py-3 text-start text-sm transition-colors ${
                        isCorrectOpt
                          ? 'border-emerald-600 bg-emerald-950/35 text-emerald-100'
                          : isWrongPicked
                          ? 'border-red-600 bg-red-950/40 text-red-100'
                          : 'border-zinc-800 bg-[#141419] text-zinc-100 hover:border-red-600/60'
                      }`}
                    >
                      <span className="font-mono text-xs text-zinc-500">
                        {String.fromCharCode(65 + oIdx)}.
                      </span>
                      <span className="flex-1">{opt}</span>
                    </button>
                  );
                })}
              </div>

              {/* Feedback & Fun Fact */}
              {selectedOption !== null && (
                <div className="space-y-4 pt-1">
                  <div
                    className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${
                      selectedOption.trim().toLowerCase() ===
                      currentItem.correctAnswer.trim().toLowerCase()
                        ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-100'
                        : 'border-red-700/60 bg-red-950/35 text-red-100'
                    }`}
                  >
                    {selectedOption.trim().toLowerCase() ===
                    currentItem.correctAnswer.trim().toLowerCase() ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    )}
                    <div className="space-y-1">
                      <div className="font-semibold">
                        {selectedOption.trim().toLowerCase() ===
                        currentItem.correctAnswer.trim().toLowerCase()
                          ? 'Spot on!'
                          : `Answer: ${currentItem.correctAnswer}`}
                      </div>
                      <p className="text-xs opacity-90 leading-relaxed">{currentItem.funFact}</p>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={index >= items.length - 1 && streamingMore}
                      onClick={handleNext}
                      className="w-full sm:w-auto inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60 transition-colors"
                    >
                      {index >= items.length - 1 && streamingMore ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Loading Next...</span>
                        </>
                      ) : (
                        <span>{index >= items.length - 1 ? 'Finish Round' : 'Next Challenge'}</span>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Finished Summary */}
        {finished && (
          <section className="rounded-xl border border-zinc-800 bg-[#0d0d11]/95 p-6 sm:p-8 text-center space-y-4">
            <Trophy className="mx-auto h-9 w-9 text-red-500" />
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-bold text-white">Round Complete</h2>
              <p className="text-sm text-zinc-400 tabular-nums">
                Final Score: <strong className="text-white">{score}</strong> · Best Score:{' '}
                <strong className="text-red-400">{bestScore}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void startNewGame()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-red-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-red-500 transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Play Again</span>
            </button>
          </section>
        )}

        {/* Streaming Question #1 Skeleton */}
        {loading && items.length === 0 && (
          <section className="rounded-xl border border-zinc-800 bg-[#0d0d11]/95 overflow-hidden">
            <div className="flex items-center justify-between border-b border-zinc-800 bg-[#131318] px-6 py-3.5 text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-white">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-red-500" />
                <span>Preparing {category}...</span>
              </span>
              <span className="text-zinc-400">Opening Question 1</span>
            </div>
            <div className="p-6 space-y-5 animate-pulse">
              <div className="h-6 w-3/4 rounded bg-zinc-800/80" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="h-11 rounded-lg border border-zinc-800 bg-[#141419]" />
                <div className="h-11 rounded-lg border border-zinc-800 bg-[#141419]" />
                <div className="h-11 rounded-lg border border-zinc-800 bg-[#141419]" />
                <div className="h-11 rounded-lg border border-zinc-800 bg-[#141419]" />
              </div>
            </div>
          </section>
        )}

        {/* Idle Welcome */}
        {items.length === 0 && !loading && !finished && (
          <section className="rounded-xl border border-zinc-800/80 bg-[#0e0e12]/80 p-8 text-center space-y-3">
            <Sparkles className="mx-auto h-7 w-7 text-red-500" />
            <div className="text-sm font-medium text-zinc-200">
              Pick a game mode &amp; theme above to start playing
            </div>
            <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
              Build streak multipliers in 60-second Trivia Blitz, crack 4-clue Mystery Guesses, or
              solve clever brainteasers in Riddle Duel.
            </p>
          </section>
        )}
      </div>
    </div>
  );
};

import { Suspense, lazy, useEffect, useState } from 'react';
import {
  Calendar,
  Gamepad2,
  Loader2,
  MessageSquare,
  PenTool,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  ArtifactDocument,
  ChatSession,
  ImageAttachment,
  PaperFinish,
  StudyPlan,
  Subject,
  VoiceType,
  WorkspaceTab,
} from './types';
import { TutorWorkspace } from './components/TutorWorkspace';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

const ArtifactPanel = lazy(() =>
  import('./components/ArtifactPanel').then((m) => ({ default: m.ArtifactPanel }))
);
const PracticeLab = lazy(() =>
  import('./components/PracticeLab').then((m) => ({ default: m.PracticeLab }))
);
const StudyPlanView = lazy(() =>
  import('./components/StudyPlanView').then((m) => ({ default: m.StudyPlanView }))
);
const LivePaperBoard = lazy(() =>
  import('./components/LivePaperBoard').then((m) => ({ default: m.LivePaperBoard }))
);
const FunModeView = lazy(() =>
  import('./components/FunModeView').then((m) => ({ default: m.FunModeView }))
);

const TabLoadingFallback = () => (
  <div className="flex h-full w-full items-center justify-center bg-[#09090b] text-xs text-zinc-400">
    <Loader2 className="mr-2 h-4 w-4 animate-spin text-red-500" />
    <span>Opening workspace...</span>
  </div>
);

const SESSIONS_STORAGE_KEY = 'redink_tutor_sessions_v1';
const PLANS_STORAGE_KEY = 'redink_tutor_plans_v1';
const PAPER_STORAGE_KEY = 'redink_tutor_paper_v1';
const VOICE_STORAGE_KEY = 'redink_tutor_voice_v1';

function createEmptySession(subject: Subject = 'All Subjects'): ChatSession {
  return {
    id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Study Session',
    subject,
    mode: 'step-by-step',
    speed: 'instant',
    messages: [],
    updatedAt: Date.now(),
  };
}

export default function App() {
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    try {
      const saved = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [createEmptySession()];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => sessions[0].id);

  const [studyPlans, setStudyPlans] = useState<StudyPlan[]>(() => {
    try {
      const saved = localStorage.getItem(PLANS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const [paperFinish, setPaperFinish] = useState<PaperFinish>(() => {
    try {
      const saved = localStorage.getItem(PAPER_STORAGE_KEY);
      if (saved === 'grid' || saved === 'ruled' || saved === 'dots' || saved === 'obsidian') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'grid';
  });

  const [voiceType, setVoiceType] = useState<VoiceType>(() => {
    try {
      const saved = localStorage.getItem(VOICE_STORAGE_KEY);
      if (saved === 'ai' || saved === 'boy' || saved === 'girl') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'ai';
  });

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('tutor');
  const [activeArtifact, setActiveArtifact] = useState<ArtifactDocument | null>(null);
  const [practicePrefill, setPracticePrefill] = useState<{
    subject: Subject;
    topic: string;
  } | null>(null);

  const [pendingPrompt, setPendingPrompt] = useState<{
    id: string;
    text: string;
    subject?: Subject;
    images?: ImageAttachment[];
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions.slice(0, 30)));
    } catch {
      // Ignore quota errors
    }
  }, [sessions]);

  useEffect(() => {
    try {
      localStorage.setItem(PLANS_STORAGE_KEY, JSON.stringify(studyPlans));
    } catch {
      // Ignore quota errors
    }
  }, [studyPlans]);

  useEffect(() => {
    try {
      localStorage.setItem(PAPER_STORAGE_KEY, paperFinish);
    } catch {
      // Ignore storage errors
    }
  }, [paperFinish]);

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_STORAGE_KEY, voiceType);
    } catch {
      // Ignore storage errors
    }
  }, [voiceType]);

  const handleNewSession = (subject: Subject = 'All Subjects') => {
    const fresh = createEmptySession(subject);
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setActiveTab('tutor');
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptySession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (activeSessionId === id) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleClearAllSessions = () => {
    const fresh = createEmptySession();
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
    setActiveArtifact(null);
  };

  const handleUpdateSession = (updated: ChatSession) => {
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleAskTutorFromElsewhere = (
    prompt: string,
    subject: Subject = 'All Subjects',
    images?: ImageAttachment[]
  ) => {
    const fresh = createEmptySession(subject);
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setPendingPrompt({
      id: `pending-${Date.now()}`,
      text: prompt,
      subject,
      images,
    });
    setActiveTab('tutor');
  };

  const handleLaunchPractice = (subject: Subject, topic: string) => {
    setPracticePrefill({ subject, topic });
    setActiveTab('practice');
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('./components/FunModeView');
      void import('./components/PracticeLab');
      void import('./components/StudyPlanView');
      void import('./components/LivePaperBoard');
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const handleSavePlan = (plan: StudyPlan) => {
    setStudyPlans((prev) =>
      prev.some((p) => p.id === plan.id)
        ? prev.map((p) => (p.id === plan.id ? plan : p))
        : [plan, ...prev]
    );
  };

  const handleToggleTask = (planId: string, dayNumber: number, taskId: string) => {
    setStudyPlans((prev) =>
      prev.map((plan) => {
        if (plan.id !== planId) return plan;
        return {
          ...plan,
          days: plan.days.map((day) => {
            if (day.dayNumber !== dayNumber) return day;
            return {
              ...day,
              tasks: day.tasks.map((task) =>
                task.id === taskId ? { ...task, completed: !task.completed } : task
              ),
            };
          }),
        };
      })
    );
  };

  const handleDeletePlan = (planId: string) => {
    setStudyPlans((prev) => prev.filter((p) => p.id !== planId));
  };

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    mobileLabel: string;
    icon: typeof MessageSquare;
  }> = [
    { id: 'tutor', label: 'Tutor Chat', mobileLabel: 'Tutor', icon: MessageSquare },
    { id: 'practice', label: 'Practice Lab', mobileLabel: 'Practice', icon: Sparkles },
    { id: 'study-plan', label: 'Study Plan', mobileLabel: 'Plan', icon: Calendar },
    { id: 'live-paper', label: 'Live Paper', mobileLabel: 'Paper', icon: PenTool },
    { id: 'fun', label: 'Fun Mode', mobileLabel: 'Fun', icon: Gamepad2 },
  ];

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#09090b] text-zinc-100">
      {/* Slim Mobile Top Bar (< md) */}
      <header className="flex md:hidden h-12 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-[#09090b] px-3.5 pt-[env(safe-area-inset-top)]">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('tutor');
          }}
          className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          RedInk Tutor
        </a>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => handleNewSession()}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </button>
        </div>
      </header>

      {/* Desktop Three-Zone Top Bar Contract (>= md) */}
      <header className="hidden md:flex h-14 shrink-0 items-center justify-between gap-6 border-b border-zinc-800 bg-[#09090b] px-5">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('tutor');
          }}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          RedInk Tutor
        </a>

        <nav className="flex items-center gap-6 overflow-x-auto no-scrollbar">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <span>{item.label}</span>
              {activeTab === item.id && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-red-600" />
              )}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => handleNewSession()}
            className="rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0"
          >
            New Session
          </button>
        </div>
      </header>

      {/* Main Workspace Stage */}
      <main className="flex flex-1 min-h-0 overflow-hidden">
        <div className="flex-1 min-w-0 h-full overflow-hidden">
          {activeTab === 'tutor' && (
            <TutorWorkspace
              sessions={sessions}
              activeSessionId={activeSessionId}
              onSelectSession={setActiveSessionId}
              onNewSession={handleNewSession}
              onDeleteSession={handleDeleteSession}
              onClearAllSessions={handleClearAllSessions}
              onUpdateSession={handleUpdateSession}
              paperFinish={paperFinish}
              onChangePaperFinish={setPaperFinish}
              voiceType={voiceType}
              onChangeVoiceType={setVoiceType}
              onOpenArtifact={(artifact) => setActiveArtifact(artifact)}
              onLaunchPractice={handleLaunchPractice}
              pendingPrompt={pendingPrompt}
              onConsumePendingPrompt={() => setPendingPrompt(null)}
            />
          )}

          <Suspense fallback={<TabLoadingFallback />}>
            {activeTab === 'practice' && (
              <PracticeLab
                paperFinish={paperFinish}
                initialSubject={practicePrefill?.subject}
                initialTopic={practicePrefill?.topic}
                onAskTutor={(prompt, subj) => handleAskTutorFromElsewhere(prompt, subj)}
              />
            )}

            {activeTab === 'study-plan' && (
              <StudyPlanView
                paperFinish={paperFinish}
                plans={studyPlans}
                onSavePlan={handleSavePlan}
                onToggleTask={handleToggleTask}
                onDeletePlan={handleDeletePlan}
                onAskTutor={(prompt, subj) => handleAskTutorFromElsewhere(prompt, subj)}
                onLaunchPractice={handleLaunchPractice}
              />
            )}

            {activeTab === 'live-paper' && (
              <LivePaperBoard
                paperFinish={paperFinish}
                onChangePaperFinish={setPaperFinish}
                onSolveFromPaper={(prompt, image, subj) =>
                  handleAskTutorFromElsewhere(prompt, subj, [image])
                }
              />
            )}

            {activeTab === 'fun' && <FunModeView paperFinish={paperFinish} />}
          </Suspense>
        </div>

        {/* Claude-Style Side-by-Side Study Canvas / Artifact Split Pane */}
        {activeTab === 'tutor' && activeArtifact && (
          <div className="fixed inset-0 z-40 lg:static lg:inset-auto lg:w-[42%] lg:max-w-[600px] lg:min-w-[360px] h-full shrink-0 bg-[#0d0d10]">
            <Suspense fallback={<TabLoadingFallback />}>
              <ArtifactPanel
                artifact={activeArtifact}
                onUpdate={(content) =>
                  setActiveArtifact((prev) =>
                    prev ? { ...prev, content, updatedAt: Date.now() } : null
                  )
                }
                onPracticeFromArtifact={(title) =>
                  handleLaunchPractice(activeArtifact.subject, title)
                }
                onClose={() => setActiveArtifact(null)}
              />
            </Suspense>
          </div>
        )}
      </main>

      {/* Mobile Thumb-Zone Bottom Navigation (< md) */}
      <nav
        aria-label="Primary mobile navigation"
        className="flex md:hidden shrink-0 items-stretch border-t border-zinc-800 bg-[#09090b]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-1 min-h-[52px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors ${
                isActive ? 'text-white' : 'text-zinc-400 active:text-zinc-200'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 h-0.5 w-8 rounded-b-full bg-red-600" />
              )}
              <Icon className={`h-4 w-4 ${isActive ? 'text-red-400' : 'text-zinc-400'}`} />
              <span className="truncate">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}

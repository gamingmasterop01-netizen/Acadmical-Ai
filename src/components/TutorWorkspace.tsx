import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  Mic,
  MicOff,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  ArtifactDocument,
  ChatMessage,
  ChatSession,
  ImageAttachment,
  PaperFinish,
  SpeedMode,
  Subject,
  TutorMode,
  VoiceType,
} from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface TutorWorkspaceProps {
  sessions: ChatSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewSession: (subject?: Subject) => void;
  onDeleteSession: (id: string) => void;
  onClearAllSessions: () => void;
  onUpdateSession: (session: ChatSession) => void;
  paperFinish: PaperFinish;
  onChangePaperFinish: (finish: PaperFinish) => void;
  voiceType: VoiceType;
  onChangeVoiceType: (voice: VoiceType) => void;
  onOpenArtifact: (artifact: ArtifactDocument) => void;
  onLaunchPractice: (subject: Subject, topic: string) => void;
  pendingPrompt?: {
    id: string;
    text: string;
    subject?: Subject;
    images?: ImageAttachment[];
  } | null;
  onConsumePendingPrompt: () => void;
}

const SUBJECTS: Subject[] = [
  'All Subjects',
  'Mathematics',
  'Science',
  'History',
  'Computer Science',
  'Literature & Writing',
];

const MODES: Array<{ id: TutorMode; label: string }> = [
  { id: 'step-by-step', label: 'Step-by-Step' },
  { id: 'socratic', label: 'Socratic' },
  { id: 'concept', label: 'Concept' },
  { id: 'exam-prep', label: 'Exam Prep' },
  { id: 'artifact', label: 'Canvas Doc' },
];

const SPEEDS: Array<{ id: SpeedMode; label: string; hint: string }> = [
  { id: 'instant', label: 'Instant', hint: 'Fastest response' },
  { id: 'balanced', label: 'Balanced', hint: 'Speed + reasoning' },
  { id: 'deep', label: 'Deep', hint: 'Full derivation' },
];

const STARTER_CARDS: Array<{
  subject: Subject;
  title: string;
  prompt: string;
}> = [
  {
    subject: 'Mathematics',
    title: 'Solve & graph a calculus integral',
    prompt:
      'Solve the definite integral $\\int_0^2 x e^{x^2}\\,dx$ step-by-step using u-substitution, and verify the result.',
  },
  {
    subject: 'Science',
    title: 'Balance redox & stoichiometry',
    prompt:
      'Explain how to balance the redox reaction $\\text{MnO}_4^- + \\text{Fe}^{2+} \\rightarrow \\text{Mn}^{2+} + \\text{Fe}^{3+}$ in acidic solution step-by-step.',
  },
  {
    subject: 'History',
    title: 'Analyze historical cause & effect',
    prompt:
      'Compare the primary economic and political causes of the Industrial Revolution in Britain versus continental Europe, and organize a study summary.',
  },
  {
    subject: 'Computer Science',
    title: 'Master dynamic programming',
    prompt:
      'Explain how to turn a recursive Fibonacci or Knapsack solution into bottom-up dynamic programming with time and space complexity analysis.',
  },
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

export const TutorWorkspace: React.FC<TutorWorkspaceProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onClearAllSessions,
  onUpdateSession,
  paperFinish,
  onChangePaperFinish,
  voiceType,
  onChangeVoiceType,
  onOpenArtifact,
  onLaunchPractice,
  pendingPrompt,
  onConsumePendingPrompt,
}) => {
  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [input, setInput] = useState('');
  const [attachedImages, setAttachedImages] = useState<ImageAttachment[]>([]);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [voiceAutoSpeak, setVoiceAutoSpeak] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingSpeechMsgId, setLoadingSpeechMsgId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const voiceTypeRef = useRef<VoiceType>(voiceType);
  voiceTypeRef.current = voiceType;

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.subject.toLowerCase().includes(q) ||
        s.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [sessions, searchQuery]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, isStreaming]);

  const stopSpeaking = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    setLoadingSpeechMsgId(null);
  };

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const speakAnswer = async (msgId: string, text: string) => {
    if (!text.trim()) return;
    if (speakingMsgId === msgId) {
      stopSpeaking();
      return;
    }

    stopSpeaking();
    setLoadingSpeechMsgId(msgId);

    try {
      const activeVoice = voiceTypeRef.current;
      const res = await fetch('/api/audio/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voiceType: activeVoice }),
      });
      const data = await res.json();
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Speech synthesis unavailable.');
      }

      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      audioPlayerRef.current = audio;
      setLoadingSpeechMsgId(null);
      setSpeakingMsgId(msgId);
      audio.onended = () => {
        setSpeakingMsgId(null);
        audioPlayerRef.current = null;
      };
      audio.onerror = () => {
        setSpeakingMsgId(null);
        audioPlayerRef.current = null;
      };
      await audio.play();
    } catch {
      setLoadingSpeechMsgId(null);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const activeVoice = voiceTypeRef.current;
        const plain = text.replace(/[#*_`>$]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1200);
        const utter = new SpeechSynthesisUtterance(plain);
        utter.pitch = activeVoice === 'girl' ? 1.12 : activeVoice === 'boy' ? 0.92 : 1.0;
        utter.onend = () => setSpeakingMsgId(null);
        utter.onerror = () => setSpeakingMsgId(null);
        setSpeakingMsgId(msgId);
        window.speechSynthesis.speak(utter);
      }
    }
  };

  const sendMessage = async (
    overrideText?: string,
    overrideImages?: ImageAttachment[],
    overrideSubject?: Subject,
    speakWhenDone = false
  ) => {
    if (!activeSession || isStreaming) return;
    const text = (overrideText ?? input).trim();
    const imagesToSend = overrideImages ?? attachedImages;
    if (!text && imagesToSend.length === 0) return;

    const subjectToUse = overrideSubject ?? activeSession.subject;
    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      content: text || 'Please solve the problem shown in the attached image step-by-step.',
      images: imagesToSend.length > 0 ? imagesToSend : undefined,
      createdAt: Date.now(),
    };

    const assistantMsgId = `msg-${Date.now()}-a`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      speed: activeSession.speed,
      mode: activeSession.mode,
      createdAt: Date.now(),
    };

    const isFirstUserMsg = activeSession.messages.length === 0;
    const derivedTitle = isFirstUserMsg
      ? (text || 'Image Question').replace(/\s+/g, ' ').slice(0, 48)
      : activeSession.title;

    const updatedWithUser: ChatSession = {
      ...activeSession,
      subject: subjectToUse,
      title: derivedTitle,
      messages: [...activeSession.messages, userMsg, placeholderAssistant],
      updatedAt: Date.now(),
    };

    onUpdateSession(updatedWithUser);
    if (!overrideText) {
      setInput('');
      setAttachedImages([]);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }

    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    let accumulatedText = '';
    let firstTokenMs: number | null = null;
    let elapsedMs: number | null = null;
    let collectedSources: Array<{ uri: string; title: string }> = [];
    let streamError: string | undefined;
    let rafId: number | null = null;

    const commitAssistant = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      onUpdateSession({
        ...updatedWithUser,
        messages: updatedWithUser.messages.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: accumulatedText,
                firstTokenMs,
                elapsedMs,
                sources: collectedSources.length > 0 ? collectedSources : undefined,
                error: streamError,
              }
            : m
        ),
        updatedAt: Date.now(),
      });
    };

    const scheduleTokenCommit = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        commitAssistant();
      });
    };

    try {
      const historyPayload = [...activeSession.messages, userMsg].map((m) => ({
        role: m.role,
        content: m.content,
        images: m.images?.map((img) => ({ mimeType: img.mimeType, data: img.data })),
      }));

      const res = await fetch('/api/tutor/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyPayload,
          subject: subjectToUse,
          mode: activeSession.mode,
          speed: activeSession.speed,
          useWebSearch,
          artifactRequest: activeSession.mode === 'artifact',
        }),
      });

      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed with status ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (eventName === 'meta') {
            firstTokenMs = payload.firstTokenMs ?? null;
          } else if (eventName === 'token') {
            accumulatedText += payload.text ?? '';
            scheduleTokenCommit();
          } else if (eventName === 'sources') {
            collectedSources = Array.isArray(payload.sources) ? payload.sources : [];
            commitAssistant();
          } else if (eventName === 'done') {
            elapsedMs = payload.elapsedMs ?? null;
            if (payload.firstTokenMs != null) firstTokenMs = payload.firstTokenMs;
            if (!accumulatedText && !streamError) {
              streamError = 'No answer text was returned. Please try again.';
            }
            commitAssistant();
          } else if (eventName === 'error') {
            streamError = payload.message || 'Stream error occurred.';
            commitAssistant();
          }
        }
      }

      if (!accumulatedText && !streamError) {
        streamError = 'Connection closed before receiving an answer. Please try again.';
        commitAssistant();
      } else if (accumulatedText && !streamError && (speakWhenDone || voiceAutoSpeak)) {
        void speakAnswer(assistantMsgId, accumulatedText);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        streamError = (err as Error).message || 'Failed to connect to AI tutor.';
        commitAssistant();
      }
    } finally {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const toggleVoiceRecording = async () => {
    setVoiceError(null);

    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      stopSpeaking();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = chosenType
        ? new MediaRecorder(stream, { mimeType: chosenType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size === 0) return;

        setIsTranscribing(true);
        const reader = new FileReader();
        reader.onloadend = async () => {
          try {
            const base64Audio = typeof reader.result === 'string' ? reader.result : '';
            const res = await fetch('/api/audio/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                audioData: base64Audio,
                mimeType: blob.type || 'audio/webm',
              }),
            });
            const data = await res.json();
            if (!res.ok) {
              throw new Error(data.error || 'Could not transcribe audio.');
            }
            const spokenText = (data.text || '').trim();
            if (!spokenText) {
              setVoiceError('No speech detected. Try speaking closer to your microphone.');
              return;
            }
            void sendMessage(spokenText, undefined, undefined, true);
          } catch (err) {
            setVoiceError((err as Error).message || 'Transcription failed.');
          } finally {
            setIsTranscribing(false);
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setRecordingSeconds(0);
      setIsRecording(true);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setVoiceError('Microphone permission denied or unavailable.');
      setIsRecording(false);
    }
  };

  useEffect(() => {
    if (pendingPrompt && activeSession && !isStreaming) {
      const { text, images, subject } = pendingPrompt;
      onConsumePendingPrompt();
      void sendMessage(text, images, subject);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt, activeSession?.id]);

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleRegenerate = (assistantMsgIndex: number) => {
    if (!activeSession || isStreaming) return;
    const precedingUserMsg = [...activeSession.messages]
      .slice(0, assistantMsgIndex)
      .reverse()
      .find((m) => m.role === 'user');
    if (!precedingUserMsg) return;

    const trimmedMessages = activeSession.messages.slice(0, assistantMsgIndex - 1);
    onUpdateSession({
      ...activeSession,
      messages: trimmedMessages,
    });

    setTimeout(() => {
      void sendMessage(precedingUserMsg.content, precedingUserMsg.images);
    }, 30);
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files) return;
    Array.from(files)
      .slice(0, 4 - attachedImages.length)
      .forEach((file) => {
        if (!file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setAttachedImages((prev) => [
              ...prev.slice(0, 3),
              {
                id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: file.name,
                mimeType: file.type,
                data: reader.result as string,
              },
            ]);
          }
        };
        reader.readAsDataURL(file);
      });
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      const dt = new DataTransfer();
      imageFiles.forEach((f) => dt.items.add(f));
      handleFilesSelected(dt.files);
    }
  };

  const handleCopyMessage = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const openMessageAsCanvas = (msg: ChatMessage) => {
    onOpenArtifact({
      id: `canvas-${msg.id}`,
      title: activeSession?.title || 'Worked Solution Notes',
      type: 'markdown',
      content: msg.content,
      subject: activeSession?.subject || 'All Subjects',
      updatedAt: Date.now(),
    });
  };

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* Mobile Backdrop for Session Drawer */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs md:hidden"
        />
      )}

      {/* Session History Rail (Slide-over Drawer on Mobile, Inline Rail on >= md) */}
      {sidebarOpen && (
        <aside className="fixed inset-y-0 left-0 z-50 flex w-[84vw] max-w-xs shrink-0 flex-col border-r border-zinc-800 bg-[#0b0b0e] shadow-2xl md:static md:z-auto md:w-72 md:shadow-none">
          <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-1 md:hidden">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Study Sessions
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close session history"
              className="flex h-9 w-9 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-3 border-b border-zinc-800/80 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 md:h-3.5 md:w-3.5 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search study sessions..."
                className="w-full rounded-md border border-zinc-800 bg-[#121216] py-2 md:py-1.5 pl-9 md:pl-8 pr-3 text-base md:text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredSessions.map((session) => {
              const isActive = session.id === activeSession?.id;
              return (
                <div
                  key={session.id}
                  className={`group flex min-h-[44px] items-center justify-between gap-2 rounded-md px-2.5 py-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-red-600/15 text-white border border-red-600/35'
                      : 'text-zinc-300 hover:bg-zinc-900 border border-transparent'
                  }`}
                  onClick={() => {
                    onSelectSession(session.id);
                    if (typeof window !== 'undefined' && window.innerWidth < 768) {
                      setSidebarOpen(false);
                    }
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm md:text-xs font-medium">
                      {session.title || 'New Study Session'}
                    </div>
                    <div className="truncate text-xs md:text-[11px] text-zinc-500 tabular-nums">
                      {session.subject} · {session.messages.length} msgs
                    </div>
                  </div>
                  {sessions.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSession(session.id);
                      }}
                      title="Delete session"
                      className="opacity-100 md:opacity-0 md:group-hover:opacity-100 flex h-9 w-9 md:h-auto md:w-auto items-center justify-center rounded p-1.5 md:p-1 text-zinc-400 md:text-zinc-500 hover:text-red-400 transition-opacity"
                    >
                      <Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Live Paper Finish Selector + Clear All */}
          <div className="border-t border-zinc-800 p-3 space-y-3 bg-[#09090b]">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-400">
                <span>Live Paper Surface</span>
                <span className="text-red-400 font-medium capitalize">{paperFinish}</span>
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-md bg-zinc-900 p-1 border border-zinc-800">
                {(['grid', 'ruled', 'dots', 'obsidian'] as PaperFinish[]).map((finish) => (
                  <button
                    key={finish}
                    type="button"
                    onClick={() => onChangePaperFinish(finish)}
                    className={`rounded py-1 text-[11px] font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                      paperFinish === finish
                        ? 'bg-red-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {finish}
                  </button>
                ))}
              </div>
            </div>

            {sessions.length > 1 && (
              <div>
                {confirmClearAll ? (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-red-900/50 bg-red-950/30 px-2.5 py-1.5">
                    <span className="text-[11px] text-red-200">Clear all?</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClearAllSessions();
                          setConfirmClearAll(false);
                        }}
                        className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-red-500"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700"
                      >
                        No
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="w-full rounded-md border border-zinc-800 py-1.5 text-xs text-zinc-400 hover:border-red-900/60 hover:text-red-300 transition-colors"
                  >
                    Clear Session History
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Main Live Paper Tutor Column */}
      <div className={`relative flex flex-1 flex-col min-w-0 ${paperClass(paperFinish)}`}>
        {/* Subtle Red Ink Vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(220,38,38,0.09),transparent_55%)]"
        />

        {/* Workspace Controls Bar */}
        <div className="relative z-10 flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#09090b]/85 px-3 py-2 sm:px-4 sm:py-2.5 backdrop-blur-sm overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Hide history' : 'Show history'}
              className="flex h-9 w-9 sm:h-auto sm:w-auto items-center justify-center rounded-md border border-zinc-800 bg-[#121216] p-1.5 text-zinc-300 hover:border-red-600/50 hover:text-white transition-colors shrink-0"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>

            <select
              value={activeSession?.subject || 'All Subjects'}
              onChange={(e) =>
                activeSession &&
                onUpdateSession({ ...activeSession, subject: e.target.value as Subject })
              }
              aria-label="Select subject"
              className="h-9 sm:h-auto rounded-md border border-zinc-800 bg-[#121216] px-2.5 py-1.5 text-base sm:text-xs font-medium text-zinc-100 focus:border-red-600 focus:outline-none"
            >
              {SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>

            <div className="hidden lg:flex items-center rounded-md bg-[#121216] p-0.5 border border-zinc-800">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    activeSession && onUpdateSession({ ...activeSession, mode: m.id })
                  }
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeSession?.mode === m.id
                      ? 'bg-red-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Faster Answer Speed Selector & Web Grounding */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              className="flex items-center rounded-md bg-[#121216] p-0.5 border border-zinc-800"
              title="Answer Speed & Reasoning Depth"
            >
              {SPEEDS.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() =>
                    activeSession && onUpdateSession({ ...activeSession, speed: sp.id })
                  }
                  title={sp.hint}
                  className={`inline-flex min-h-[32px] sm:min-h-0 items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeSession?.speed === sp.id
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {sp.id === 'instant' && <Zap className="h-3 w-3 text-red-500" />}
                  <span>{sp.label}</span>
                </button>
              ))}
            </div>

            <div
              className="flex items-center rounded-md bg-[#121216] p-0.5 border border-zinc-800"
              title="Select voice persona (AI, Boy, Girl)"
            >
              {(
                [
                  { id: 'ai', label: 'AI' },
                  { id: 'boy', label: 'Boy' },
                  { id: 'girl', label: 'Girl' },
                ] as Array<{ id: VoiceType; label: string }>
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onChangeVoiceType(v.id)}
                  className={`min-h-[32px] sm:min-h-0 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    voiceType === v.id
                      ? 'bg-red-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !voiceAutoSpeak;
                setVoiceAutoSpeak(next);
                if (!next) stopSpeaking();
              }}
              className={`inline-flex h-9 sm:h-auto items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                voiceAutoSpeak
                  ? 'border-red-600 bg-red-600/15 text-red-300'
                  : 'border-zinc-800 bg-[#121216] text-zinc-400 hover:text-zinc-100'
              }`}
              title="Automatically read answers aloud"
            >
              {voiceAutoSpeak ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Voice Reply</span>
            </button>

            <button
              type="button"
              onClick={() => setUseWebSearch((v) => !v)}
              className={`inline-flex h-9 sm:h-auto items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                useWebSearch
                  ? 'border-red-600 bg-red-600/15 text-red-300'
                  : 'border-zinc-800 bg-[#121216] text-zinc-400 hover:text-zinc-100'
              }`}
              title="Ground answers with live web sources"
            >
              <Globe className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Web Search</span>
            </button>
          </div>
        </div>

        {/* Chat Stream */}
        <div className="relative z-10 flex-1 overflow-y-auto px-3 py-4 sm:px-8 sm:py-6">
          <div className="mx-auto max-w-3xl space-y-4 sm:space-y-6">
            {activeSession && activeSession.messages.length === 0 ? (
              <div className="pt-3 pb-4 sm:pt-8 sm:pb-6 space-y-6 sm:space-y-8">
                <div className="space-y-2.5 sm:space-y-3 max-w-2xl">
                  <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
                    Solve every question with step-by-step clarity.
                  </h1>
                  <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
                    Ask anything across Math, Science, History, and Coding—or paste a homework
                    photo. Switch to Instant mode for rapid answers or Deep mode for full proofs.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_CARDS.map((card) => (
                    <button
                      key={card.title}
                      type="button"
                      onClick={() => void sendMessage(card.prompt, undefined, card.subject)}
                      className="group flex flex-col justify-between gap-2 rounded-lg border border-zinc-800/90 bg-[#111114]/90 p-4 text-left hover:border-red-600/60 hover:bg-[#15151a] transition-colors"
                    >
                      <div className="text-xs font-medium text-red-400">{card.subject}</div>
                      <div className="text-sm font-semibold text-zinc-100 group-hover:text-white">
                        {card.title}
                      </div>
                      <div className="line-clamp-2 text-xs text-zinc-400">{card.prompt}</div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeSession?.messages.map((msg, idx) => (
                <div
                  key={msg.id}
                  className={
                    msg.role === 'user'
                      ? 'ml-auto max-w-[92%] sm:max-w-[88%] rounded-xl border border-zinc-800 bg-[#141418]/95 px-3.5 py-2.5 sm:px-4 sm:py-3.5 text-zinc-100'
                      : 'space-y-2.5'
                  }
                >
                  {msg.role === 'user' ? (
                    <div className="space-y-2.5">
                      {msg.images && msg.images.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {msg.images.map((img) => (
                            <img
                              key={img.id}
                              src={img.data}
                              alt={img.name}
                              referrerPolicy="no-referrer"
                              className="max-h-48 rounded-lg border border-zinc-700 object-contain bg-black"
                            />
                          ))}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-100 break-words">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-zinc-800/80 bg-[#0d0d10]/90 px-3.5 py-3 sm:px-5 sm:py-4">
                      <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
                        <span className="font-medium text-red-400">RedInk Tutor</span>
                        {msg.elapsedMs != null && (
                          <span className="tabular-nums text-zinc-500">
                            {msg.speed === 'instant'
                              ? 'Instant'
                              : msg.speed === 'deep'
                              ? 'Deep'
                              : 'Balanced'}
                            {msg.firstTokenMs != null
                              ? ` · ${(msg.firstTokenMs / 1000).toFixed(2)}s start`
                              : ''}{' '}
                            · {(msg.elapsedMs / 1000).toFixed(2)}s total
                          </span>
                        )}
                      </div>

                      {msg.error ? (
                        <div className="rounded-md border border-red-800/70 bg-red-950/30 px-3.5 py-2.5 text-sm text-red-200">
                          {msg.error}
                        </div>
                      ) : msg.content ? (
                        <MarkdownRenderer
                          content={msg.content}
                          onOpenArtifact={(art) =>
                            onOpenArtifact({
                              id: `art-${msg.id}-${art.title}`,
                              title: art.title,
                              type: art.type,
                              content: art.content,
                              subject: activeSession.subject,
                              updatedAt: Date.now(),
                            })
                          }
                        />
                      ) : isStreaming && idx === activeSession.messages.length - 1 ? (
                        <div className="flex items-center gap-2 py-2 text-xs text-zinc-400">
                          <span>Solving step-by-step...</span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-3 py-1 text-xs text-zinc-400">
                          <span>No response received for this turn.</span>
                          <button
                            type="button"
                            onClick={() => handleRegenerate(idx)}
                            className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2.5 py-1 text-zinc-200 hover:border-red-600 hover:text-white transition-colors"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Retry</span>
                          </button>
                        </div>
                      )}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-4 border-t border-zinc-800/80 pt-3">
                          <div className="mb-1.5 text-xs font-medium text-zinc-400">
                            Verified Web Sources
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                            {msg.sources.map((src) => (
                              <a
                                key={src.uri}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-300 underline decoration-red-500/30 underline-offset-2"
                              >
                                <span className="max-w-[240px] truncate">{src.title}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {msg.content && !isStreaming && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 sm:gap-3 border-t border-zinc-800/70 pt-2 text-xs text-zinc-400">
                          <button
                            type="button"
                            onClick={() => void speakAnswer(msg.id, msg.content)}
                            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors ${
                              speakingMsgId === msg.id
                                ? 'bg-red-600/15 text-red-400 hover:text-red-300'
                                : 'hover:bg-zinc-800/60 hover:text-zinc-100'
                            }`}
                          >
                            {loadingSpeechMsgId === msg.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : speakingMsgId === msg.id ? (
                              <VolumeX className="h-3.5 w-3.5" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {loadingSpeechMsgId === msg.id
                                ? 'Loading...'
                                : speakingMsgId === msg.id
                                ? 'Stop Voice'
                                : 'Listen'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg.id, msg.content)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-2 py-1.5 hover:bg-zinc-800/60 hover:text-zinc-100 transition-colors"
                          >
                            {copiedId === msg.id ? (
                              <Check className="h-3.5 w-3.5 text-red-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openMessageAsCanvas(msg)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-2 py-1.5 hover:bg-zinc-800/60 hover:text-zinc-100 transition-colors"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span className="sm:hidden">Canvas</span>
                            <span className="hidden sm:inline">Open in Canvas</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onLaunchPractice(
                                activeSession.subject === 'All Subjects'
                                  ? 'Mathematics'
                                  : activeSession.subject,
                                activeSession.title
                              )
                            }
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-2 py-1.5 hover:bg-zinc-800/60 hover:text-red-300 transition-colors"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span className="sm:hidden">Practice</span>
                            <span className="hidden sm:inline">Practice Similar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRegenerate(idx)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-2 py-1.5 hover:bg-zinc-800/60 hover:text-zinc-100 transition-colors"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span className="sm:hidden">Retry</span>
                            <span className="hidden sm:inline">Regenerate</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="relative z-10 border-t border-zinc-800/80 bg-[#09090b]/95 px-3 py-2.5 sm:px-8 sm:py-3">
          <div className="mx-auto max-w-3xl">
            {/* Mobile Mode Selector */}
            <div className="mb-2 flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    activeSession && onUpdateSession({ ...activeSession, mode: m.id })
                  }
                  className={`min-h-[32px] rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                    activeSession?.mode === m.id
                      ? 'bg-red-600 text-white'
                      : 'bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-zinc-800 bg-[#121216] p-2.5 overflow-hidden focus-within:border-red-600/80 transition-colors">
              {attachedImages.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-2 px-1">
                  {attachedImages.map((img) => (
                    <div key={img.id} className="relative group">
                      <img
                        src={img.data}
                        alt={img.name}
                        referrerPolicy="no-referrer"
                        className="h-16 w-16 rounded-md border border-zinc-700 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedImages((prev) => prev.filter((item) => item.id !== img.id))
                        }
                        className="absolute -right-1.5 -top-1.5 rounded-full bg-red-600 p-0.5 text-white shadow"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {voiceError && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-md border border-red-800/70 bg-red-950/35 px-3 py-1.5 text-xs text-red-200">
                  <span>{voiceError}</span>
                  <button
                    type="button"
                    onClick={() => setVoiceError(null)}
                    className="text-red-300 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <textarea
                ref={textareaRef}
                rows={2}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  const el = e.target;
                  el.style.height = 'auto';
                  el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
                }}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  const isMobileTouch =
                    typeof window !== 'undefined' &&
                    (window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches);
                  if (e.key === 'Enter' && !e.shiftKey && !isMobileTouch) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder="Ask any question, tap Speak, or upload a homework photo..."
                className="w-full min-h-[48px] max-h-36 resize-none bg-transparent px-1.5 py-1 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none overflow-y-auto"
              />

              <div className="mt-2 flex items-center justify-between gap-2 pt-1.5 border-t border-zinc-800/70 min-w-0">
                <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    disabled={isStreaming || isTranscribing}
                    onClick={() => void toggleVoiceRecording()}
                    className={`inline-flex min-h-[40px] sm:min-h-0 items-center gap-1.5 rounded-md px-3 sm:px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isRecording
                        ? 'bg-red-600 text-white'
                        : isTranscribing
                        ? 'bg-zinc-800 text-zinc-200'
                        : 'text-zinc-300 hover:bg-zinc-800 hover:text-white border border-zinc-800'
                    }`}
                  >
                    {isTranscribing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isRecording ? (
                      <MicOff className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4 text-red-400" />
                    )}
                    <span className="tabular-nums">
                      {isTranscribing
                        ? 'Listening...'
                        : isRecording
                        ? `Stop (${Math.floor(recordingSeconds / 60)}:${String(
                            recordingSeconds % 60
                          ).padStart(2, '0')})`
                        : 'Speak'}
                    </span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleFilesSelected(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Upload homework photo"
                    className="inline-flex min-h-[40px] sm:min-h-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span className="sm:hidden">Photo</span>
                    <span className="hidden sm:inline">Upload Photo</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (activeSession) {
                        onUpdateSession({
                          ...activeSession,
                          mode: activeSession.mode === 'artifact' ? 'step-by-step' : 'artifact',
                        });
                      }
                    }}
                    className={`hidden md:inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      activeSession?.mode === 'artifact'
                        ? 'bg-red-600/15 text-red-300'
                        : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                    }`}
                  >
                    <Layers className="h-4 w-4" />
                    <span>Study Canvas</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNewSession(activeSession?.subject)}
                    className="hidden lg:inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Fresh Topic</span>
                  </button>
                </div>

                <div className="flex items-center shrink-0">
                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={handleStop}
                      className="inline-flex min-h-[40px] sm:min-h-0 items-center gap-1.5 rounded-md bg-zinc-100 px-4 sm:px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!input.trim() && attachedImages.length === 0}
                      onClick={() => void sendMessage()}
                      className="inline-flex min-h-[40px] sm:min-h-0 items-center gap-1.5 rounded-md bg-red-600 px-4 sm:px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Solve</span>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

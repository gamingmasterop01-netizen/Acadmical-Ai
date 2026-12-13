export type Subject =
  | 'All Subjects'
  | 'Mathematics'
  | 'Science'
  | 'History'
  | 'Computer Science'
  | 'Literature & Writing';

export type TutorMode = 'step-by-step' | 'socratic' | 'concept' | 'exam-prep' | 'artifact';

export type SpeedMode = 'instant' | 'balanced' | 'deep';

export type PaperFinish = 'grid' | 'ruled' | 'dots' | 'obsidian';

export type VoiceType = 'ai' | 'boy' | 'girl';

export type WorkspaceTab = 'tutor' | 'practice' | 'study-plan' | 'live-paper' | 'fun';

export interface ImageAttachment {
  id: string;
  name: string;
  mimeType: string;
  data: string; // data URL
}

export interface GroundingSource {
  uri: string;
  title: string;
}

export interface ArtifactDocument {
  id: string;
  title: string;
  type: 'markdown' | 'code';
  content: string;
  subject: Subject;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: ImageAttachment[];
  sources?: GroundingSource[];
  speed?: SpeedMode;
  mode?: TutorMode;
  firstTokenMs?: number | null;
  elapsedMs?: number | null;
  createdAt: number;
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  subject: Subject;
  mode: TutorMode;
  speed: SpeedMode;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface PracticeProblem {
  id: string;
  type: 'multiple-choice' | 'short-answer';
  topic: string;
  question: string;
  options: string[];
  correctAnswer: string;
  hint: string;
  stepByStepExplanation: string;
  keyTakeaway: string;
}

export interface PracticeSet {
  setTitle: string;
  subject: Subject;
  difficulty: string;
  problems: PracticeProblem[];
}

export interface StudyTask {
  id: string;
  title: string;
  description: string;
  taskType: 'concept' | 'practice' | 'review';
  topicPrompt: string;
  completed?: boolean;
}

export interface StudyDay {
  dayNumber: number;
  theme: string;
  estimatedMinutes: number;
  tasks: StudyTask[];
}

export interface StudyPlan {
  id: string;
  planTitle: string;
  subject: Subject;
  summary: string;
  strategyTips: string[];
  days: StudyDay[];
  createdAt: number;
}

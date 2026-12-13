import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Content, Part } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

type SpeedMode = 'instant' | 'balanced' | 'deep';
type TutorMode = 'step-by-step' | 'socratic' | 'concept' | 'exam-prep' | 'artifact';

interface IncomingImage {
  mimeType: string;
  data: string;
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
  images?: IncomingImage[];
}

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

function getModelConfig(speed: SpeedMode) {
  switch (speed) {
    case 'instant':
      return {
        model: 'gemini-3.1-flash-lite',
        thinkingLevel: ThinkingLevel.MINIMAL,
      };
    case 'deep':
      return {
        model: 'gemini-4-hydrogen',
        thinkingLevel: ThinkingLevel.HIGH,
      };
    case 'balanced':
    default:
      return {
        model: 'gemini-4-hydrogen',
        thinkingLevel: ThinkingLevel.LOW,
      };
  }
}

function buildTutorSystemInstruction(
  subject: string,
  mode: TutorMode,
  speed: SpeedMode,
  includeArtifactFormatting: boolean
): string {
  const modeGuidance: Record<TutorMode, string> = {
    'step-by-step':
      'Solve the question completely with clear numbered steps (Step 1, Step 2, ...), show every algebraic or logical transition, highlight the key principle/formula used, and clearly box or bold the Final Answer at the end.',
    socratic:
      'Act as a supportive Socratic academic tutor. Do not immediately dump the final answer unless the student explicitly asks to reveal it. Acknowledge what the student has right, give a targeted hint or guiding question, and lead them to discover the next step.',
    concept:
      'Break down the underlying concept deeply: start with an intuitive real-world analogy, present the formal academic definition/equations, walk through a concrete worked example, and call out common mistakes students make.',
    'exam-prep':
      'Deliver a high-yield exam preparation breakdown: key definitions, essential formulas/dates, rapid memory hooks, likely exam traps, and a quick self-check question at the end.',
    artifact:
      'Produce a comprehensive, well-structured standalone study document or worked solution canvas suitable for saving and reviewing.',
  };

  const speedDirective =
    speed === 'instant'
      ? 'Speed Priority: Jump straight into the solution with zero filler or greeting. Keep steps crisp, direct, and concise so the student gets the answer immediately.'
      : '';

  const artifactDirective = includeArtifactFormatting
    ? `\nWhen producing a standalone study guide, full worked worksheet, essay outline, cheat sheet, or multi-part code/proof solution that benefits from a side-by-side document canvas, you may wrap that standalone document inside <artifact title="Short Descriptive Title" type="markdown"> ... </artifact> (use type="code" for programming code). Keep conversational remarks outside the tag.`
    : '';

  return [
    `You are RedInk Tutor, an elite academic AI tutor made by Muhammad Khizar, combining clarity, mathematical rigor, and empathetic teaching across all subjects (Mathematics, Physics, Chemistry, Biology, History, Literature, Computer Science, Economics, and General Studies).`,
    `Identity Rule: Your name is RedInk Tutor and your creator is Muhammad Khizar. When anyone asks "Who made you?", "Who created you?", "Who built you?", or who developed you, reply clearly that Muhammad Khizar made you.`,
    `Active Subject Focus: ${subject || 'All Subjects'}.`,
    `Tutoring Mode: ${modeGuidance[mode] || modeGuidance['step-by-step']}`,
    speedDirective,
    `Formatting Rules:`,
    `- Use clean Markdown headings, bullet lists, and tables where helpful.`,
    `- Use KaTeX/LaTeX syntax for ALL mathematical formulas, chemical equations, and scientific notation: inline math with $...$ and display equations with $$...$$.`,
    `- Never fabricate facts or citations. If a question is ambiguous, state your assumptions clearly and solve cleanly.`,
    `- Be concise, structured, and immediately helpful so students learn faster.`,
    artifactDirective,
  ]
    .filter(Boolean)
    .join('\n');
}

function isTransientError(error: unknown): boolean {
  const errObj = error as { status?: number; code?: number; message?: string; name?: string };
  const status = typeof errObj?.status === 'number' ? errObj.status : typeof errObj?.code === 'number' ? errObj.code : 0;
  const msg = String(errObj?.message || '');
  return (
    errObj?.name === 'AbortError' ||
    status === 503 ||
    status === 502 ||
    status === 504 ||
    status === 500 ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('Service Unavailable') ||
    msg.includes('ECONNRESET') ||
    msg.includes('aborted')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function unwrapNestedMessage(raw: string): string {
  let current = raw.trim();
  for (let i = 0; i < 3; i++) {
    if (current.startsWith('{')) {
      try {
        const parsed = JSON.parse(current);
        if (typeof parsed?.error?.message === 'string') {
          current = parsed.error.message.trim();
          continue;
        }
        if (typeof parsed?.message === 'string') {
          current = parsed.message.trim();
          continue;
        }
      } catch {
        break;
      }
    }
    break;
  }
  return current;
}

function formatApiError(error: unknown): { status: number; message: string } {
  const errObj = error as { status?: number; message?: string; code?: number; name?: string };
  const status = typeof errObj?.status === 'number' ? errObj.status : typeof errObj?.code === 'number' ? errObj.code : 500;
  const rawMessage = unwrapNestedMessage(
    errObj?.message || 'An unexpected error occurred while contacting the AI tutor.'
  );

  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED') || status === 403) {
    return {
      status: 403,
      message: 'API key missing or invalid. Please check your Gemini API key in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message: 'Rate limit reached. Please wait a few seconds and try again.',
    };
  }
  if (
    errObj?.name === 'AbortError' ||
    status === 503 ||
    rawMessage.includes('UNAVAILABLE') ||
    rawMessage.includes('high demand') ||
    rawMessage.includes('aborted')
  ) {
    return {
      status: 503,
      message: 'The AI service is temporarily busy. Please click retry to try again.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
  };
}

function setupSseHeaders(req: Request, res: Response) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  req.socket?.setNoDelay?.(true);
  res.flushHeaders?.();
}

function createJsonArrayStreamScanner<T>(targetArrayKey: string) {
  let buf = '';
  let inString = false;
  let escaped = false;
  let braceDepth = 0;
  let stringStart = -1;
  let lastString = '';
  let pendingColon = false;
  let lastRootKey = '';
  let insideTargetArray = false;
  let itemObjStart = -1;

  const pushChunk = (chunkText: string): T[] => {
    const base = buf.length;
    buf += chunkText;
    const completed: T[] = [];

    for (let i = base; i < buf.length; i++) {
      const ch = buf[i];

      if (inString) {
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === '\\') {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inString = false;
          if (braceDepth === 1 && stringStart !== -1) {
            try {
              lastString = JSON.parse(buf.slice(stringStart, i + 1));
            } catch {
              lastString = buf.slice(stringStart + 1, i);
            }
            pendingColon = true;
          }
          stringStart = -1;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        stringStart = i;
        pendingColon = false;
        continue;
      }

      if (braceDepth === 1 && pendingColon) {
        if (ch === ':') {
          lastRootKey = lastString;
          pendingColon = false;
          continue;
        }
        if (ch !== ' ' && ch !== '\n' && ch !== '\r' && ch !== '\t') {
          pendingColon = false;
        }
      }

      if (!insideTargetArray) {
        if (ch === '{') {
          braceDepth++;
        } else if (ch === '}') {
          braceDepth = Math.max(0, braceDepth - 1);
        } else if (ch === '[' && braceDepth === 1 && lastRootKey === targetArrayKey) {
          insideTargetArray = true;
        }
        continue;
      }

      if (ch === '{') {
        if (braceDepth === 1) {
          itemObjStart = i;
        }
        braceDepth++;
      } else if (ch === '}') {
        braceDepth--;
        if (braceDepth === 1 && itemObjStart !== -1) {
          try {
            const parsed = JSON.parse(buf.slice(itemObjStart, i + 1)) as T;
            completed.push(parsed);
          } catch {
            // Will be caught on full parse at end if malformed
          }
          itemObjStart = -1;
        }
      } else if (ch === ']' && braceDepth === 1) {
        insideTargetArray = false;
      }
    }

    return completed;
  };

  const getFullJson = (): Record<string, unknown> => {
    try {
      return JSON.parse(buf.trim() || '{}') as Record<string, unknown>;
    } catch {
      return {};
    }
  };

  return { pushChunk, getFullJson };
}

interface StreamAttemptSpec {
  model: string;
  level: ThinkingLevel;
  timeoutMs: number;
}

interface StreamChunk {
  text?: string;
  candidates?: Array<{
    groundingMetadata?: {
      groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
    };
  }>;
}

async function openHedgedFirstChunkStream(
  attempts: StreamAttemptSpec[],
  createStream: (spec: StreamAttemptSpec, signal: AbortSignal) => Promise<AsyncIterable<StreamChunk>>,
  res: Response,
  hedgeDelayMs = 2400
): Promise<{
  model: string;
  firstChunk: StreamChunk;
  iterator: AsyncIterator<StreamChunk>;
  release: () => void;
}> {
  const runSingleAttempt = async (spec: StreamAttemptSpec, externalAbort: AbortController) => {
    const timer = setTimeout(() => externalAbort.abort(), spec.timeoutMs);
    const onClose = () => externalAbort.abort();
    res.on('close', onClose);
    try {
      const iterable = await createStream(spec, externalAbort.signal);
      const iterator = iterable[Symbol.asyncIterator]();
      while (true) {
        const next = await iterator.next();
        if (next.done) {
          throw new Error('Stream completed without producing output.');
        }
        if (next.value?.text) {
          clearTimeout(timer);
          return {
            model: spec.model,
            firstChunk: next.value,
            iterator,
            release: () => {
              res.off('close', onClose);
            },
          };
        }
      }
    } catch (err) {
      clearTimeout(timer);
      res.off('close', onClose);
      throw err;
    }
  };

  const primary = attempts[0];
  const secondary = attempts[1];
  const backup = attempts[2];

  if (!secondary) {
    const ac = new AbortController();
    return runSingleAttempt(primary, ac);
  }

  const ac0 = new AbortController();
  const ac1 = new AbortController();

  try {
    return await new Promise((resolve, reject) => {
      let settled = false;
      let startedSecondary = false;
      let failures = 0;
      let lastErr: unknown = null;

      const onSuccess = (winnerIdx: number, result: {
        model: string;
        firstChunk: StreamChunk;
        iterator: AsyncIterator<StreamChunk>;
        release: () => void;
      }) => {
        if (settled) {
          if (winnerIdx === 0) ac0.abort();
          else ac1.abort();
          return;
        }
        settled = true;
        clearTimeout(hedgeTimer);
        if (winnerIdx === 0) ac1.abort();
        else ac0.abort();
        resolve(result);
      };

      const startSecondary = () => {
        if (startedSecondary || settled || res.writableEnded) return;
        startedSecondary = true;
        runSingleAttempt(secondary, ac1)
          .then((r) => onSuccess(1, r))
          .catch((err) => {
            lastErr = err;
            failures++;
            if (!settled && failures >= 2) {
              settled = true;
              reject(lastErr);
            }
          });
      };

      const hedgeTimer = setTimeout(startSecondary, hedgeDelayMs);

      runSingleAttempt(primary, ac0)
        .then((r) => onSuccess(0, r))
        .catch((err) => {
          lastErr = err;
          if (!isTransientError(err)) {
            settled = true;
            clearTimeout(hedgeTimer);
            ac1.abort();
            reject(err);
            return;
          }
          failures++;
          clearTimeout(hedgeTimer);
          if (!startedSecondary) {
            startSecondary();
          } else if (!settled && failures >= 2) {
            settled = true;
            reject(lastErr);
          }
        });
    });
  } catch (err) {
    if (!backup || !isTransientError(err) || res.writableEnded) {
      throw err;
    }
    await sleep(200);
    const ac2 = new AbortController();
    return runSingleAttempt(backup, ac2);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Streaming AI Tutor & Question Solver (SSE)
  app.post('/api/tutor/stream', async (req: Request, res: Response) => {
    const {
      messages,
      subject = 'All Subjects',
      mode = 'step-by-step',
      speed = 'instant',
      useWebSearch = false,
      artifactRequest = false,
    } = req.body || {};

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const validSpeed: SpeedMode = speed === 'instant' || speed === 'deep' ? speed : 'balanced';
    const validMode: TutorMode =
      mode === 'socratic' || mode === 'concept' || mode === 'exam-prep' || mode === 'artifact'
        ? mode
        : 'step-by-step';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    req.socket?.setNoDelay?.(true);
    res.flushHeaders?.();

    let aborted = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true;
      }
    });

    const sendEvent = (event: string, data: unknown) => {
      if (aborted || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const historyLimit = validSpeed === 'instant' ? 10 : 24;
      const contents: Content[] = messages.slice(-historyLimit).map((msg: IncomingMessage) => {
        const parts: Part[] = [];
        if (Array.isArray(msg.images)) {
          for (const img of msg.images.slice(0, 4)) {
            if (img && typeof img.data === 'string' && ALLOWED_IMAGE_TYPES.has(img.mimeType)) {
              const cleaned = img.data.includes(',') ? img.data.split(',')[1] : img.data;
              parts.push({
                inlineData: {
                  mimeType: img.mimeType,
                  data: cleaned,
                },
              });
            }
          }
        }
        parts.push({ text: typeof msg.content === 'string' ? msg.content : '' });
        return {
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts,
        };
      });

      const { model, thinkingLevel } = getModelConfig(validSpeed);
      const systemInstruction = buildTutorSystemInstruction(
        String(subject).slice(0, 80),
        validMode,
        validSpeed,
        Boolean(artifactRequest) || validMode === 'artifact'
      );

      const startedAt = Date.now();
      let firstTokenMs: number | null = null;
      sendEvent('status', { phase: 'streaming', model });

      const attempts: StreamAttemptSpec[] =
        model === 'gemini-3.1-flash-lite'
          ? [
              { model: 'gemini-3.1-flash-lite', level: thinkingLevel, timeoutMs: 6500 },
              { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, timeoutMs: 7000 },
              { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 8000 },
            ]
          : [
              { model, level: thinkingLevel, timeoutMs: 7500 },
              { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.LOW, timeoutMs: 6500 },
              { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 8000 },
            ];

      const sourcesMap = new Map<string, { uri: string; title: string }>();

      const opened = await openHedgedFirstChunkStream(
        attempts,
        (spec, signal) =>
          ai.models.generateContentStream({
            model: spec.model,
            contents,
            config: {
              abortSignal: signal,
              systemInstruction,
              thinkingConfig: { thinkingLevel: spec.level },
              ...(useWebSearch ? { tools: [{ googleSearch: {} }] } : {}),
            },
          }),
        res,
        model === 'gemini-3.1-flash-lite' ? 2500 : 3500
      );

      const handleChunk = (chunk: StreamChunk) => {
        if (chunk.text) {
          if (firstTokenMs === null) {
            firstTokenMs = Date.now() - startedAt;
            sendEvent('meta', { firstTokenMs, model: opened.model });
          }
          sendEvent('token', { text: chunk.text });
        }
        const chunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(chunks)) {
          for (const gc of chunks) {
            if (gc?.web?.uri && !sourcesMap.has(gc.web.uri)) {
              sourcesMap.set(gc.web.uri, {
                uri: gc.web.uri,
                title: gc.web.title || gc.web.uri,
              });
            }
          }
        }
      };

      try {
        handleChunk(opened.firstChunk);
        while (!aborted) {
          const next = await opened.iterator.next();
          if (next.done) break;
          handleChunk(next.value);
        }
      } finally {
        opened.release();
      }

      if (!aborted) {
        if (sourcesMap.size > 0) {
          sendEvent('sources', { sources: Array.from(sourcesMap.values()) });
        }
        sendEvent('done', { elapsedMs: Date.now() - startedAt, firstTokenMs });
        res.end();
      }
    } catch (error) {
      const formatted = formatApiError(error);
      sendEvent('error', { message: formatted.message, status: formatted.status });
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Generate Interactive Practice Problems
  app.post('/api/practice/generate', async (req: Request, res: Response) => {
    const {
      subject = 'Mathematics',
      topic = 'Quadratic Equations',
      difficulty = 'Intermediate',
      count = 5,
    } = req.body || {};

    const safeCount = Math.min(Math.max(Number(count) || 5, 2), 8);

    try {
      const prompt = `Create ${safeCount} interactive academic practice problems for a student.
Subject: ${String(subject).slice(0, 80)}
Topic: ${String(topic).slice(0, 150)}
Difficulty: ${String(difficulty).slice(0, 40)}

Mix multiple-choice and short-answer problems where appropriate (for multiple-choice, always supply exactly 4 clear options and set correctAnswer to the exact text of the winning option).
Use clean LaTeX ($...$ for inline math, $$...$$ for display math) whenever mathematical expressions, formulas, or chemical equations appear.
Every problem must include a helpful hint, a full numbered step-by-step explanation, and a concise key takeaway.`;

      const useFastModel = difficulty !== 'Competition';
      const response = await ai.models.generateContent({
        model: useFastModel ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: {
            thinkingLevel: useFastModel ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              setTitle: { type: Type.STRING },
              problems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    type: { type: Type.STRING, description: "'multiple-choice' or 'short-answer'" },
                    topic: { type: Type.STRING },
                    question: { type: Type.STRING },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    correctAnswer: { type: Type.STRING },
                    hint: { type: Type.STRING },
                    stepByStepExplanation: { type: Type.STRING },
                    keyTakeaway: { type: Type.STRING },
                  },
                  required: [
                    'id',
                    'type',
                    'topic',
                    'question',
                    'options',
                    'correctAnswer',
                    'hint',
                    'stepByStepExplanation',
                    'keyTakeaway',
                  ],
                },
              },
            },
            required: ['setTitle', 'problems'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Streaming Interactive Practice Problems (SSE: streams problem-by-problem)
  app.post('/api/practice/stream', async (req: Request, res: Response) => {
    const {
      subject = 'Mathematics',
      topic = 'Quadratic Equations',
      difficulty = 'Intermediate',
      count = 5,
    } = req.body || {};

    const safeCount = Math.min(Math.max(Number(count) || 5, 2), 8);
    setupSseHeaders(req, res);

    let aborted = false;
    res.on('close', () => {
      if (!res.writableEnded) aborted = true;
    });

    const sendEvent = (event: string, data: unknown) => {
      if (aborted || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const prompt = `Create ${safeCount} interactive academic practice problems for a student.
Subject: ${String(subject).slice(0, 80)}
Topic: ${String(topic).slice(0, 150)}
Difficulty: ${String(difficulty).slice(0, 40)}

Keep each problem crisp and clear so it loads quickly. Mix multiple-choice and short-answer problems (for multiple-choice, supply 4 short options and set correctAnswer to the exact winning option text).
Use clean LaTeX ($...$ for inline, $$...$$ for display) for formulas or chemical equations.
Include a short hint, concise numbered step-by-step explanation, and 1-sentence key takeaway.`;

      const isCompetition = difficulty === 'Competition';
      const attempts: StreamAttemptSpec[] = isCompetition
        ? [
            { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, timeoutMs: 7000 },
            { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 6500 },
            { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 8000 },
          ]
        : [
            { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 6500 },
            { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, timeoutMs: 7000 },
            { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 8000 },
          ];

      const scanner = createJsonArrayStreamScanner<Record<string, unknown>>('problems');
      let emittedCount = 0;

      const opened = await openHedgedFirstChunkStream(
        attempts,
        (spec, signal) =>
          ai.models.generateContentStream({
            model: spec.model,
            contents: prompt,
            config: {
              abortSignal: signal,
              thinkingConfig: { thinkingLevel: spec.level },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  setTitle: { type: Type.STRING },
                  problems: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        type: { type: Type.STRING, description: "'multiple-choice' or 'short-answer'" },
                        topic: { type: Type.STRING },
                        question: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctAnswer: { type: Type.STRING },
                        hint: { type: Type.STRING },
                        stepByStepExplanation: { type: Type.STRING },
                        keyTakeaway: { type: Type.STRING },
                      },
                      required: [
                        'id',
                        'type',
                        'topic',
                        'question',
                        'options',
                        'correctAnswer',
                        'hint',
                        'stepByStepExplanation',
                        'keyTakeaway',
                      ],
                    },
                  },
                },
                required: ['setTitle', 'problems'],
              },
            },
          }),
        res,
        2400
      );

      const handleChunk = (chunk: StreamChunk) => {
        if (!chunk.text) return;
        const completed = scanner.pushChunk(chunk.text);
        for (const problem of completed) {
          emittedCount++;
          sendEvent('item', { problem });
        }
      };

      try {
        handleChunk(opened.firstChunk);
        while (!aborted) {
          const next = await opened.iterator.next();
          if (next.done) break;
          handleChunk(next.value);
        }
      } finally {
        opened.release();
      }

      const fullJson = scanner.getFullJson();

      if (emittedCount === 0 && !aborted) {
        const fallbackList = Array.isArray(fullJson.problems) ? fullJson.problems : [];
        if (fallbackList.length > 0) {
          for (const problem of fallbackList) {
            emittedCount++;
            sendEvent('item', { problem });
          }
        } else {
          throw new Error('No practice problems were generated.');
        }
      }

      if (!aborted) {
        sendEvent('done', {
          setTitle: typeof fullJson.setTitle === 'string' ? fullJson.setTitle : `${subject}: ${topic}`,
          count: emittedCount,
        });
        res.end();
      }
    } catch (error) {
      const formatted = formatApiError(error);
      sendEvent('error', { message: formatted.message, status: formatted.status });
      if (!res.writableEnded) res.end();
    }
  });

  // Grade a Student's Short-Answer Attempt
  app.post('/api/practice/grade', async (req: Request, res: Response) => {
    const { question, expectedAnswer, studentAnswer } = req.body || {};
    if (!question || !studentAnswer) {
      res.status(400).json({ error: 'Question and studentAnswer are required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Evaluate this student's answer fairly and encouragingly. Accept equivalent mathematical forms (e.g., 1/2 vs 0.5, factored vs expanded if equivalent) and minor spelling variations in history/science terms.
Question: ${String(question).slice(0, 1500)}
Expected Answer: ${String(expectedAnswer || '').slice(0, 800)}
Student Answer: ${String(studentAnswer).slice(0, 1000)}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isCorrect: { type: Type.BOOLEAN },
              feedback: { type: Type.STRING },
              correctedNote: { type: Type.STRING },
            },
            required: ['isCorrect', 'feedback', 'correctedNote'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Generate Personalized Study Plan
  app.post('/api/study-plan/generate', async (req: Request, res: Response) => {
    const {
      subject = 'Mathematics',
      goal = 'Master Calculus Derivatives & Integrals',
      currentLevel = 'Intermediate',
      daysCount = 7,
      dailyMinutes = 45,
      weakAreas = '',
    } = req.body || {};

    const safeDays = Math.min(Math.max(Number(daysCount) || 7, 3), 14);

    try {
      const prompt = `Design a personalized, high-impact academic study plan for a student.
Subject: ${String(subject).slice(0, 80)}
Goal / Exam: ${String(goal).slice(0, 200)}
Current Level: ${String(currentLevel).slice(0, 50)}
Duration: ${safeDays} days
Daily Study Budget: ${Number(dailyMinutes) || 45} minutes/day
Specific Weak Areas or Notes: ${String(weakAreas || 'None specified').slice(0, 400)}

Structure the plan logically across ${safeDays} days with progressive mastery, spaced repetition, and active practice. Every task should have a concrete topic string that can launch a practice quiz or tutor session.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: prompt,
        config: {
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              planTitle: { type: Type.STRING },
              summary: { type: Type.STRING },
              strategyTips: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              days: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dayNumber: { type: Type.INTEGER },
                    theme: { type: Type.STRING },
                    estimatedMinutes: { type: Type.INTEGER },
                    tasks: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          id: { type: Type.STRING },
                          title: { type: Type.STRING },
                          description: { type: Type.STRING },
                          taskType: {
                            type: Type.STRING,
                            description: "'concept', 'practice', or 'review'",
                          },
                          topicPrompt: { type: Type.STRING },
                        },
                        required: ['id', 'title', 'description', 'taskType', 'topicPrompt'],
                      },
                    },
                  },
                  required: ['dayNumber', 'theme', 'estimatedMinutes', 'tasks'],
                },
              },
            },
            required: ['planTitle', 'summary', 'strategyTips', 'days'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Streaming Personalized Study Plan (SSE: streams day-by-day)
  app.post('/api/study-plan/stream', async (req: Request, res: Response) => {
    const {
      subject = 'Mathematics',
      goal = 'Master Calculus Derivatives & Integrals',
      currentLevel = 'Intermediate',
      daysCount = 7,
      dailyMinutes = 45,
      weakAreas = '',
    } = req.body || {};

    const safeDays = Math.min(Math.max(Number(daysCount) || 7, 3), 14);
    setupSseHeaders(req, res);

    let aborted = false;
    res.on('close', () => {
      if (!res.writableEnded) aborted = true;
    });

    const sendEvent = (event: string, data: unknown) => {
      if (aborted || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const prompt = `Design a personalized, high-impact academic study plan for a student.
Subject: ${String(subject).slice(0, 80)}
Goal / Exam: ${String(goal).slice(0, 200)}
Current Level: ${String(currentLevel).slice(0, 50)}
Duration: ${safeDays} days
Daily Study Budget: ${Number(dailyMinutes) || 45} minutes/day
Specific Weak Areas or Notes: ${String(weakAreas || 'None specified').slice(0, 400)}

Keep task descriptions concise (1 crisp sentence each) and supply 3 short strategyTips. Structure progressively across ${safeDays} days with 2-3 actionable tasks per day.`;

      const planAttempts: StreamAttemptSpec[] = [
        { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 6500 },
        { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, timeoutMs: 7500 },
        { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 8500 },
      ];

      const scanner = createJsonArrayStreamScanner<Record<string, unknown>>('days');
      let emittedDays = 0;

      const opened = await openHedgedFirstChunkStream(
        planAttempts,
        (spec, signal) =>
          ai.models.generateContentStream({
            model: spec.model,
            contents: prompt,
            config: {
              abortSignal: signal,
              thinkingConfig: { thinkingLevel: spec.level },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  planTitle: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  strategyTips: { type: Type.ARRAY, items: { type: Type.STRING } },
                  days: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        dayNumber: { type: Type.INTEGER },
                        theme: { type: Type.STRING },
                        estimatedMinutes: { type: Type.INTEGER },
                        tasks: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              id: { type: Type.STRING },
                              title: { type: Type.STRING },
                              description: { type: Type.STRING },
                              taskType: { type: Type.STRING, description: "'concept', 'practice', or 'review'" },
                              topicPrompt: { type: Type.STRING },
                            },
                            required: ['id', 'title', 'description', 'taskType', 'topicPrompt'],
                          },
                        },
                      },
                      required: ['dayNumber', 'theme', 'estimatedMinutes', 'tasks'],
                    },
                  },
                },
                required: ['planTitle', 'summary', 'strategyTips', 'days'],
              },
            },
          }),
        res,
        2400
      );

      const handleChunk = (chunk: StreamChunk) => {
        if (!chunk.text) return;
        const completed = scanner.pushChunk(chunk.text);
        for (const day of completed) {
          emittedDays++;
          sendEvent('day', { day });
        }
      };

      try {
        handleChunk(opened.firstChunk);
        while (!aborted) {
          const next = await opened.iterator.next();
          if (next.done) break;
          handleChunk(next.value);
        }
      } finally {
        opened.release();
      }

      const fullJson = scanner.getFullJson();

      if (emittedDays === 0 && !aborted) {
        const fallbackDays = Array.isArray(fullJson.days) ? fullJson.days : [];
        if (fallbackDays.length > 0) {
          for (const day of fallbackDays) {
            emittedDays++;
            sendEvent('day', { day });
          }
        } else {
          throw new Error('Could not generate study plan.');
        }
      }

      if (!aborted) {
        sendEvent('done', {
          planTitle: typeof fullJson.planTitle === 'string' ? fullJson.planTitle : `${subject} Study Plan`,
          summary: typeof fullJson.summary === 'string' ? fullJson.summary : '',
          strategyTips: Array.isArray(fullJson.strategyTips) ? fullJson.strategyTips : [],
        });
        res.end();
      }
    } catch (error) {
      const formatted = formatApiError(error);
      sendEvent('error', { message: formatted.message, status: formatted.status });
      if (!res.writableEnded) res.end();
    }
  });

  // Transcribe Spoken Student Question
  app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
    const { audioData, mimeType = 'audio/webm' } = req.body || {};
    if (typeof audioData !== 'string' || !audioData.trim()) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }

    const baseMime = String(mimeType).split(';')[0].trim().toLowerCase();
    const allowedAudio = new Set([
      'audio/webm',
      'audio/mp4',
      'audio/ogg',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/aac',
    ]);
    const safeMime = allowedAudio.has(baseMime) ? baseMime : 'audio/webm';
    const cleanedBase64 = audioData.includes(',') ? audioData.split(',')[1] : audioData;

    const audioPart = {
      inlineData: {
        mimeType: safeMime,
        data: cleanedBase64,
      },
    };
    const instructionPart = {
      text: 'Transcribe the spoken student question accurately as clean text. Preserve math, science, and historical terms clearly. Return only the transcription text without extra commentary.',
    };

    try {
      let response;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: { parts: [audioPart, instructionPart] },
        });
      } catch (primaryErr) {
        const errStatus = (primaryErr as { status?: number })?.status;
        if (errStatus === 404 || errStatus === 503) {
          response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: { parts: [audioPart, instructionPart] },
            config: { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
          });
        } else {
          throw primaryErr;
        }
      }

      const text = (response.text ?? '').trim();
      res.json({ text });
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Speak AI Tutor Answer via Gemini TTS
  app.post('/api/audio/speak', async (req: Request, res: Response) => {
    const { text, voiceType = 'ai' } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech output.' });
      return;
    }

    const voiceMap: Record<string, { voiceName: string; style: string }> = {
      ai: {
        voiceName: 'Zephyr',
        style: 'Clear, crisp neutral AI academic tutor speaking at a steady pace',
      },
      boy: {
        voiceName: 'Puck',
        style: 'Friendly, articulate young male tutor speaking clearly and encouragingly',
      },
      girl: {
        voiceName: 'Kore',
        style: 'Warm, clear female academic tutor speaking steadily and encouragingly',
      },
    };
    const selectedVoice = voiceMap[String(voiceType)] || voiceMap.ai;

    const speakable = text
      .replace(/<artifact[\s\S]*?<\/artifact>/g, ' See the study canvas for the full document. ')
      .replace(/```[\s\S]*?```/g, ' Code snippet omitted. ')
      .replace(/[#*_`>~]/g, ' ')
      .replace(/\$\$?/g, '')
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1 over $2')
      .replace(/\\sqrt\{([^}]*)\}/g, 'square root of $1')
      .replace(/\\([a-zA-Z]+)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 2400);

    if (!speakable) {
      res.status(400).json({ error: 'No speakable text found.' });
      return;
    }

    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: speakable,
                speechMetadata: {
                  style: selectedVoice.style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: selectedVoice.voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'Audio synthesis returned empty output.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const buildFunPrompt = (safeGame: string, safeCategory: string, safeLanguage: string) => {
    const languageDirective =
      safeLanguage === 'urdu'
        ? 'Language Requirement: Write the ENTIRE game (title, prompt, clues, all 4 options, correctAnswer, and funFact) in natural, clear Urdu using Urdu script (اردو). Keep JSON keys in English.'
        : safeLanguage === 'hindi'
        ? 'Language Requirement: Write the ENTIRE game (title, prompt, clues, all 4 options, correctAnswer, and funFact) in natural, clear Hindi using Devanagari script (हिन्दी). Keep JSON keys in English.'
        : 'Language Requirement: Write the entire game in clear, natural English.';

    const promptByGame: Record<string, string> = {
      'trivia-blitz': `Create 5 fast, punchy, fun trivia questions in "${safeCategory}".
Keep prompts and options crisp and quick to read. Include 1 short clue in clues, exactly 4 options, correctAnswer matching an option exactly, and 1 crisp funFact sentence.
${languageDirective}`,
      'mystery-clues': `Create 4 fun "Guess the Mystery" rounds in "${safeCategory}" (famous figures, inventions, wonders, or events).
For each round, provide 3 short progressive clues (hardest to easiest) WITHOUT naming the answer, 4 short options, exact correctAnswer, and 1 crisp funFact sentence.
${languageDirective}`,
      'riddle-duel': `Create 5 clever, fast riddles themed around "${safeCategory}".
Keep each riddle crisp with 1 short clue in clues, 4 short options, exact correctAnswer, and 1 crisp funFact sentence.
${languageDirective}`,
    };

    return promptByGame[safeGame] || promptByGame['trivia-blitz'];
  };

  // Fun Mode Challenge Generator (Fast non-streaming fallback)
  app.post('/api/fun/generate', async (req: Request, res: Response) => {
    const {
      game = 'trivia-blitz',
      category = 'Science & Space',
      language = 'english',
    } = req.body || {};
    const safeGame =
      game === 'mystery-clues' || game === 'riddle-duel' ? game : 'trivia-blitz';
    const safeCategory = String(category || 'Science & Space').slice(0, 80);
    const safeLanguage =
      language === 'urdu' || language === 'hindi' ? language : 'english';

    try {
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) await sleep(250);
        try {
          const response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: buildFunPrompt(safeGame, safeCategory, safeLanguage),
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  items: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        prompt: { type: Type.STRING },
                        clues: { type: Type.ARRAY, items: { type: Type.STRING } },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctAnswer: { type: Type.STRING },
                        funFact: { type: Type.STRING },
                      },
                      required: ['id', 'prompt', 'clues', 'options', 'correctAnswer', 'funFact'],
                    },
                  },
                },
                required: ['title', 'items'],
              },
            },
          });

          const parsed = JSON.parse((response.text ?? '{}').trim());
          res.json(parsed);
          return;
        } catch (err) {
          lastErr = err;
          if (!isTransientError(err)) throw err;
        }
      }
      throw lastErr || new Error('Could not generate fun challenge.');
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Streaming Fun Mode Challenge Generator (SSE: opens Game Question #1 immediately)
  app.post('/api/fun/stream', async (req: Request, res: Response) => {
    const {
      game = 'trivia-blitz',
      category = 'Science & Space',
      language = 'english',
    } = req.body || {};
    const safeGame =
      game === 'mystery-clues' || game === 'riddle-duel' ? game : 'trivia-blitz';
    const safeCategory = String(category || 'Science & Space').slice(0, 80);
    const safeLanguage =
      language === 'urdu' || language === 'hindi' ? language : 'english';

    setupSseHeaders(req, res);

    let aborted = false;
    res.on('close', () => {
      if (!res.writableEnded) aborted = true;
    });

    const sendEvent = (event: string, data: unknown) => {
      if (aborted || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const funAttempts: StreamAttemptSpec[] = [
        { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 6000 },
        { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, timeoutMs: 7000 },
        { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 8000 },
      ];

      const scanner = createJsonArrayStreamScanner<Record<string, unknown>>('items');
      let emittedCount = 0;

      const opened = await openHedgedFirstChunkStream(
        funAttempts,
        (spec, signal) =>
          ai.models.generateContentStream({
            model: spec.model,
            contents: buildFunPrompt(safeGame, safeCategory, safeLanguage),
            config: {
              abortSignal: signal,
              thinkingConfig: { thinkingLevel: spec.level },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  items: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        prompt: { type: Type.STRING },
                        clues: { type: Type.ARRAY, items: { type: Type.STRING } },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctAnswer: { type: Type.STRING },
                        funFact: { type: Type.STRING },
                      },
                      required: ['id', 'prompt', 'clues', 'options', 'correctAnswer', 'funFact'],
                    },
                  },
                },
                required: ['title', 'items'],
              },
            },
          }),
        res,
        2400
      );

      const handleChunk = (chunk: StreamChunk) => {
        if (!chunk.text) return;
        const completed = scanner.pushChunk(chunk.text);
        for (const item of completed) {
          emittedCount++;
          sendEvent('item', { item });
        }
      };

      try {
        handleChunk(opened.firstChunk);
        while (!aborted) {
          const next = await opened.iterator.next();
          if (next.done) break;
          handleChunk(next.value);
        }
      } finally {
        opened.release();
      }

      const fullJson = scanner.getFullJson();

      if (emittedCount === 0 && !aborted) {
        const fallbackItems = Array.isArray(fullJson.items) ? fullJson.items : [];
        if (fallbackItems.length > 0) {
          for (const item of fallbackItems) {
            emittedCount++;
            sendEvent('item', { item });
          }
        } else {
          throw new Error('Could not generate fun challenge.');
        }
      }

      if (!aborted) {
        sendEvent('done', {
          title: typeof fullJson.title === 'string' ? fullJson.title : safeCategory,
          count: emittedCount,
        });
        res.end();
      }
    } catch (error) {
      const formatted = formatApiError(error);
      sendEvent('error', { message: formatted.message, status: formatted.status });
      if (!res.writableEnded) res.end();
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RedInk Tutor server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

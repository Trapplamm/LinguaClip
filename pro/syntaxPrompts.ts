import { syntaxLanguage, syntaxSystemPrompt } from '../utils/syntaxLanguage';
import { chat } from '../utils/aiClient';
import { parseSyntaxResponse } from '../utils/syntaxCache';

export async function askSyntax(texts: string[], signal: AbortSignal, language?: string | null) {
  const deadline = new AbortController();
  const abort = () => deadline.abort();
  if (signal.aborted) abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 120_000);
  try {
    const { content, usage } = await chat({
      feature: 'translate',
      messages: [
        { role: 'system', content: syntaxSystemPrompt(syntaxLanguage(texts, language)) },
        { role: 'user', content: JSON.stringify(texts) },
      ],
      signal: deadline.signal,
      json: true,
      timeoutMs: 120_000,
      retries: 1,
    });
    const detected = syntaxLanguage(texts, language);
    return { lines: parseSyntaxResponse(content, texts).map(line => line && detected !== 'auto' ? { ...line, language: detected } : line), usage };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

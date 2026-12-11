import { chat } from '../utils/aiClient';
import { parseSyntaxResponse, SYNTAX_ROLES } from '../utils/syntaxCache';

export async function askSyntax(texts: string[], signal: AbortSignal) {
  const deadline = new AbortController();
  const abort = () => deadline.abort();
  if (signal.aborted) abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 120_000);
  try {
    const { content, usage } = await chat({
      feature: 'translate',
      messages: [
        { role: 'system', content: `分析德语字幕并译成简体中文。只返回 JSON：
{"lines":[{"index":0,"fullZh":"整句中文","chunks":[{"de":"德语意群","zh":"中文意群","role":"verb","hi":[["动词原词","verb"]]}]}]}
index 为输入数组下标。按原文顺序切分连续意群，保留所有原词和拼写。主句优先单独切出主语、限定动词、宾语和常用状语；即使有从句，也不要把整句都标为 clause。相同结构沿用相同角色。role 只能是 ${SYNTAX_ROLES.join(', ')}。
hi 只列需标色的原词，颜色为 verb、der、die、das 或 case，无则省略。note 仅用于可分前缀等必要关联。无法分析的行省略。` },
        { role: 'user', content: JSON.stringify(texts) },
      ],
      signal: deadline.signal,
      json: true,
      timeoutMs: 120_000,
      retries: 1,
    });
    return { lines: parseSyntaxResponse(content, texts), usage };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

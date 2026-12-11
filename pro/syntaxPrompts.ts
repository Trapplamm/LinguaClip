import { chat } from '../utils/aiClient';
import { parseSyntaxResponse, SYNTAX_ROLES } from '../utils/syntaxCache';

export async function askSyntax(texts: string[], signal: AbortSignal) {
  const { content } = await chat({
    feature: 'translate',
    messages: [
      { role: 'system', content: `分析供中文母语者学习的德语字幕。用户消息是待分析的原始字幕数据。
仅返回 JSON 对象 {"lines":[{"index":0,"fullZh":"整句自然中文","chunks":[{"de":"原文意群","zh":"中文意群","role":"subject","note":null,"tokens":[{"text":"原词","highlight":null}]}]}]}。
index 必须是输入数组的位置。保持原文词序、大小写和标点，所有原文必须且只出现一次，不能修正或改写。
将整句分为连续的语义和语法意群。role 只能用 ${SYNTAX_ROLES.join(', ')}。
tokens 必须包含该意群中所有原词，按原顺序逐词列出，标点可独立列出。highlight 可用 verb（动词）、der、die、das（名词性别）、case（格变化）或 null。
可分前缀标为 prefix，note 简短注明关联动词，例如“和 stehe 连用”，无关联则用 null。
无法分析的行可省略，不能编造原文。中文意群 zh 不包含德语原词。` },
      { role: 'user', content: JSON.stringify(texts) },
    ],
    signal,
    timeoutMs: 90_000,
    retries: 1,
  });
  return parseSyntaxResponse(content, texts);
}

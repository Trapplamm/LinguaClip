import { detectLang } from './langDetect';

// Detection stays local. Unknown and mixed-language lines are resolved inside the analysis request.
export function syntaxLanguage(texts: string[], preferred?: string | null): string {
  if (preferred && /^[a-z]{2,3}(?:-[a-zA-Z]{2,4})?$/.test(preferred)) return preferred;
  const text = texts.join(' ');
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja';
  if (/\p{Script=Hangul}/u.test(text)) return 'ko';
  if (/\p{Script=Han}/u.test(text)) return 'zh';
  if (/\p{Script=Cyrillic}/u.test(text)) return 'auto';
  if (/\p{Script=Arabic}/u.test(text)) return 'auto';
  return detectLang(texts) ?? 'auto';
}

export function syntaxSystemPrompt(language: string): string {
  const rules: Record<string, string> = {
    de: '德语：可分动词/前缀分标 verb/prefix，用 note 关联；冠词可 hi 标 der/die/das。',
    en: '英语：短语动词、固定搭配保持完整，区分主语/谓语/宾语/补语。',
    fr: '法语：保留代词、否定及复合时态关联，不把名词性别套作德语冠词。',
    es: '西语：允许主语省略；保留代词、动词变位和固定介词搭配。',
    ja: '日语：按文节切分，识别主题、助词、宾语和句末谓语，不补写省略主语。',
    ko: '韩语：保留助词与谓语词尾，按实际语序识别主题和宾语。',
  };
  return `按字幕实际语言拆意群并译简体中文。语言提示 ${language}，先识别每行语言，混合句分别处理。
仅 JSON：{"lines":[{"index":0,"fullZh":"整句译文","chunks":[{"de":"原文意群","zh":"意群译文","role":"subject"}]}]}
de 存任意语言原文；保留原序及全部原词，按主谓宾等连续语义块切分，不逐词翻译或整句塞 clause。
role：subject,verb,prefix,object,object_acc,object_dat,prep_phrase,adverb,conjunction,clause,complement,particle,other。
${rules[language] ?? '依该语言语法标角色，不强套德语格和冠词。'}
verb 块本地高亮，省 hi；其他块仅必要时加 hi:[["原词","verb或case"]]。note 仅关联难点时加。省 tokens、空字段和解释；失败行省略。`;
}

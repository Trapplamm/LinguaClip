import { useEffect, useMemo } from 'react';
import { usePhraseDrag } from '../hooks/usePhraseDrag';
import { useT } from '../utils/i18n';
import { getLooked, lookedKey, useLookedVersion } from '../utils/readLooked';
import { getVocabMarks } from '../utils/storage';
import { syntaxTone, syntaxWordStyles, type SyntaxHighlight, type SyntaxLine, type SyntaxPalette } from '../utils/syntaxCache';
import { getWordTokens, tokenizeText, TokenType } from '../utils/textTokenizer';
import { ensureVocabLoaded, getVocabMarkKindAutoSync, useVocabVersion } from '../utils/vocabBrain';

const colors: Record<string, [string, string]> = {
  sky: ['44 103 150', '#bae6fd'], orange: ['151 76 32', '#fed7aa'], amber: ['136 91 22', '#fde68a'],
  rose: ['138 49 77', '#fecdd3'], violet: ['101 64 153', '#ddd6fe'], emerald: ['30 113 84', '#a7f3d0'],
  cyan: ['29 112 131', '#a5f3fc'], lime: ['84 110 39', '#d9f99d'], indigo: ['71 75 146', '#c7d2fe'],
  slate: ['74 85 104', '#e2e8f0'],
};
export const syntaxTint = (tone: string, alpha: number) => `rgb(${colors[tone][0]} / ${alpha})`;

const highlights: Record<SyntaxHighlight, string> = {
  verb: 'text-orange-300', der: 'text-sky-300', die: 'text-pink-300', das: 'text-emerald-300',
  case: 'text-yellow-200 font-semibold',
};

type Props = {
  line: SyntaxLine;
  text: string;
  videoId?: string;
  palette: SyntaxPalette;
  onWord: (word: string) => void;
  onLookup?: (phrase: string) => void;
  onPress?: () => void;
  onCancel?: () => void;
  wrong?: ReadonlySet<number>;
  marks?: readonly { from: number; to: number; hot: boolean }[];
  centered?: boolean;
  watch?: boolean;
};

export function SyntaxChunks({ line, text, videoId, palette, onWord, onLookup = onWord, onPress, onCancel, wrong, marks, centered, watch }: Props) {
  const t = useT();
  const vocabMarks = getVocabMarks();
  useVocabVersion();
  useLookedVersion();
  useEffect(() => { if (vocabMarks) void ensureVocabLoaded(); }, [vocabMarks]);
  const seen = new Set(videoId ? getLooked(videoId) : []);
  const tokens = useMemo(() => tokenizeText(text), [text]);
  const words = useMemo(() => getWordTokens(tokens), [tokens]);
  const styles = useMemo(() => syntaxWordStyles(line, words.map(w => w.value)), [line, words]);
  const { bind, inSel } = usePhraseDrag((a, b) => {
    if (words[a] && words[b]) onLookup(tokens.slice(words[a].index, words[b].index + 1).map(w => w.value).join(''));
  }, onPress, onCancel);
  const size = (base: string) => watch ? `calc(${base} * var(--watch-syntax-scale, 1))` : undefined;
  let offset = 0;
  const offsets = tokens.map(token => { const from = offset; offset += token.value.length; return from; });
  let index = 0;
  return (
    <div data-syntax-chunks data-lookup-line className={`min-w-0 max-w-full ${centered ? 'text-center' : ''}`}>
      <div style={{ gap: size('8px') }} className={`flex flex-wrap gap-1.5 ${centered ? 'justify-center' : ''}`}>
        {line.chunks.map((chunk, i) => {
          const tone = syntaxTone(palette, chunk.role, i);
          return (
            <div key={i} className="max-w-full rounded-lg bg-black/80 text-white">
              <div className="h-full max-w-full rounded-lg px-2.5 py-1.5" style={{ backgroundColor: syntaxTint(tone, 0.42), paddingBlock: size('7px'), paddingInline: size('12px') }}>
                <div lang="de" style={{ fontSize: size('clamp(20px, 2.3vw, 32px)') }} className="font-serif text-lg leading-snug break-words">
                  {tokenizeText(chunk.de).map(token => {
                    if (token.type !== TokenType.WORD) return <span key={token.index}>{token.value}</span>;
                    const at = index++;
                    const highlight = styles[at]?.highlight;
                    const kind = vocabMarks ? getVocabMarkKindAutoSync(token.value, false, 'de') : null;
                    const marked = seen.has(lookedKey(token.value, false));
                    const missed = wrong?.has(at) || kind === 'listenMissed';
                    const sourceWord = words[at];
                    const from = sourceWord ? offsets[sourceWord.index] : 0;
                    const phrase = sourceWord && marks?.filter(m => m.from < from + sourceWord.value.length && m.to > from);
                    const phraseClass = phrase?.some(m => m.hot) ? 'font-semibold decoration-2 decoration-rose-300 underline underline-offset-4'
                      : phrase?.length ? 'underline decoration-2 underline-offset-4' : '';
                    return (
                      <button key={token.index} type="button" {...bind(at)} title={t(missed ? 'vocab.listenMissedHint' : marked ? 'watch.lookedBefore' : kind ? 'vocab.learningHint' : 'common.lookup')}
                        className={`pointer-events-auto rounded-sm hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${highlight ? highlights[highlight] : ''} ${inSel(at) ? 'bg-white/25' : ''} ${phraseClass} ${missed || marked ? 'underline decoration-dotted underline-offset-4' : kind ? 'underline underline-offset-4 decoration-white/60' : ''}`}
                        onClick={e => { e.currentTarget.blur(); onWord(token.value); }}>{token.value}</button>
                    );
                  })}
                </div>
                <div lang="zh-Hans" className="text-xs leading-snug" style={{ color: colors[tone][1], fontSize: size('clamp(13px, 1.3vw, 17px)') }}>
                  {chunk.zh}{chunk.note && <span className="pl-1 opacity-90">（{chunk.note}）</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {(line.chunks.length !== 1 || line.chunks[0].zh.trim().replace(/[。！？.!?]+$/, '') !== line.fullZh.trim().replace(/[。！？.!?]+$/, '')) && (
        <p lang="zh-Hans" style={{ fontSize: size('clamp(15px, 1.5vw, 22px)') }} className={`mt-1.5 text-sm leading-snug ${centered ? 'inline-block rounded-md bg-black/80 px-2.5 py-1 text-white' : 'text-ink'}`}>{line.fullZh}</p>
      )}
    </div>
  );
}

/** Keep answer text and notes out of the DOM while the learner is typing. */
export function SyntaxHints({ line, palette }: { line: SyntaxLine; palette: SyntaxPalette }) {
  return (
    <div data-syntax-hints lang="zh-Hans" className="flex flex-wrap justify-center gap-1.5 text-sm text-ink">
      {line.chunks.map((chunk, i) => (
        <span key={i} className="rounded px-2 py-1" style={{ backgroundColor: syntaxTint(syntaxTone(palette, chunk.role, i), 0.22) }}>{chunk.zh.replace(/\p{Script=Latin}+[\p{Script=Latin}\p{M}'’]*/gu, '…')}</span>
      ))}
    </div>
  );
}

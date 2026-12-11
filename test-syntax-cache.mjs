import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const compiled = await build({
  stdin: {
    contents: `
      export * from './utils/syntaxCache';
      export { chatExtras } from './utils/aiConfig';
      export { chat } from './utils/aiClient';
      export { hashTransSrt } from './utils/transCache';
      export { SyntaxChunks, SyntaxHints } from './components/SyntaxChunks';
      export { createElement } from 'react';
      export { renderToStaticMarkup } from 'react-dom/server';
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  packages: 'external',
  format: 'cjs',
  write: false,
});
const mod = { exports: {} };
const load = createRequire(import.meta.url);
const React = load('react');
// Use the client store snapshot as a fixture for server-rendering these desktop-only components.
const renderRequire = id => id === '@tauri-apps/plugin-http' ? { fetch: (...args) => globalThis.fetch(...args) } : id === 'react' ? {
  ...React,
  useSyncExternalStore: (subscribe, get, server = get) => React.useSyncExternalStore(subscribe, get, server),
} : load(id);
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, renderRequire);
const { estimateSyntaxRun, parseSyntaxResponse, makeSyntaxCache, mergeSyntaxLines, readSyntaxCache, syntaxTone, syntaxWordStyles,
  hashTransSrt, SyntaxChunks, SyntaxHints, createElement, renderToStaticMarkup } = mod.exports;

const texts = ['Ich stehe früh auf.', 'Der Zug fährt.'];
const chunk = (de, zh, role, highlight = null, note = null) =>
  ({ de, zh, role, note, tokens: [{ text: de, highlight }] });
const first = { fullZh: '我早起。', chunks: [
  chunk('Ich', '我', 'subject'), chunk('stehe', '起', 'verb', 'verb'),
  chunk('früh', '早', 'adverb'), chunk('auf.', '起来', 'prefix', null, '和 stehe 连用'),
] };
const second = { fullZh: '火车开了。', chunks: [
  { de: 'Der Zug', zh: '火车', role: 'subject', tokens: [{ text: 'Der', highlight: 'der' }, { text: 'Zug' }], note: null },
  chunk('fährt.', '开了', 'verb', 'verb'),
] };
const response = lines => JSON.stringify({ lines });
const rows = [{ index: 1, ...second }, { index: 0, ...first }];
const fixture = parseSyntaxResponse('```json\n' + response(rows) + '\n```', texts);
assert.ok(fixture.every(Boolean));
assert.equal(fixture[0].chunks[3].note, '和 stehe 连用');
assert.deepEqual(parseSyntaxResponse('<invalid>', texts), [null, null]);
assert.deepEqual(parseSyntaxResponse(response([rows[0], { index: 0, fullZh: '错误' }]), texts), [null, fixture[1]]);
assert.deepEqual(parseSyntaxResponse(response([rows[0], rows[0], rows[1]]), texts), [fixture[0], null]);
assert.deepEqual(parseSyntaxResponse(response([{ ...rows[1], chunks: [{ ...first.chunks[0], de: 'Du' }, ...first.chunks.slice(1)] }]), texts), [null, null]);
assert.deepEqual(parseSyntaxResponse(response([{ ...rows[1], chunks: [{ ...first.chunks[0], role: 'typo' }, ...first.chunks.slice(1)] }]), texts), [null, null]);

const data = makeSyntaxCache(texts, fixture);
assert.equal(data.srt, hashTransSrt(texts.join('\n')));
assert.deepEqual(data.lineHashes, texts.map(hashTransSrt));
const encoded = JSON.stringify(data);
assert.deepEqual(readSyntaxCache(encoded, texts), fixture);
assert.deepEqual(readSyntaxCache(encoded, [texts[0], 'Der Zug steht.']), [fixture[0], null]);
assert.deepEqual(readSyntaxCache(encoded, [...texts, 'Hallo.']), [...fixture, null]);
assert.deepEqual(readSyntaxCache('{', texts), [null, null]);
assert.deepEqual(readSyntaxCache(JSON.stringify({ ...data, lineHashes: ['x', ...data.lineHashes.slice(1)] }), texts), [null, fixture[1]]);
assert.deepEqual(mergeSyntaxLines([fixture[0], null], [null, fixture[1]]), fixture);
assert.deepEqual(mergeSyntaxLines(fixture, [fixture[1], null]), fixture);

assert.notEqual(syntaxTone('grammar', 'subject', 0), syntaxTone('grammar', 'verb', 0));
assert.equal(syntaxTone('grammar', 'verb', 0), syntaxTone('grammar', 'verb', 3));
assert.equal(new Set(Array.from({ length: 6 }, (_, i) => syntaxTone('sequence', 'verb', i))).size, 6);
assert.equal(syntaxTone('sequence', 'verb', 0), syntaxTone('sequence', 'subject', 6));
assert.deepEqual(syntaxWordStyles(fixture[0], ['Ich', 'stehe', 'früh', 'auf']).map(x => x.role), ['subject', 'verb', 'adverb', 'prefix']);
assert.deepEqual(syntaxWordStyles(fixture[0], ['Ich', 'gehe', 'früh', 'auf']), []);

const cards = renderToStaticMarkup(createElement(SyntaxChunks, {
  line: fixture[0], text: texts[0], palette: 'grammar', onWord() {}, wrong: new Set([2]), centered: true,
}));
assert.match(cards, /data-syntax-chunks/);
assert.match(cards, /data-phrase-i="3"/);
assert.match(cards, /text-orange-300/);
assert.match(cards, /underline-offset-4[^>]*>früh/);
assert.match(cards, /和 stehe 连用/);
assert.match(cards, /我早起。/);
const hints = renderToStaticMarkup(createElement(SyntaxHints, {
  line: { ...fixture[0], chunks: [{ ...fixture[0].chunks[0], zh: '我 Ich' }, ...fixture[0].chunks.slice(1)] },
  palette: 'sequence',
}));
assert.match(hints, /我 …/);
assert.doesNotMatch(hints, /Ich|stehe|früh|data-phrase|我早起。/);
const compact = {
  index: 0, fullZh: '我早起。', chunks: [
    { de: 'Ich', zh: '我', role: 'subject' },
    { de: 'stehe', zh: '起', role: 'verb', hi: [['stehe', 'verb'], ['typo', 'verb']] },
    { de: 'früh', zh: '早', role: 'adverb' },
    { de: 'auf', zh: '起来', role: 'prefix', note: '和 stehe 连用' },
  ],
};
const [short] = parseSyntaxResponse('说明 {无效}\n' + response([compact]) + '\n附注', texts);
assert.equal(short.chunks[1].tokens[0].highlight, 'verb');
assert.equal(short.chunks[0].tokens[0].highlight, null);
assert.ok(parseSyntaxResponse(response([compact]), ['Ich — stehe   früh auf.'])[0]);
assert.deepEqual(parseSyntaxResponse(response([{ ...compact, chunks: [{ ...compact.chunks[0], de: 'Du' }, ...compact.chunks.slice(1)] }]), texts), [null, null]);
assert.ok(Buffer.byteLength(response([compact])) < Buffer.byteLength(response([{ index: 0, ...first }])));

const { chat, chatExtras } = mod.exports;
const deepSeek = 'https://api.deepseek.com/v1';
for (const feature of ['translate', 'cloze', 'segment', 'keywords', 'phrases', 'syntax']) {
  assert.deepEqual(chatExtras(deepSeek, 'deepseek-flash', feature), { thinking: { type: 'disabled' } });
}
for (const model of ['deepseek-v4-pro', 'deepseek-reasoner']) assert.deepEqual(chatExtras(deepSeek, model, 'translate'), {});
assert.deepEqual(chatExtras(deepSeek, 'deepseek-flash', 'lookup'), {});
assert.deepEqual(chatExtras('https://example.com/api.deepseek.com', 'deepseek-flash', 'translate'), {});
const previousFetch = globalThis.fetch;
const seen = [];
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => key === 'linguaclip_ai_config' ? JSON.stringify({ baseUrl: deepSeek, apiKey: 'sk-fixture', model: 'deepseek-flash' }) : null,
  setItem() {},
} });
try {
  globalThis.fetch = async (_url, init) => {
    seen.push(JSON.parse(init.body));
    return seen.length === 1 ? new Response('unknown field thinking', { status: 422 }) :
      Response.json({ choices: [{ message: { content: '{"lines":[]}' } }] });
  };
  await chat({ feature: 'translate', json: true, messages: [{ role: 'user', content: 'JSON' }] });
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[0].thinking, { type: 'disabled' });
  assert.equal('thinking' in seen[1], false);
  assert.deepEqual(seen[1].response_format, seen[0].response_format);
} finally {
  globalThis.fetch = previousFetch;
  delete globalThis.localStorage;
}
assert.deepEqual(estimateSyntaxRun(['Guten Morgen.', ' '], [first]), { total: 1, missing: 0, low: 0, high: 0 });
const estimate = estimateSyntaxRun(['Guten Morgen.', 'Wie geht es dir?'], [first, null]);
assert.equal(estimate.total, 2);
assert.equal(estimate.missing, 1);
assert.ok(estimate.low > 0 && estimate.high > estimate.low);
console.log('test-syntax-cache: all passed');

import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const compiled = await build({
  stdin: {
    contents: `
      export * from './utils/syntaxCache';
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
const renderRequire = id => id === 'react' ? {
  ...React,
  useSyncExternalStore: (subscribe, get, server = get) => React.useSyncExternalStore(subscribe, get, server),
} : load(id);
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, renderRequire);
const { parseSyntaxResponse, makeSyntaxCache, mergeSyntaxLines, readSyntaxCache, syntaxTone, syntaxWordStyles,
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
console.log('test-syntax-cache: all passed');

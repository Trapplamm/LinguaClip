// Opt-in fixture for localhost browser review. Production Tauri never imports this module.
import { saveVideoToDB, getAllVideosFromDB } from '../../../utils/fileSystemAccess';
import { saveMockPic } from '../../browserMock/helpers';
import { addLooked } from '../../../utils/readLooked';
import { setLastWay } from '../../../utils/storage';
import { setLang } from '../../../utils/i18n';
import { applyTheme } from '../../../utils/theme';
import { makeSyntaxCache, parseSyntaxLine, type SyntaxRole } from '../../../utils/syntaxCache';
import { addLine, addWord } from '../../../utils/review';
import { recordLedgerMetric, recordLedgerTick } from '../../../utils/growthLedger';

const ids = ['de000001', 'de000002', 'de000003'];
const media = '/dev/fixtures/local-preview/speyer.mp4';
const cue = [
  ['Ich bin heute in Speyer.', '我今天在施派尔。', [['Ich', '我', 'subject'], ['bin', '在', 'verb'], ['heute', '今天', 'adverb'], ['in Speyer.', '在施派尔', 'prep_phrase']]],
  ['Die Stadt liegt am Rhein.', '这座城市位于莱茵河畔。', [['Die Stadt', '这座城市', 'subject'], ['liegt', '位于', 'verb'], ['am Rhein.', '莱茵河畔', 'prep_phrase']]],
  ['Ich möchte durch die Stadt bummeln.', '我想在城里逛逛。', [['Ich', '我', 'subject'], ['möchte', '想', 'verb'], ['durch die Stadt', '在城里', 'prep_phrase'], ['bummeln.', '逛逛', 'verb']]],
  ['Heute kaufen wir ein.', '我们今天去购物。', [['Heute', '今天', 'adverb'], ['kaufen', '买', 'verb'], ['wir', '我们', 'subject'], ['ein.', '购物', 'prefix']]],
] satisfies [string, string, [string, string, SyntaxRole][]][];

export async function seedIvoryPreview(cache: (id: string, data: unknown) => void): Promise<void> {
  const lines = cue.map(([text]) => text);
  const analyzed = cue.map(([text, fullZh, items]) => parseSyntaxLine({
    fullZh, chunks: items.map(([de, zh, role]) => ({ de, zh, role, hi: role === 'verb' ? [[de.replace(/\.$/, ''), 'verb']] : [] })),
  }, text));
  const subtitleText = lines.map((line, i) => `${i + 1}\n00:00:${String(i * 4).padStart(2, '0')},000 --> 00:00:${String((i + 1) * 4).padStart(2, '0')},000\n${line}`).join('\n\n');
  const existing = await getAllVideosFromDB();
  if (!existing.length) {
    const now = Date.now();
    for (const [i, displayName] of ['Speyer · 德语街头课', 'Schuhkauf · 买鞋', 'Picknick · 野餐'].entries()) {
      const id = ids[i];
      await saveVideoToDB({ id, displayName, videoPath: media, videoFileName: displayName + '.mp4', subtitleFileName: displayName + '.srt',
        subtitleText, lang: 'de', currentSubtitleIndex: 0, currentSectionIndex: 0, totalSubtitles: lines.length, completionRate: 0,
        dateAdded: now - i * 1000, lastPracticed: now - i * 1000, totalPracticeTime: 0 });
      setLastWay(id, i === 0 ? 'read' : i === 1 ? 'watch' : 'all');
    }
    addLooked('de000001', 'eigentlich', false);
    const ref = { videoId: 'de000001', videoName: 'Speyer · 德语街头课', text: lines[0], start: 0, end: 4 };
    await addLine(ref, 'saved');
    await addWord(ref, 'heute', '今天', lines[0]);
    await recordLedgerTick('watch', 1260, 'de');
    await recordLedgerTick('read', 300, 'de');
    localStorage.setItem('linguaclip_today', JSON.stringify({ date: new Date().toLocaleDateString('sv'), sec: 1560, lines: 2 }));
    await recordLedgerMetric('wordsRead', 745, 'de');
    await recordLedgerMetric('linesDone', 2, 'de');
    if (!localStorage.getItem('linguaclip_lang')) setLang('zh');
    if (!localStorage.getItem('linguaclip_theme')) localStorage.setItem('linguaclip_theme', 'light');
    applyTheme();
  }
  if (!existing.length || existing.some(record => record.id === ids[0] && record.videoPath === media)) {
    const now = Date.now();
    const more = { lang: 'de' as const, currentSubtitleIndex: 0, currentSectionIndex: 0, totalSubtitles: lines.length,
      completionRate: 0, dateAdded: now - 10000, lastPracticed: now - 10000, totalPracticeTime: 0 };
    const audioId = 'de000004';
    if (!existing.some(record => record.id === audioId)) {
      await saveVideoToDB({ ...more, id: audioId, displayName: 'L2 LV A · 德语精听', mediaKind: 'audio',
      videoPath: '/dev/fixtures/local-preview/speyer-audio.mp3', videoFileName: 'L2 LV A.mp3', subtitleFileName: 'L2 LV A.srt', subtitleText,
      podcast: { show: '德语精听', feed: 'linguaclip:local-preview', guid: audioId, name: 'L2 LV A', image: '/dev/fixtures/local-preview/speyer.jpg' } });
      setLastWay(audioId, 'watch');
    }
    const picture = { image: 'd03e0000000000000000000000000001.jpg', items: [{ slot: 1, word: 'Straße', article: 'die', meaning: '街道',
      box: [512, 16, 925, 412] as [number, number, number, number], sentence: 'Die Straße ist ruhig.', sentenceMeaning: '这条街很安静。' }],
      nextSlot: 2, rev: 1, level: 'daily' as const };
    if (!existing.some(record => record.id === 'img-de-ivory-preview')) {
      await saveVideoToDB({ ...more, id: 'img-de-ivory-preview', displayName: 'Straße · 图片学习', mediaKind: 'image',
      videoFileName: 'Straße.jpg', subtitleFileName: '', subtitleText: '', totalSubtitles: 0, picture });
    }
  }
  // Seed the volatile browser mock on every opted-in visit, never the real cache.
  if (!existing.length || existing.some(record =>
    (record.id === ids[0] && record.videoPath === media) ||
    (record.id === 'img-de-ivory-preview' && record.picture?.image === 'd03e0000000000000000000000000001.jpg'))) {
    saveMockPic('d03e0000000000000000000000000001.jpg', '/dev/fixtures/local-preview/speyer.jpg');
  }
  const fixtureIds = existing.length
    ? existing.filter(({ id, videoPath }) => ids.includes(id) && videoPath === media).map(({ id }) => id)
    : ids;
  for (const id of fixtureIds) cache(id, makeSyntaxCache(lines, analyzed));
}

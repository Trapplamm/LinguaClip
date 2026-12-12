import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink } from 'lucide-react';
import {
  AI_FEATURES, AI_PRESETS, getAIConfig, getCachedModels, isBadKey,
  listModels, migrateLegacySegmentModel, modelFor, normalizeBaseUrl, providerOf, setCachedModels, switchProvider,
  type AiFeature, type AiProvider, type AiTier,
} from '../utils/aiConfig';
import { clearUsage, getMonthUsage, getTodayTokens, isOverDailyCap } from '../utils/aiUsage';
import { openExternal } from '../utils/desktop';
import { Btn, Field, Seg, Stamp, inputCls } from './ui';
import SettingsFold from './SettingsFold';
import { highlightCls, SettingsCard, SettingsPageHeader } from './SettingsRows';
import { AiAfterImportFold } from './SettingsAIImport';
import SettingsPicture from './SettingsPicture';
import { SyncPairModal } from './SyncPairModal';
import { getSyncConfig } from '../utils/syncConfig';
import { useT, type DictKey } from '../utils/i18n';
import type { AIConfig } from '../types';
import { AiKind, LIMIT_DEFAULTS, LIMIT_MAX } from '../utils/aiLimit';

const LIMIT_KINDS: AiKind[] = ['segment', 'breakdown', 'cloze'];

const USAGE_FEAT_KEYS: Record<string, DictKey> = {
  lookup: 'm.aiFeat_lookup',
  breakdown: 'm.aiFeat_breakdown',
  translate: 'm.aiFeat_translate',
  segment: 'm.aiFeat_segment',
  cloze: 'm.aiFeat_cloze',
  keywords: 'm.aiFeat_keywords',
  picture: 'settingsAI.usageFeat_picture',
  tutor: 'settingsAI.usageFeat_tutor',
  rewrite: 'settingsAI.usageFeat_rewrite',
  story: 'settingsAI.usageFeat_story',
  guide: 'settingsAI.usageFeat_guide',
  speak: 'settingsAI.usageFeat_speak',
};

// Models are picked from the provider's own list ("Fetch models"), or typed when manual mode is on.
// A plain <select>: WKWebView does not pop a datalist open; any saved model outside the list stays selectable.
const ModelPicker: React.FC<{
  value: string;
  onChange: (value: string) => void;
  models: string[];
  emptyLabel: string;
  manual?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}> = ({ value, onChange, models, emptyLabel, manual, placeholder, ariaLabel }) => manual ? (
  <input
    type="text"
    aria-label={ariaLabel}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className={`${inputCls} font-mono`}
    placeholder={placeholder ?? emptyLabel}
  />
) : (
  <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} font-mono`}>
    <option value="">{emptyLabel}</option>
    {(value && !models.includes(value) ? [value, ...models] : models).map((m) => <option key={m} value={m}>{m}</option>)}
  </select>
);

export interface SettingsAIProps {
  config: AIConfig;
  onPatch: (patch: Partial<AIConfig>) => void;
  onReplace: (next: AIConfig) => void;
  cachedModels?: string[];
  onModelsFetched?: (models: string[]) => void;
  advancedOpen?: boolean;
  onAdvancedOpenChange?: (open: boolean) => void;
  importOpen?: boolean;
  onImportOpenChange?: (open: boolean) => void;
  pictureOpen?: boolean;
  onPictureOpenChange?: (open: boolean) => void;
  onSaved?: () => void;
  highlightId?: string | null;
}

// Settings → AI (docs/settings.md, docs/ai-providers.md):
// Top optional banner (quiet "ready" bar once connected), Connection card (provider / URL / key / fast model),
// folded Model tiers + usage + advanced (incl. segment model), and folded Auto-tidy after import (6 switches).
const SettingsAI: React.FC<SettingsAIProps> = ({
  config,
  onPatch,
  onReplace,
  cachedModels,
  onModelsFetched,
  advancedOpen,
  onAdvancedOpenChange,
  importOpen,
  onImportOpenChange,
  pictureOpen,
  onPictureOpenChange,
  onSaved,
  highlightId = null,
}) => {
  const t = useT();
  const [localModels, setLocalModels] = useState<string[]>(() => getCachedModels());
  const [pairOpen, setPairOpen] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [fetchedCount, setFetchedCount] = useState<number | null>(null);
  const [manualModel, setManualModel] = useState(false);
  const [, setUsageVer] = useState(0);
  // Bumped on every provider switch, fetch, and unmount so stale responses are dropped.
  const genRef = useRef(0);
  useEffect(() => () => { genRef.current += 1; }, []);

  const models = cachedModels ?? localModels;
  const provider = providerOf(config);
  const preset = provider === 'custom' ? null : AI_PRESETS[provider];
  const apiKey = config.apiKey ?? '';
  const effectiveUrl = preset ? (config.baseUrl?.trim() || preset.baseUrl) : (config.baseUrl ?? '');
  const badKey = !!apiKey && isBadKey(apiKey);
  const fastModel = config.tiers?.fast || config.model || '';
  const tutorModel = config.tiers?.tutor?.trim() ? config.tiers.tutor : (config.segmentModel?.trim() || (config.tiers?.tutor ?? ''));
  const batchModel = config.tiers?.batch?.trim() ? config.tiers.batch : (config.segmentModel?.trim() || (config.tiers?.batch ?? ''));
  const segModel = config.featureModels?.segment ?? (config.tiers?.batch?.trim() ? '' : (config.segmentModel ?? ''));
  const canFetch = !!apiKey && !badKey && !!normalizeBaseUrl(effectiveUrl) && !fetching;
  const aiReady = !!apiKey && !badKey && !!normalizeBaseUrl(config.baseUrl) && AI_FEATURES.some((f) => !!modelFor(f, config));

  const now = Date.now();
  const monthUsage = getMonthUsage(now);
  const todayTokens = getTodayTokens(now);
  const overCap = isOverDailyCap(config, now);
  const limits = config.limits ?? {};

  const patchWithPreset = (p: Partial<AIConfig>) =>
    onPatch(preset && !config.baseUrl?.trim() ? { provider, baseUrl: preset.baseUrl, ...p } : p);

  const updateModels = (list: string[]) => {
    setCachedModels(list);
    setLocalModels(list);
    onModelsFetched?.(list);
  };

  const pickProvider = (next: AiProvider) => {
    if (next === provider) return;
    genRef.current += 1;
    setFetching(false);
    setFetchError('');
    setFetchedCount(null);
    setManualModel(false);
    const res = switchProvider(getAIConfig(), next, models);
    updateModels(res.models);
    onReplace(res.config);
  };

  const fetchModels = async () => {
    if (!canFetch) return;
    const mine = ++genRef.current;
    setFetching(true);
    setFetchError('');
    setFetchedCount(null);
    try {
      const list = await listModels(effectiveUrl, apiKey.trim(), false);
      if (mine !== genRef.current) return;
      if (preset && !config.baseUrl?.trim()) patchWithPreset({});
      updateModels(list);
      setFetchedCount(list.length);
    } catch (e) {
      if (mine !== genRef.current) return;
      setFetchError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mine === genRef.current) setFetching(false);
    }
  };

  const setFastModel = (v: string) => patchWithPreset({ model: v, tiers: { ...getAIConfig().tiers, fast: v } });
  const setTier = (tier: Exclude<AiTier, 'fast'>, v: string) => {
    const m = migrateLegacySegmentModel(getAIConfig());
    patchWithPreset({ tiers: { ...m.tiers, [tier]: v }, featureModels: m.featureModels, segmentModel: '' });
  };
  const setSegmentModel = (v: string) => {
    const cur = getAIConfig();
    const m = migrateLegacySegmentModel(cur);
    onPatch({
      featureModels: { ...m.featureModels, segment: v },
      ...(cur.segmentModel?.trim() ? { tiers: m.tiers, segmentModel: '' } : {}),
    });
  };
  const setFeatureModel = (feature: AiFeature, v: string) => patchWithPreset({ featureModels: { ...getAIConfig().featureModels, [feature]: v } });

  const advSummary = monthUsage.total > 0
    ? `${t('settings.fold.aiAdvSum')} · ${monthUsage.total.toLocaleString()} tokens`
    : t('settings.fold.aiAdvSum');

  return (
    <div id="settings-ai-connect" className="space-y-4 scroll-mt-6">
      <SettingsPageHeader title={t('settings.page.ai')} desc={t('settings.page.aiDesc')} />

      {aiReady ? (
        <div className="rounded-xl bg-shade border border-line px-4 py-2.5 flex items-center gap-2 text-xs text-mute">
          <CheckCircle2 size={14} className="text-ink shrink-0" aria-hidden />
          <span className="flex-1">{t('settingsAI.readyBar')}</span>
          <Btn id="s-ai-pair" type="button" size="sm" flat title={t('pair.sendAiHint')} onClick={() => setPairOpen(true)}>{t('pair.sendAi')}</Btn>
        </div>
      ) : (
        <div className="rounded-2xl bg-accent-soft border border-accent/25 px-5 py-4 space-y-1">
          <p className="text-sm font-semibold text-accent">{t('settingsAI.unlockTitle')}</p>
          <p className="text-xs text-ink/80 leading-relaxed">{t('settingsAI.unlockBody')}</p>
        </div>
      )}

      <SettingsCard title={t('settings.group.aiConnect')}>
        <div className="space-y-5">
          <div id="s-ai-provider" className={`scroll-mt-10 ${highlightCls(highlightId === 's-ai-provider')}`}>
            <Field
              label={t('settingsAI.provider')}
              hint={preset ? t('settingsAI.providerPresetHint', { label: preset.label }) : t('settingsAI.providerCustomHint')}
            >
              <Seg<AiProvider>
                size="sm"
                className="flex-wrap"
                value={provider}
                onChange={pickProvider}
                options={[
                  { value: 'openai', label: AI_PRESETS.openai.label },
                  { value: 'claude', label: AI_PRESETS.claude.label },
                  { value: 'gemini', label: AI_PRESETS.gemini.label },
                  { value: 'custom', label: t('settingsAI.providerCustom') },
                ]}
              />
            </Field>
          </div>

          {!preset && (
            <div id="s-ai-baseurl" className={`scroll-mt-10 ${highlightCls(highlightId === 's-ai-baseurl')}`}>
              <Field label={t('settingsAI.baseUrl')} hint={t('settingsAI.baseUrlHint')}>
                <input
                  type="text"
                  value={config.baseUrl ?? ''}
                  onChange={(e) => onPatch({ baseUrl: e.target.value, provider: 'custom' })}
                  className={`${inputCls} font-mono`}
                  placeholder="https://api.openai.com/v1"
                />
              </Field>
            </div>
          )}

          <div id="s-ai-key" className={`scroll-mt-10 ${highlightCls(highlightId === 's-ai-key')}`}>
            <Field
              label={t('settingsAI.apiKey')}
              right={preset && (
                <Btn type="button" size="sm" flat onClick={() => openExternal(preset.keysUrl).catch((err) => console.error(err))}>
                  <ExternalLink size={14} /> {t('settingsAI.getKey')}
                </Btn>
              )}
              hint={badKey ? <span className="text-accent">{t('settingsAI.apiKeyBad')}</span> : t('settingsAI.apiKeyHint')}
            >
              <input
                type="password"
                value={apiKey}
                onChange={(e) => patchWithPreset({ apiKey: e.target.value })}
                className={`${inputCls} font-mono`}
                placeholder={preset?.placeholder ?? t('settingsAI.apiKeyPlaceholder')}
              />
            </Field>
          </div>

          <div id="s-ai-fast" className={`scroll-mt-10 ${highlightCls(highlightId === 's-ai-fast')}`}>
            <Field
              label={t('settingsAI.tierFast')}
              right={(
                <span className="inline-flex items-center gap-1">
                  <Btn type="button" size="sm" flat onClick={() => setManualModel((m) => !m)}>
                    {manualModel ? t('settingsAI.pickFromList') : t('settingsAI.manualInput')}
                  </Btn>
                  <Btn type="button" size="sm" flat disabled={!canFetch} onClick={() => void fetchModels()}>
                    {fetching ? t('settingsAI.fetching') : t('settingsAI.fetchModels')}
                  </Btn>
                </span>
              )}
              hint={
                fetchError
                  ? <span className="text-accent">{t('settingsAI.fetchFailed')} {fetchError}</span>
                  : fetchedCount !== null
                    ? t('settingsAI.fetchedCount', { n: fetchedCount })
                    : t('settingsAI.tierFastHint')
              }
            >
              <ModelPicker
                ariaLabel={t('settingsAI.tierFast')}
                value={fastModel}
                onChange={setFastModel}
                models={models}
                manual={manualModel}
                placeholder={t('settingsAI.tierFastPlaceholder')}
                emptyLabel={models.length > 0 ? t('settingsAI.pickModel') : t('settingsAI.fetchFirst')}
              />
            </Field>
          </div>
        </div>
      </SettingsCard>

      <SettingsFold
        id="fold-ai-adv"
        title={t('settings.fold.aiAdv')}
        summary={advSummary}
        open={advancedOpen}
        onOpenChange={onAdvancedOpenChange}
      >
        <div className="space-y-6">
          <div className="grid gap-5 rounded-2xl border border-line bg-paper p-4 lg:grid-cols-3">
            <div id="s-ai-tutor" className={`scroll-mt-10 ${highlightCls(highlightId === 's-ai-tutor')}`}>
              <Field label={t('settingsAI.tierTutor')} hint={t('settingsAI.tierTutorHint')}>
                <ModelPicker
                  ariaLabel={t('settingsAI.tierTutor')}
                  value={tutorModel}
                  onChange={(v) => setTier('tutor', v)}
                  models={models}
                  manual={manualModel}
                  emptyLabel={t('settingsAI.useFastModel')}
                />
              </Field>
            </div>

            <div id="s-ai-batch" className={`scroll-mt-10 ${highlightCls(highlightId === 's-ai-batch')}`}>
              <Field label={t('settingsAI.tierBatch')} hint={t('settingsAI.tierBatchHint')}>
                <ModelPicker
                  ariaLabel={t('settingsAI.tierBatch')}
                  value={batchModel}
                  onChange={(v) => setTier('batch', v)}
                  models={models}
                  manual={manualModel}
                  emptyLabel={t('settingsAI.useFastModel')}
                />
              </Field>
            </div>

          <div id="s-ai-segment" className={`scroll-mt-10 ${highlightCls(highlightId === 's-ai-segment')}`}>
            <Field label={t('settingsAI.segmentModel')} hint={t('settingsAI.segmentModelHint')}>
              <ModelPicker
                ariaLabel={t('settingsAI.segmentModel')}
                value={segModel}
                onChange={setSegmentModel}
                models={models}
                manual={manualModel}
                emptyLabel={t('settingsAI.segmentModelPlaceholder')}
              />
            </Field>
          </div>
          </div>

          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section className="min-w-0 space-y-4 rounded-2xl border border-line bg-paper p-4">
          <div id="s-ai-usage" className={`space-y-3 scroll-mt-10 ${highlightCls(highlightId === 's-ai-usage')}`}>
            <div className="space-y-3 min-w-0">
              <h3 className="flex items-center gap-2 font-semibold text-accent">{t('settings.group.aiUsage')}</h3>
              <dl className="grid grid-cols-3 gap-2 rounded-xl border border-line bg-page p-2.5 text-xs">
                {([
                  ['settingsAI.inputTokens', monthUsage.input], ['settingsAI.outputTokens', monthUsage.output], ['settingsAI.requestCount', monthUsage.calls],
                ] as const).map(([label, value]) => <div key={label}><dt className="text-mute">{t(label)}</dt><dd className="font-mono text-base font-semibold text-ink">{value.toLocaleString()}</dd></div>)}
              </dl>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold text-ink font-mono">{monthUsage.total.toLocaleString()}</span>
                <span className="text-xs text-mute">tokens</span>
                {monthUsage.est && monthUsage.calls > 0 && (
                  <Stamp tone="white" className="bg-page border border-line">{t('settingsAI.usageEstimated')}</Stamp>
                )}
                {overCap && <Stamp tone="accent-soft">{t('settingsAI.dailyCapReached')}</Stamp>}
              </div>
              <p className="text-xs text-mute leading-relaxed">
                {monthUsage.calls > 0
                  ? t('settingsAI.usageDetail', {
                      input: monthUsage.input.toLocaleString(),
                      output: monthUsage.output.toLocaleString(),
                      today: todayTokens.toLocaleString(),
                    })
                  : t('settingsAI.usageEmpty')}
              </p>
              <dl className="divide-y divide-line rounded-xl border border-line bg-page px-3 text-xs">
                {Object.entries(USAGE_FEAT_KEYS).map(([feature, key]) => {
                  const entry = monthUsage.byFeature[feature];
                  return <div key={feature} className="flex justify-between gap-2 py-1.5"><dt>{t(key)}</dt><dd className="font-mono text-mute">{entry ? (entry.input + entry.output).toLocaleString() : '—'}</dd></div>;
                })}
              </dl>
            </div>
            {(monthUsage.calls > 0 || todayTokens > 0) && (
              <Btn type="button" size="sm" flat onClick={() => { clearUsage(); setUsageVer((v) => v + 1); }}>
                {t('settingsAI.usageClear')}
              </Btn>
            )}
          </div>

          <div id="s-ai-cap" className={`scroll-mt-10 ${highlightCls(highlightId === 's-ai-cap')}`}>
            <Field label={t('settingsAI.dailyCap')} hint={t('settingsAI.dailyCapHint')}>
              <input
                type="number"
                min={0}
                step={10000}
                value={config.dailyTokenCap ?? ''}
                placeholder={t('settingsAI.dailyCapPlaceholder')}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (!raw) { onPatch({ dailyTokenCap: undefined }); return; }
                  const n = parseInt(raw, 10);
                  onPatch({ dailyTokenCap: Number.isFinite(n) && n > 0 ? n : undefined });
                }}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>

          </section>
          <section className="min-w-0 divide-y divide-line rounded-2xl border border-line bg-paper px-4">
          <div id="s-ai-per-feature" className={`py-4 scroll-mt-10 ${highlightCls(highlightId === 's-ai-per-feature')}`}>
            <h3 className="mb-1 flex items-center gap-2 font-semibold text-accent">{t('settingsAI.perFeature')}</h3>
            <span className="block text-xs text-mute mb-3 leading-relaxed">{t('settingsAI.perFeatureHint')}</span>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {AI_FEATURES.map((f) => (
                <label key={f} className="grid grid-cols-[minmax(0,5rem)_minmax(0,1fr)] items-center gap-2">
                  <span className="text-xs text-mute">{t(`m.aiFeat_${f}`)}</span>
                  <ModelPicker
                    value={config.featureModels?.[f] ?? ''}
                    onChange={(v) => setFeatureModel(f, v)}
                    models={models}
                    manual={manualModel}
                    emptyLabel={t('settingsAI.followTier')}
                  />
                </label>
              ))}
            </div>
          </div>

          <div id="s-ai-limits" className={`py-4 scroll-mt-10 ${highlightCls(highlightId === 's-ai-limits')}`}>
            <h3 className="mb-2.5 flex items-center gap-2 font-semibold text-accent">{t('settingsAI.limits')}</h3>
            <div className="grid grid-cols-3 gap-3">
              {LIMIT_KINDS.map((kind) => (
                <div key={kind} className="min-w-0">
                  <label className="block">
                  <span className="block text-xs text-mute mb-1">{t(`settingsAI.limit_${kind}`)}</span>
                  <input
                    type="number"
                    min={1}
                    max={LIMIT_MAX}
                    step={1}
                    value={limits[kind] ?? ''}
                    placeholder={String(LIMIT_DEFAULTS[kind])}
                    onChange={(e) => {
                      const n = parseInt(e.target.value, 10);
                      const cur = getAIConfig().limits ?? {};
                      onPatch({ limits: { ...cur, [kind]: Number.isFinite(n) ? Math.min(Math.max(n, 1), LIMIT_MAX) : undefined } });
                    }}
                    className={`${inputCls} font-mono`}
                  />
                  </label>
                  <input type="range" aria-label={t('settingsAI.adjustLimit', { task: t(`settingsAI.limit_${kind}`) })}
                    min={1} max={LIMIT_MAX} step={1} value={limits[kind] ?? LIMIT_DEFAULTS[kind]}
                    onChange={e => onPatch({ limits: { ...getAIConfig().limits, [kind]: e.currentTarget.valueAsNumber } })}
                    className="mt-2 w-full accent-accent" />
                </div>
              ))}
            </div>
            <span className="block mt-1.5 text-xs text-mute leading-relaxed">{t('settingsAI.limitsHint', { max: LIMIT_MAX })}</span>
          </div>

          <div id="s-ai-temp" className={`py-4 scroll-mt-10 ${highlightCls(highlightId === 's-ai-temp')}`}>
            <Field label={<span className="flex items-center gap-2 font-semibold text-accent">{t('settingsAI.temperature')}</span>} right={String(config.temperature)} hint={t('settingsAI.temperatureHint')}>
              <input
                type="range"
                className="w-full accent-accent"
                min="0"
                max="2"
                step="0.1"
                value={config.temperature}
                onChange={(e) => onPatch({ temperature: parseFloat(e.target.value) })}
              />
            </Field>
          </div>
          </section>
          </div>
        </div>
      </SettingsFold>

      <AiAfterImportFold
        aiReady={aiReady}
        config={config}
        onPatch={onPatch}
        open={importOpen}
        onOpenChange={onImportOpenChange}
        highlightId={highlightId}
      />

      <SettingsPicture mainConfig={config} mainModels={models} open={pictureOpen} onOpenChange={onPictureOpenChange} highlightId={highlightId} onSaved={onSaved} />
      {pairOpen && <SyncPairModal config={getSyncConfig()} from="ai" onClose={() => setPairOpen(false)} />}
    </div>
  );
};

export default SettingsAI;

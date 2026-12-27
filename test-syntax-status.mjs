import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const { Children } = require('react');
const compiled = await build({
  entryPoints: ['components/SyntaxStatus.tsx'],
  bundle: true,
  external: ['react', 'react/jsx-runtime', '../utils/i18n', './ui'],
  platform: 'node',
  format: 'cjs',
  write: false,
});

// Render the notice with local hook state and commit effects between updates.
function mountStatus(props) {
  let state = [];
  let effect;
  let pendingEffect;
  let hookIndex;
  let changed;
  const hooks = {
    useState(initial) {
      const index = hookIndex++;
      if (!(index in state)) state[index] = initial;
      return [state[index], update => {
        const next = typeof update === 'function' ? update(state[index]) : update;
        changed ||= !Object.is(state[index], next);
        state[index] = next;
      }];
    },
    useLayoutEffect(run, deps) {
      if (!effect || deps.some((dep, index) => !Object.is(dep, effect.deps[index]))) pendingEffect = { run, deps };
    },
  };
  const module = { exports: {} };
  const imports = {
    react: hooks,
    '../utils/i18n': { useT: () => (key, values) => values ? `${key} ${values.done}/${values.total}` : key },
    './ui': {},
  };
  new Function('module', 'require', 'window', compiled.outputFiles[0].text)(module, id => imports[id] ?? require(id), globalThis);

  function unmount() {
    effect?.cleanup?.();
    effect = undefined;
    state = [];
  }

  function render(update) {
    props = { ...props, ...update };
    const notice = module.exports.SyntaxStatus(props);
    if (!notice) {
      unmount();
      return null;
    }
    let tree;
    do {
      changed = false;
      hookIndex = 0;
      pendingEffect = undefined;
      tree = notice.type(notice.props);
    } while (changed);
    if (pendingEffect) {
      effect?.cleanup?.();
      effect = { deps: pendingEffect.deps, cleanup: pendingEffect.run() };
    }
    return tree;
  }

  return { render, unmount };
}

function button(tree, label) {
  const children = Children.toArray(tree.props.children);
  if (tree.type === 'div') return button(children[0], label);
  const control = children.find(child => child.type === 'button' && (child.props['aria-label'] ?? child.props.children) === label);
  assert.ok(control, `Missing button: ${label}`);
  assert.match(control.props.className, /\bpointer-events-auto\b/);
  return control.props;
}

const partial = { done: 1678, total: 1680, loading: false, failed: true };
const running = { ...partial, loading: true, failed: false };
const overlayClassName = 'pointer-events-none';

test('a partial result can be closed immediately, and the old timer cannot hide the next notice', ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const first = mountStatus({ progress: partial, overlayClassName });
  const notice = first.render();
  assert.equal(notice.props.children.props.children[1].props.children, 'syntax.incomplete 1678/1680');
  mock.timers.tick(7000);
  button(notice, 'common.close').onClick();
  assert.equal(first.render(), null);

  const next = mountStatus({ progress: partial, overlayClassName });
  next.render();
  mock.timers.tick(1000);
  assert.ok(next.render());
  first.unmount();
  next.unmount();
});

test('only the watch overlay auto-hides a partial result after eight seconds', ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const watch = mountStatus({ progress: partial, overlayClassName });
  const inline = mountStatus({ progress: partial });
  watch.render();
  inline.render();
  mock.timers.tick(7999);
  assert.ok(watch.render());
  mock.timers.tick(1);
  assert.equal(watch.render(), null);
  button(inline.render(), 'common.close').onClick();
  assert.equal(inline.render(), null);
  inline.render({ progress: undefined });
  assert.ok(inline.render({ progress: running }));
});

test('retry resets the countdown and shows the next round of progress and results', ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const retry = mock.fn();
  const watch = mountStatus({ progress: partial, retry, overlayClassName });
  const notice = watch.render();
  mock.timers.tick(7000);
  button(notice, 'syntax.retry').onClick();
  assert.equal(retry.mock.callCount(), 1);
  watch.render();
  mock.timers.tick(1000);
  assert.ok(watch.render());

  assert.ok(watch.render({ progress: running }));
  mock.timers.tick(8000);
  assert.ok(watch.render());
  assert.ok(watch.render({ progress: partial }));
  mock.timers.tick(8000);
  assert.equal(watch.render(), null);
  const newRun = watch.render({ progress: running });
  button(newRun, 'common.close').onClick();
  assert.equal(watch.render({ progress: partial }), null);
  assert.ok(watch.render({ progress: running }));
});

test('pages key the notice by video and only WatchPage supplies overlay styling', () => {
  for (const [path, key] of [['components/WatchPage.tsx', 'record.id'], ['pro/ReaderPage.tsx', 'record.id'], ['components/Studio.tsx', 'videoId']]) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    const notice = source.match(/<SyntaxStatus\b[^>]+\/>/)?.[0];
    assert.ok(notice?.includes(`key={${key}} progress={syntax.progress} retry={syntax.retry}`), path);
    assert.equal(notice.includes('overlayClassName="pointer-events-none '), path === 'components/WatchPage.tsx');
  }
});

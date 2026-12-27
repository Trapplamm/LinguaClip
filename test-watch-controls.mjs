import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

function source(path) {
  return ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
}

function find(node, predicate) {
  return predicate(node) ? node : ts.forEachChild(node, child => find(child, predicate));
}

function declaration(file, name) {
  return find(file, node => ts.isVariableDeclaration(node) && node.name.getText() === name);
}

function prop(file, tag, name) {
  const element = find(file, node => (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === tag);
  return element.attributes.properties.find(attribute => attribute.name?.getText() === name).initializer.expression.getText();
}

const watch = source('components/WatchPage.tsx');
const overlays = source('components/WatchOverlays.tsx');
const makePage = new Function('prefs', 'def', 'window', ts.transpileModule(`
  let intro = true;
  let near = { top: false, bottom: false };
  let moreOpen = false;
  const setMoreOpen = open => { moreOpen = open; };
  const setNear = update => { near = update(near); };
  const setAwake = () => {};
  const idle = { current: 0 };
  const ${['TOP_ZONE', 'BOTTOM_ZONE', 'IDLE_MS', 'onMove'].map(name => declaration(watch, name).getText()).join(',\n')};
  return {
    endIntro() { intro = false; },
    onMove,
    controls() {
      const ${declaration(watch, 'showBottom').getText()};
      return {
        showBottom: ${prop(watch, 'WatchControls', 'showBottom')},
        onMoreOpenChange: ${prop(watch, 'WatchControls', 'onMoreOpenChange')},
      };
    },
  };
`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText);

const footerClass = new Function('docked', 'prefs', 'showBottom', `return ${prop(overlays, 'footer', 'className')}`);
const moreCallback = new Function('onMoreOpenChange', `return ${prop(overlays, 'WatchMoreMenu', 'onOpenChange')}`);
const menuCallback = new Function('onOpenChange', `return ${prop(declaration(overlays, 'WatchMoreMenu'), 'Menu', 'onOpenChange')}`);

function fixture() {
  const prefs = { pin: false };
  const def = { word: null };
  const page = makePage(prefs, def, { innerHeight: 800, setTimeout() {}, clearTimeout() {} });
  const move = (clientY, ...selectors) => page.onMove({ clientY, target: {
    closest: selector => selector.split(', ').some(part => selectors.includes(part)),
  } });
  return { prefs, def, page, move };
}

for (const docked of [false, true]) {
  test(`${docked ? 'docked' : 'overlay'} controls float when unpinned and stay visible when pinned`, () => {
    const { prefs, page, move } = fixture();
    const classes = () => footerClass(docked, prefs, page.controls().showBottom);
    const floating = /absolute inset-x-4 lg:inset-x-6 bottom-4 lg:bottom-6/;
    assert.match(classes(), /transition-opacity opacity-100/);
    page.endIntro();
    assert.match(classes(), floating);
    assert.match(classes(), /opacity-0 pointer-events-none/);

    move(790, ...(docked ? ['[data-syntax-dock]', '[data-watch-line]'] : []));
    assert.match(classes(), /transition-opacity opacity-100/);
    move(730, 'footer');
    assert.match(classes(), /opacity-100/);
    move(650, ...(docked ? ['[data-syntax-dock]', '[data-watch-line]'] : []));
    assert.match(classes(), /opacity-0/);

    prefs.pin = true;
    assert.match(classes(), /opacity-100/);
    assert.match(classes(), docked ? /relative shrink-0 m-1\.5/ : floating);
    prefs.pin = false;
    assert.match(classes(), floating);
    assert.match(classes(), /opacity-0/);
  });
}

test('the More menu keeps the controls visible until the menu closes', () => {
  const { page, move } = fixture();
  page.endIntro();
  move(790);
  const notifyOpen = menuCallback(moreCallback(page.controls().onMoreOpenChange));
  notifyOpen(true);
  move(650);
  assert.equal(page.controls().showBottom, true);
  notifyOpen(false);
  assert.equal(page.controls().showBottom, false);
});

test('dock content clears the old hover and dock buttons do not trigger the bottom edge', () => {
  const { def, page, move } = fixture();
  page.endIntro();
  move(730, 'footer');
  move(650, '[data-watch-line]');
  assert.equal(page.controls().showBottom, true);
  def.word = 'Wort';
  move(650, '[data-watch-line]', '[data-syntax-dock]');
  assert.equal(page.controls().showBottom, false);
  move(790, '[data-watch-line]', '[data-syntax-dock]', 'button');
  assert.equal(page.controls().showBottom, false);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const i18n = require('../public/i18n').create('en');

function memory() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}
function setup(storage, vehicles = []) {
  const elements = {
    '#sidebar-toggle': {
      attributes: { 'aria-expanded': 'true' },
      setAttribute(key, value) { this.attributes[key] = value; },
      getAttribute(key) { return this.attributes[key]; },
      addEventListener(type, handler) { this.handler = handler; }
    },
    '#sidebar-heading': {},
    '#archive-heading': {},
    '#sidebar-bottom': {}
  };
  const classes = new Set(), errors = [];
  const sidebar = {
    classList: {
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
      contains: name => classes.has(name)
    }
  };
  const state = { vehicles };
  const source = readFileSync(require.resolve('../public/app'), 'utf8');
  const code = source.slice(source.indexOf('function setSidebarCollapsed('), source.indexOf('function element('));
  runInNewContext(code, {
    state, $: selector => elements[selector], document: { querySelector: () => sidebar },
    window: { sessionStorage: storage }, appText: i18n.t, showError: error => errors.push(error)
  });
  const button = elements['#sidebar-toggle'];
  return { elements, sidebar, button, errors, state, click: () => button.handler({ currentTarget: button }) };
}

test('sidebar state is restored after reload and can be expanded again', () => {
  const storage = memory();
  const initial = setup(storage, [{ archived: true }]);
  assert.equal(initial.button.attributes['aria-expanded'], 'true');
  assert.equal(initial.elements['#archive-heading'].hidden, false);
  initial.click();
  assert.equal(storage.getItem('garageboek.sidebar'), 'collapsed');
  assert.equal(initial.sidebar.classList.contains('collapsed'), true);
  assert.equal(initial.elements['#sidebar-heading'].hidden, true);
  assert.equal(initial.elements['#sidebar-bottom'].hidden, true);
  assert.equal(initial.elements['#archive-heading'].hidden, true);
  assert.equal(initial.button.attributes['aria-label'], 'Expand sidebar');

  const reloaded = setup(storage, [{ archived: true }]);
  assert.equal(reloaded.button.attributes['aria-expanded'], 'false');
  assert.equal(reloaded.sidebar.classList.contains('collapsed'), true);
  assert.equal(reloaded.button.title, 'Expand sidebar');
  reloaded.click();
  assert.equal(storage.getItem('garageboek.sidebar'), 'expanded');
  assert.equal(reloaded.elements['#archive-heading'].hidden, false);
  assert.equal(setup(storage, []).elements['#archive-heading'].hidden, true);
  assert.equal(setup(memory()).button.attributes['aria-expanded'], 'true');
});

test('sidebar storage errors and invalid state are reported', () => {
  const storage = memory();
  storage.setItem('garageboek.sidebar', 'invalid');
  const invalid = setup(storage);
  assert.match(invalid.errors[0], /saved sidebar state is invalid/);
  assert.equal(invalid.button.attributes['aria-expanded'], 'true');
  const blocked = setup({
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); }
  });
  assert.match(blocked.errors[0], /read the sidebar state: blocked/);
  blocked.click();
  assert.equal(blocked.button.attributes['aria-expanded'], 'false');
  assert.match(blocked.errors.at(-1), /save the sidebar state: blocked/);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

function setup(savedTheme, blocked = false) {
  const icon = {};
  const toggle = {
    attributes: {},
    querySelector: () => icon,
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener(type, handler) { this.click = handler; }
  };
  const meta = {};
  const media = { addEventListener(type, handler) { this.change = handler; } };
  const storage = {
    getItem() { if (blocked) throw new Error('blocked'); return savedTheme; },
    setItem(key, value) { if (blocked) throw new Error('blocked'); savedTheme = value; }
  };
  const document = {
    documentElement: { dataset: { theme: savedTheme === 'dark' ? 'dark' : 'light' } },
    querySelector: selector => selector === '#theme-toggle' ? toggle : meta
  };
  runInNewContext(readFileSync(require.resolve('../public/theme'), 'utf8'), {
    document, window: { matchMedia: () => media, localStorage: storage },
    garageI18n: { t: key => key }
  });
  return { document, toggle, meta, media, storage };
}

test('system preference changes update the theme and controls without an override', () => {
  const app = setup(null);
  app.media.change({ matches: true });
  assert.equal(app.document.documentElement.dataset.theme, 'dark');
  assert.equal(app.toggle.attributes['aria-pressed'], 'true');
  assert.equal(app.toggle.attributes['aria-label'], 'enableLight');
  assert.equal(app.meta.content, '#151a17');
  app.media.change({ matches: false });
  assert.equal(app.document.documentElement.dataset.theme, 'light');
  assert.equal(app.meta.content, '#f6f7f4');
});

test('saved and newly selected themes override system changes', () => {
  const saved = setup('dark');
  saved.media.change({ matches: false });
  assert.equal(saved.document.documentElement.dataset.theme, 'dark');
  const app = setup(null);
  app.toggle.click();
  assert.equal(app.storage.getItem(), 'dark');
  app.media.change({ matches: false });
  assert.equal(app.document.documentElement.dataset.theme, 'dark');
});

test('blocked storage does not prevent system changes or the toggle', () => {
  const app = setup(null, true);
  app.media.change({ matches: true });
  assert.equal(app.document.documentElement.dataset.theme, 'dark');
  app.toggle.click();
  assert.equal(app.document.documentElement.dataset.theme, 'light');
  app.media.change({ matches: true });
  assert.equal(app.document.documentElement.dataset.theme, 'light');
});
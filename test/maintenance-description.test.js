const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { splitLinks } = require('../public/links');

function setup() {
  function node(tag, className = '') {
    return {
      tag, className, children: [], attributes: {},
      append(...children) { this.children.push(...children); },
      setAttribute(key, value) { this.attributes[key] = String(value); },
      addEventListener(type, handler) { this.listeners ??= {}; this.listeners[type] = handler; }
    };
  }
  const saves = [];
  const context = {
    element: node,
    splitLinks,
    appText: () => '',
    store: { saveMaintenance: (...args) => { saves.push(args); return { ...args[2] }; } },
    showError: () => {},
    document: { createTextNode: text => ({ tag: '#text', textContent: text }) }
  };
  const source = readFileSync(require.resolve('../public/app.js'), 'utf8');
  runInNewContext(source.slice(source.indexOf('function linkedText('), source.indexOf('function action(')), context);
  return { render: context.maintenanceDescription, renderText: context.checklistText, saves };
}

test('maintenance descriptions render checked and unchecked task boxes and preserve links', () => {
  const { render, saves } = setup();
  const entry = {
    id: 8, vehicle_id: 3, performed_on: '2026-01-01', odometer: 12000,
    title: 'Service', description: '- [ ] Replace at https://example.org\n[x] Replaced\nPlain text', cost: null
  };
  const description = render(entry);
  const unchecked = description.children[0];
  const checked = description.children[2];

  assert.equal(unchecked.className, 'checklist-task');
  assert.equal(unchecked.children[0].type, 'checkbox');
  assert.equal(unchecked.children[0].checked, false);
  assert.equal(unchecked.children[0].disabled, undefined);
  assert.equal(unchecked.children[0].attributes['aria-label'], 'Replace at https://example.org');
  assert.equal(unchecked.children[1].children[1].href, 'https://example.org');
  assert.equal(checked.className, 'checklist-task');
  assert.equal(checked.children[0].checked, true);
  assert.equal(description.children[1].textContent, '\n');
  assert.equal(description.children[3].textContent, '\n');
  assert.equal(description.children[4].children[0].textContent, 'Plain text');

  unchecked.children[0].checked = true;
  unchecked.children[0].listeners.change();
  assert.equal(entry.description, '- [x] Replace at https://example.org\n[x] Replaced\nPlain text');
  assert.equal(saves[0][0], 3);
  assert.equal(saves[0][1], 8);
  assert.equal(saves[0][2].description, entry.description);
});

test('maintenance descriptions without task syntax remain ordinary text', () => {
  const { render } = setup();
  const description = render({ description: 'Keep [brackets] as written' });

  assert.equal(description.children[0].children[0].textContent, 'Keep [brackets] as written');
});
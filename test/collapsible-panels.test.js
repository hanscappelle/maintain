const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const i18n = require('../public/i18n').create('en');

function node(tag, className = '', textContent = '') {
  return {
    tag, className, textContent, children: [], attributes: {}, handlers: {}, parent: null, hidden: false,
    append(...children) {
      for (const child of children) {
        if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1);
        child.parent = this;
        this.children.push(child);
      }
    },
    setAttribute(name, value) { this.attributes[name] = value; },
    getAttribute(name) { return this.attributes[name] ?? null; },
    addEventListener(name, handler) { this.handlers[name] = handler; },
    querySelector(selector) {
      if (selector === ':scope > .panel-heading') return this.children.find(child => child.className === 'panel-heading');
      if (selector === 'h3') return this.children.find(child => child.tag === 'h3');
    }
  };
}

function setup(storage) {
  function panel(title, key) {
    const section = node('section');
    const heading = node('div', 'panel-heading');
    const action = node('button');
    const titleNode = node('h3', '', title);
    titleNode.setAttribute('data-i18n', key);
    heading.append(titleNode, action);
    const body = node('div');
    const hiddenChild = node('p');
    hiddenChild.hidden = true;
    body.append(hiddenChild);
    section.append(heading, body);
    return { section, heading, body, hiddenChild, action };
  }
  const first = panel('Mileage', 'mileageTime'), second = panel('Notes', 'notes');
  const errors = [];
  const source = readFileSync(require.resolve('../public/app'), 'utf8');
  const code = source.slice(source.indexOf('function initializeVehiclePanels()'), source.indexOf('function linkedText('));
  runInNewContext(code, {
    document: { querySelectorAll: selector => {
      assert.equal(selector, '#dashboard > section.panel');
      return [first.section, second.section];
    } },
    element: node,
    appText: i18n.t,
    window: { sessionStorage: storage },
    showError: message => errors.push(message)
  });
  return { first, second, errors };
}
function memory() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}

test('vehicle panels collapse independently without changing nested visibility', () => {
  const { first, second } = setup(memory());
  const firstHeader = first.section.children[0], firstBody = first.section.children[1];
  const firstButton = firstHeader.children[1], secondButton = second.section.children[0].children[1];
  assert.equal(firstHeader.children[0], first.heading);
  assert.equal(first.heading.children[1], first.action);
  assert.equal(firstBody.children[0], first.body);
  assert.equal(firstButton.attributes['aria-controls'], firstBody.id);
  assert.equal(firstButton.attributes['aria-expanded'], 'true');
  assert.equal(firstButton.attributes['aria-label'], 'Collapse Mileage');
  assert.equal(firstButton.textContent, '−');
  firstButton.handlers.click();
  assert.equal(firstBody.hidden, true);
  assert.equal(firstButton.textContent, '+');
  assert.equal(firstButton.attributes['aria-expanded'], 'false');
  assert.equal(firstButton.attributes['aria-label'], 'Expand Mileage');
  assert.equal(second.section.children[1].hidden, false);
  secondButton.handlers.click();
  firstButton.handlers.click();
  assert.equal(firstBody.hidden, false);
  assert.equal(first.hiddenChild.hidden, true);
  assert.equal(second.section.children[1].hidden, true);
});

test('panel choices survive reload and apply regardless of the selected vehicle', () => {
  const storage = memory();
  const firstLoad = setup(storage);
  firstLoad.first.section.children[0].children[1].handlers.click();
  assert.equal(storage.getItem('garageboek.panel.mileageTime'), 'collapsed');
  assert.equal(firstLoad.second.section.children[1].hidden, false);
  const nextLoad = setup(storage);
  assert.equal(nextLoad.first.section.children[1].hidden, true);
  assert.equal(nextLoad.first.section.children[0].children[1].attributes['aria-expanded'], 'false');
  assert.equal(nextLoad.second.section.children[1].hidden, false);
  nextLoad.first.section.children[0].children[1].handlers.click();
  assert.equal(storage.getItem('garageboek.panel.mileageTime'), 'expanded');
  assert.equal(setup(storage).first.section.children[1].hidden, false);
  assert.equal(setup(memory()).first.section.children[1].hidden, false);
});

test('invalid saved state and unavailable session storage are reported', () => {
  const storage = memory();
  storage.setItem('garageboek.panel.mileageTime', 'invalid');
  const invalid = setup(storage);
  assert.equal(invalid.first.section.children[1].hidden, false);
  assert.match(invalid.errors[0], /saved panel state is invalid/);
  const unavailable = setup({
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); }
  });
  assert.match(unavailable.errors[0], /read the panel state: blocked/);
  unavailable.first.section.children[0].children[1].handlers.click();
  assert.equal(unavailable.first.section.children[1].hidden, true);
  assert.match(unavailable.errors.at(-1), /save the panel state: blocked/);
});

test('each vehicle detail panel has a heading for its collapse button', () => {
  const html = readFileSync(require.resolve('../public/index.html'), 'utf8');
  const dashboard = html.slice(html.indexOf('<div id="dashboard"'), html.indexOf('<footer>'));
  const panels = [...dashboard.matchAll(/<section\b([^>]*)>[\s\S]*?<\/section>/g)]
    .filter(([, attributes]) => /\bclass="[^"]*\bpanel\b/.test(attributes));
  assert.equal(panels.length, 7);
  const keys = [];
  for (const [markup] of panels) {
    const heading = markup.match(/<div class="panel-heading[^"]*">[\s\S]*?<h3\b[^>]*data-i18n="([^"]+)"/);
    assert.ok(heading);
    keys.push(heading[1]);
  }
  assert.equal(new Set(keys).size, panels.length);
});

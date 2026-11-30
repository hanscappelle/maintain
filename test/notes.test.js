const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

function renderNotes(contents) {
  const source = readFileSync(require.resolve('../public/app'), 'utf8');
  const renderSource = source.slice(source.indexOf('function renderNotes()'), source.indexOf("document.addEventListener('click'", source.indexOf('function renderNotes()')));
  function element(tag, className = '', textContent = '') {
    const classes = new Set(className.split(' ').filter(Boolean));
    return {
      tag, textContent, children: [], attributes: {}, handlers: {},
      classList: {
        add(name) { classes.add(name); },
        contains(name) { return classes.has(name); },
        toggle(name) {
          if (classes.has(name)) { classes.delete(name); return false; }
          classes.add(name);
          return true;
        }
      },
      setAttribute(name, value) { this.attributes[name] = value; },
      addEventListener(name, handler) { this.handlers[name] = handler; },
      append(...children) { this.children.push(...children); },
      replaceChildren() { this.children = []; }
    };
  }
  const grid = element('div');
  const empty = element('p');
  runInNewContext(`${renderSource}\nrenderNotes();`, {
    state: { notes: contents.map((content, id) => ({ id, title: `Note ${id}`, content })) },
    $: selector => selector === '#notes-grid' ? grid : empty,
    element,
    linkedText: element,
    appText: key => key
  });
  return grid.children;
}

test('read more is shown only above 200 characters, even before the dashboard is visible', () => {
  const [short, boundary, long, unicode] = renderNotes([
    'a'.repeat(199), 'a'.repeat(200), 'a'.repeat(201), '😀'.repeat(200)
  ]);
  for (const card of [short, boundary, unicode]) {
    assert.equal(card.classList.contains('truncated'), false);
    assert.equal(card.children.some(child => child.tag === 'button'), false);
  }
  assert.equal(long.classList.contains('truncated'), true);
  const button = long.children.find(child => child.tag === 'button');
  assert.equal(button.textContent, 'readMore');
  assert.equal(button.attributes['aria-expanded'], 'false');
  button.handlers.click();
  assert.equal(long.classList.contains('expanded'), true);
  assert.equal(button.textContent, 'readLess');
  assert.equal(button.attributes['aria-expanded'], 'true');
  button.handlers.click();
  assert.equal(long.classList.contains('expanded'), false);
  assert.equal(button.textContent, 'readMore');
  assert.equal(button.attributes['aria-expanded'], 'false');
});

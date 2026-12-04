const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { splitLinks } = require('../public/links');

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
      focus() {},
      append(...children) { this.children.push(...children); },
      replaceChildren() { this.children = []; }
    };
  }
  const grid = element('div');
  const archivedGrid = element('div');
  const empty = element('p');
  const archiveSection = element('section');
  const calls = [];
  grid.querySelectorAll = () => [];
  archivedGrid.querySelectorAll = () => [];
  const helperSource = source.slice(source.indexOf('function linkedText('), source.indexOf('function action('));
  runInNewContext(`${helperSource}\n${renderSource}\nrenderNotes();`, {
    state: { notes: contents.map((note, id) => typeof note === 'string'
      ? { id, title: `Note ${id}`, content: note, archived: false }
      : { id, title: `Note ${id}`, archived: false, ...note }) },
    $: selector => ({
      '#notes-grid': grid,
      '#archived-notes-grid': archivedGrid,
      '#notes-empty': empty,
      '#archived-notes-section': archiveSection
    })[selector],
    element,
    splitLinks,
    document: { createTextNode: text => ({ tag: '#text', textContent: text }) },
    store: { saveNote: (vehicleId, id, fields) => ({ vehicle_id: vehicleId, id, ...fields }) },
    showError() {},
    appText: key => key,
    setNoteArchived: (...args) => calls.push(['archive', ...args]),
    deleteNote: (...args) => calls.push(['delete', ...args])
  });
  return { grid, archivedGrid, empty, archiveSection, calls };
}

test('read more is shown only above 200 characters, even before the dashboard is visible', () => {
  const { grid } = renderNotes([
    'a'.repeat(199), 'a'.repeat(200), 'a'.repeat(201), '😀'.repeat(200)
  ]);
  const [short, boundary, long, unicode] = grid.children;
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

test('active and archived notes render separately with archive, restore, and permanent delete actions', () => {
  const { grid, archivedGrid, archiveSection, calls } = renderNotes([
    { title: 'Active', content: 'Keep', archived: false },
    { title: 'Archived', content: 'Recover', archived: true }
  ]);
  assert.equal(grid.children.length, 1);
  assert.equal(archivedGrid.children.length, 1);
  assert.equal(archiveSection.hidden, false);

  const activeMenu = grid.children[0].children[0].children[1];
  const archiveAction = activeMenu.children[1].children.find(button => button.textContent === 'archiveNoteAction');
  archiveAction.handlers.click();
  assert.equal(calls[0][0], 'archive');
  assert.equal(calls[0][1].title, 'Active');
  assert.equal(calls[0][2], true);

  const archivedMenu = archivedGrid.children[0].children[0].children[1];
  const restoreAction = archivedMenu.children[1].children.find(button => button.textContent === 'restore');
  restoreAction.handlers.click();
  assert.equal(calls[1][0], 'archive');
  assert.equal(calls[1][1].title, 'Archived');
  assert.equal(calls[1][2], false);
  const deleteAction = archivedMenu.children[1].children.find(button => button.textContent === 'deletePermanently');
  deleteAction.handlers.click();
  assert.equal(calls[2][0], 'delete');
  assert.equal(calls[2][2], true);
});

test('archived notes panel is the last section of the vehicle dashboard, after history', () => {
  const html = readFileSync(require.resolve('../public/index.html'), 'utf8');
  assert.match(html, /<section class="panel history-panel">[\s\S]*?<\/section>\s*<section id="archived-notes-section" class="panel" hidden[^>]*>[\s\S]*?<\/section>\s*<\/div>\s*<footer>/);
  assert.equal(renderNotes([]).archiveSection.hidden, true);
});

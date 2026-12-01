const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const i18n = require('../public/i18n').create('en');
const { createStore } = require('../public/storage');

function setup() {
  const values = new Map();
  const store = createStore({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) });
  const vehicle = store.saveVehicle(null, { name: 'Car', type: 'Auto', make: '', model: '', license_plate: '' });
  function node(tag, className = '', textContent = '') {
    return {
      tag, className, textContent, children: [], attributes: {}, style: {},
      setAttribute(key, value) { this.attributes[key] = String(value); },
      append(child) { this.children.push(child); },
      replaceChildren() { this.children = []; }
    };
  }
  const container = node('div'), details = node('details'), list = node('ul');
  const state = { entries: [] };
  const context = {
    state, document: { createElementNS: (_, tag) => node(tag) },
    $: selector => ({ '#cost-chart': container, '#cost-chart-details': details, '#cost-chart-list': list })[selector],
    element: node, appText: i18n.t, formatDate: date => date,
    formatCurrency: value => `€${Number(value).toFixed(2)}`
  };
  const source = readFileSync(require.resolve('../public/app'), 'utf8');
  runInNewContext(source.slice(source.indexOf('function renderCostChart()'), source.indexOf('function renderChart(vehicle)')), context);
  const add = (date, title, cost) => store.saveMaintenance(vehicle.id, null, {
    performed_on: date, odometer: '10', title, description: '', cost
  });
  const render = () => { state.entries = store.listMaintenance(vehicle.id); context.renderCostChart(); };
  return { store, vehicle, container, details, list, add, render };
}

test('cost chart displays each known cost in chronological order, including zero and future entries', () => {
  const app = setup();
  app.add('2027-01-01', 'Future', '10.50');
  app.add('2025-01-01', 'Missing', '');
  const zero = app.add('2026-01-01', 'Free', '0');
  app.add('2026-01-01', 'Paid', '20');
  app.render();
  const svg = app.container.children[0];
  const bars = svg.children.filter(child => child.tag === 'rect');
  assert.equal(app.details.hidden, false);
  assert.equal(bars.length, 3);
  assert.match(svg.attributes['aria-label'], /3 entries/);
  assert.equal(Number(bars[0].attributes.height), 2);
  assert.equal(Number(bars[1].attributes.height), 165);
  assert.equal(Number(bars[2].attributes.height), 165 * 10.5 / 20);
  assert.deepEqual(app.list.children.map(item => item.textContent), [
    '2026-01-01: Free — €0.00',
    '2026-01-01: Paid — €20.00',
    '2027-01-01: Future — €10.50'
  ]);
  assert.equal(bars[0].children[0].textContent, app.list.children[0].textContent);
  app.store.deleteMaintenance(app.vehicle.id, zero.id);
  app.render();
  assert.equal(app.list.children.length, 2);
});

test('cost chart handles empty, all-zero, single, and many entries', () => {
  const app = setup();
  app.render();
  assert.equal(app.container.children[0].textContent, 'No maintenance costs recorded yet.');
  assert.equal(app.details.hidden, true);
  const entry = app.add('2026-01-01', 'Free', '0');
  app.render();
  assert.equal(app.container.children[0].children.filter(child => child.tag === 'rect').length, 1);
  assert.equal(app.list.children[0].textContent, '2026-01-01: Free — €0.00');
  app.store.saveMaintenance(app.vehicle.id, entry.id, {
    performed_on: '2026-01-01', odometer: '10', title: 'Updated', description: '', cost: '5'
  });
  for (let i = 0; i < 20; i++) app.add('2026-01-01', `Entry ${i}`, '1');
  app.render();
  assert.equal(app.container.children[0].children.filter(child => child.tag === 'rect').length, 21);
  assert.equal(app.container.children[0].style.minWidth, '990px');
  assert.match(app.list.children[0].textContent, /Updated — €5.00/);
});

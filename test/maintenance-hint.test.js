const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { createStore } = require('../public/storage');
const i18n = require('../public/i18n');

function setup(locale = 'en') {
  const values = new Map();
  const store = createStore({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) });
  const fields = Object.fromEntries(['performed_on', 'odometer', 'title', 'description', 'cost'].map(name => [name, { value: '' }]));
  const form = {
    elements: { namedItem: name => fields[name] },
    reset() { for (const field of Object.values(fields)) field.value = ''; },
    querySelector() { return null; }
  };
  const title = {}, hint = {}, dialog = { showModal() { this.open = true; } };
  const state = { entries: [], editingEntry: null };
  const context = {
    state, appText: i18n.create(locale).t,
    formatNumber: value => new Intl.NumberFormat(locale).format(value),
    formatDate: value => value,
    today: () => '2026-12-01',
    $: selector => ({
      '#maintenance-form': form,
      '#maintenance-dialog-title': title,
      '#maintenance-odometer-hint': hint,
      '#maintenance-dialog': dialog
    })[selector]
  };
  const source = readFileSync(require.resolve('../public/app'), 'utf8');
  const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end));
  runInNewContext([
    section('function fillForm(', 'function openVehicle('),
    section('function openMaintenance(', 'function openNote(')
  ].join('\n'), context);
  return { store, fields, hint, state, context };
}

test('new maintenance shows the latest recorded mileage and date without filling the field', () => {
  const { store, fields, hint, state, context } = setup();
  const vehicle = store.saveVehicle(null, { name: 'Car', type: 'Auto', make: '', model: '', license_plate: '' });
  const add = (date, odometer) => store.saveMaintenance(vehicle.id, null, {
    performed_on: date, odometer: String(odometer), title: 'Service', description: '', cost: ''
  });
  add('2026-01-01', 90000);
  add('2027-01-01', 12345);
  add('2027-01-01', 0);
  state.entries = store.listMaintenance(vehicle.id);
  context.openMaintenance();
  assert.equal(hint.hidden, false);
  assert.equal(hint.textContent, 'Latest reading: 0 km (2027-01-01)');
  assert.equal(fields.odometer.value, '');
  assert.equal(fields.performed_on.value, '2026-12-01');
  assert.equal(state.editingEntry, null);

  context.openMaintenance(state.entries[0]);
  assert.equal(hint.hidden, true);
  assert.equal(hint.textContent, '');
  assert.equal(fields.odometer.value, 0);
  assert.equal(state.editingEntry, state.entries[0].id);

  state.entries = [];
  context.openMaintenance();
  assert.equal(hint.hidden, true);
  assert.equal(hint.textContent, '');
  assert.equal(fields.odometer.value, '');
});

test('mileage hint is localized and updates when the selected vehicle changes', () => {
  const { state, hint, context } = setup('nl');
  state.entries = [{ id: 1, performed_on: '2026-01-01', odometer: 12345 }];
  context.openMaintenance();
  assert.equal(hint.textContent, 'Laatste stand: 12.345 km (2026-01-01)');
  state.entries = [{ id: 2, performed_on: '2025-01-01', odometer: 50 }];
  context.openMaintenance();
  assert.equal(hint.textContent, 'Laatste stand: 50 km (2025-01-01)');
});

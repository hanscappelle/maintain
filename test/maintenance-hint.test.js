const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { createStore } = require('../public/storage');
const i18n = require('../public/i18n');

function setup(locale = 'en') {
  const values = new Map();
  const store = createStore({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) });
  const fields = Object.fromEntries(['performed_on', 'odometer', 'title', 'description', 'cost', 'picture'].map(name => [name, { value: '' }]));
  const form = {
    elements: { namedItem: name => fields[name] },
    reset() { for (const field of Object.values(fields)) field.value = ''; },
    querySelector() { return null; }
  };
  const title = {}, hint = {}, pictureError = {}, picturePreview = {}, thumbnail = {};
  const dialog = { showModal() { this.open = true; } };
  const state = { entries: [], editingEntry: null };
  const context = {
    state, appText: i18n.create(locale).t,
    maintenancePictureToken: 0,
    maintenancePictureLoad: Promise.resolve(),
    maintenancePictureError: null,
    formatNumber: value => new Intl.NumberFormat(locale).format(value),
    formatDate: value => value,
    today: () => '2026-12-01',
    $: selector => ({
      '#maintenance-form': form,
      '#maintenance-dialog-title': title,
      '#maintenance-odometer-hint': hint,
      '#maintenance-picture-error': pictureError,
      '#maintenance-picture-preview': picturePreview,
      '#maintenance-picture-thumbnail': thumbnail,
      '#maintenance-form [name=picture]': fields.picture,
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

test('editing maintenance shows its saved photo thumbnail', () => {
  const { store, context, fields, state } = setup();
  const vehicle = store.saveVehicle(null, { name: 'Car', type: 'Auto', make: '', model: '', license_plate: '' });
  const picture = 'data:image/jpeg;base64,/9j/2Q==';
  const entry = store.saveMaintenance(vehicle.id, null, {
    performed_on: '2026-01-01', odometer: '10', title: 'Service', description: '', cost: '', picture
  });
  state.entries = [entry];

  context.openMaintenance(entry);

  assert.equal(fields.picture.value, picture);
  assert.equal(context.$('#maintenance-picture-preview').hidden, false);
  assert.equal(context.$('#maintenance-picture-thumbnail').src, picture);
});

test('opening another maintenance record without a photo clears the previous preview', () => {
  const { store, context, state } = setup();
  const vehicle = store.saveVehicle(null, { name: 'Car', type: 'Auto', make: '', model: '', license_plate: '' });
  const withPicture = store.saveMaintenance(vehicle.id, null, {
    performed_on: '2026-01-01', odometer: '10', title: 'Service', description: '', cost: '',
    picture: 'data:image/jpeg;base64,/9j/2Q=='
  });
  const withoutPicture = store.saveMaintenance(vehicle.id, null, {
    performed_on: '2026-01-02', odometer: '11', title: 'Inspection', description: '', cost: ''
  });

  context.openMaintenance(withPicture);
  context.openMaintenance(withoutPicture);

  assert.equal(context.$('#maintenance-picture-preview').hidden, true);
  assert.equal(context.$('#maintenance-picture-thumbnail').src, '');
});

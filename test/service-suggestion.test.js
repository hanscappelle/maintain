const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const garageInsights = require('../public/insights');
const garageI18n = require('../public/i18n').create('en');
const { createStore } = require('../public/storage');

const entries = [
  { id: 2, performed_on: '2026-01-01', odometer: 11000, title: 'Recent' },
  { id: 1, performed_on: '2025-01-01', odometer: 1000, title: 'First' }
];

function setup({ vehicle = { archived: false, service_interval_km: 5000 }, readings = entries, reminders = [] } = {}) {
  const source = readFileSync(require.resolve('../public/app'), 'utf8');
  const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end));
  function node(tag, className = '', textContent = '') {
    return {
      tag, className, textContent, children: [], listeners: {},
      append(...children) { this.children.push(...children); },
      replaceChildren() { this.children = []; },
      setAttribute() {},
      addEventListener(type, handler) { this.listeners[type] = handler; }
    };
  }
  const list = node('div');
  const fields = Object.fromEntries(['title', 'due_date', 'due_odometer'].map(key => [key, { value: '' }]));
  const form = {
    elements: { namedItem: key => fields[key] },
    reset() { for (const field of Object.values(fields)) field.value = ''; },
    querySelector() { return null; }
  };
  const dialog = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  const title = node('h2');
  const context = {
    state: { entries: readings, reminders, editingReminder: null },
    garageInsights, appText: garageI18n.t,
    formatDate: date => date, formatNumber: value => String(value),
    today: () => '2026-01-01',
    element: node,
    $: selector => ({
      '#reminders-list': list,
      '#reminder-form': form,
      '#reminder-dialog': dialog,
      '#reminder-dialog-title': title
    })[selector]
  };
  runInNewContext([
    section('function reminderDetails(', 'function createMileageSparkline('),
    section('function fillForm(', 'function openVehicle('),
    section('function openReminder(', 'async function submitForm(')
  ].join('\n'), context);
  context.renderReminders(vehicle);
  return { list, fields, dialog, context };
}

test('servicevoorstel toont geschatte waarden en vult een nieuw, bewerkbaar planningsformulier in', () => {
  const app = setup();
  const row = app.list.children[1];
  assert.equal(row.children[0].children[0].textContent, 'Suggested service');
  assert.match(row.children[0].children[1].textContent, /15000 km.*2026-05-27/);
  assert.equal(app.dialog.open, false);
  row.children[1].listeners.click();
  assert.equal(app.dialog.open, true);
  assert.equal(app.context.state.editingReminder, null);
  assert.equal(app.fields.title.value, 'Service interval');
  assert.equal(app.fields.due_date.value, '2026-05-27');
  assert.equal(app.fields.due_odometer.value, 15000);

  const values = new Map();
  const store = createStore({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) });
  const vehicle = store.saveVehicle(null, { name: 'Car', type: 'Auto', make: '', model: '', license_plate: '' });
  assert.deepEqual(store.listReminders(vehicle.id), []);
  app.dialog.close();
  assert.deepEqual(store.listReminders(vehicle.id), []);
  app.fields.title.value = 'Oil service';
  store.saveReminder(vehicle.id, null, Object.fromEntries(Object.entries(app.fields).map(([key, field]) => [key, field.value])));
  assert.equal(store.listReminders(vehicle.id)[0].title, 'Oil service');
  assert.equal(store.listReminders(vehicle.id)[0].due_date, '2026-05-27');
  assert.equal(store.listReminders(vehicle.id)[0].due_odometer, 15000);
});

test('servicevoorstel volgt de hoogste geplande kilometerstand en negeert plannen met alleen een datum', () => {
  const reminder = (id, dueOdometer) => ({ id, title: `Work ${id}`, due_date: null, due_odometer: dueOdometer });
  const dateOnly = { id: 3, title: 'Tyres', due_date: '2027-01-01', due_odometer: null };
  for (const [reminders, mileage, date] of [
    [[dateOnly], 15000, '2026-05-27'],
    [[reminder(1, 14500)], 15000, '2026-05-27'],
    [[reminder(1, 15000)], 20000, '2026-11-26'],
    [[reminder(1, 20000), dateOnly, reminder(2, 15000)], 25000, '2027-05-27']
  ]) {
    const app = setup({ reminders });
    const row = app.list.children.at(-1);
    assert.match(row.children[0].children[1].textContent, new RegExp(`${mileage} km.*${date}`));
    row.children[1].listeners.click();
    assert.equal(app.fields.due_odometer.value, mileage);
    assert.equal(app.fields.due_date.value, date);
  }
});

test('servicevoorstel wordt bijgewerkt na plannen, bewerken en verwijderen', () => {
  const reminders = [];
  const app = setup({ reminders });
  const suggestedMileage = () => app.list.children.at(-1).children[0].children[1].textContent;
  assert.match(suggestedMileage(), /15000 km/);
  reminders.push({ id: 1, title: 'Service', due_date: '2026-05-27', due_odometer: 15000 });
  app.context.renderReminders({ archived: false, service_interval_km: 5000 });
  assert.match(suggestedMileage(), /20000 km/);
  reminders[0].due_odometer = 25000;
  app.context.renderReminders({ archived: false, service_interval_km: 5000 });
  assert.match(suggestedMileage(), /30000 km/);
  reminders.pop();
  app.context.renderReminders({ archived: false, service_interval_km: 5000 });
  assert.match(suggestedMileage(), /15000 km/);
});

test('voertuigpagina sorteert geplande werkzaamheden en houdt het voorstel apart onderaan', () => {
  const reminders = [
    { id: 1, title: 'Mileage only', due_date: null, due_odometer: 12000 },
    { id: 2, title: 'Later', due_date: '2026-04-01', due_odometer: null },
    { id: 3, title: 'Earlier high', due_date: '2026-02-01', due_odometer: 14000 },
    { id: 4, title: 'Earlier low', due_date: '2026-02-01', due_odometer: 13000 }
  ];
  const app = setup({ reminders });
  assert.deepEqual(app.list.children.map(row => row.children[0].children[0].textContent), [
    'Earlier low', 'Earlier high', 'Later', 'Mileage only', 'Suggested service'
  ]);
  assert.deepEqual(reminders.map(reminder => reminder.id), [1, 2, 3, 4]);
});

test('servicevoorstel ontbreekt bij archief, onbruikbare projectie of ongeldige kilometergrens', () => {
  const cases = [
    { vehicle: { archived: true, service_interval_km: 5000 } },
    { readings: entries.slice(0, 1) },
    { readings: [{ id: 3, performed_on: '2027-01-01', odometer: 12000 }, ...entries] },
    { readings: [{ ...entries[0], odometer: 500 }, entries[1]] },
    { reminders: [{ id: 1, title: 'Max', due_date: null, due_odometer: 4294967295 }] },
    { vehicle: { archived: false, service_interval_km: 4294967295 },
      readings: [{ ...entries[0], odometer: 4294967295 }, entries[1]] }
  ];
  for (const options of cases) {
    const app = setup(options);
    assert.equal(app.list.children.some(row =>
      row.children?.some(child => child.textContent === 'Review suggestion')), false);
  }
});

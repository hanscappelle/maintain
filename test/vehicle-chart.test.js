const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const garageInsights = require('../public/insights');

function render(entries, serviceInterval, archived = false) {
  const source = readFileSync(require.resolve('../public/app'), 'utf8');
  const renderChartSource = source.slice(source.indexOf('function renderChart(vehicle)'), source.indexOf('function fillForm('));
  const forecastSource = source.slice(source.indexOf('function vehicleMileageForecast('), source.indexOf('function renderReminders('));
  function node(tag) {
    return {
      tag, attributes: {}, children: [],
      setAttribute(key, value) { this.attributes[key] = String(value); },
      append(child) { this.children.push(child); },
      replaceChildren() { this.children = []; }
    };
  }
  const container = node('div');
  const context = {
    state: { entries },
    document: { createElementNS: (_, tag) => node(tag) },
    $: () => container,
    element: (tag, className, text) => ({ tag, className, textContent: text }),
    today: () => '2026-01-01',
    garageInsights,
    formatDate: date => date,
    formatNumber: value => String(value),
    appText: (key, values) => `${key} ${JSON.stringify(values)}`,
    vehicle: { service_interval_km: serviceInterval, archived }
  };
  runInNewContext(`${forecastSource}\n${renderChartSource}\nrenderChart(vehicle);`, context);
  return container.children[0];
}

test('voertuiggrafiek gebruikt het ingestelde interval voor de voorspelde mijlpaal', () => {
  const entries = [
    { id: 2, performed_on: '2026-01-01', odometer: 11000, title: 'Recent' },
    { id: 1, performed_on: '2025-01-01', odometer: 1000, title: 'Eerste' }
  ];
  const chart = render(entries, 5000);
  assert.match(chart.attributes['aria-label'], /15000/);
  assert.match(chart.attributes['aria-label'], /2026-05-27/);
  assert.equal(chart.children.filter(item => item.tag === 'polyline' && item.attributes['stroke-dasharray']).length, 1);
  assert.match(render(entries, 10000).attributes['aria-label'], /20000/);
  const withFuture = render([{ id: 3, performed_on: '2027-01-01', odometer: 12000, title: 'Later' }, ...entries], 5000);
  assert.doesNotMatch(withFuture.attributes['aria-label'], /mileageForecast/);
  assert.equal(withFuture.children.filter(item => item.tag === 'polyline' && item.attributes['stroke-dasharray']).length, 0);
});

test('gearchiveerde voertuigen tonen alleen geregistreerde kilometerstanden; na terugzetten verschijnt de voorspelling weer', () => {
  const entries = [
    { id: 2, performed_on: '2026-01-01', odometer: 11000, title: 'Recent' },
    { id: 1, performed_on: '2025-01-01', odometer: 1000, title: 'Eerste' }
  ];
  const archived = render(entries, 5000, true);
  assert.doesNotMatch(archived.attributes['aria-label'], /mileageForecast/);
  assert.equal(archived.children.filter(item => item.tag === 'polyline' && item.attributes['stroke-dasharray']).length, 0);
  assert.equal(archived.children.filter(item => item.tag === 'polyline' && !item.attributes['stroke-dasharray']).length, 1);
  assert.equal(archived.children.filter(item => item.tag === 'circle').length, 2);
  assert.equal(archived.children.filter(item => item.attributes.class === 'mileage-forecast-marker').length, 0);
  assert.ok(archived.children.some(item => item.tag === 'text' && item.textContent === '2026-01-01'));
  const restored = render(entries, 5000, false);
  assert.match(restored.attributes['aria-label'], /mileageForecast/);
  assert.equal(restored.children.filter(item => item.tag === 'polyline' && item.attributes['stroke-dasharray']).length, 1);
});

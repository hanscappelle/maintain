const appText = garageI18n.t;
const state = { vehicles: [], selectedId: null, entries: [], notes: [], reminders: [], editingVehicle: null, editingEntry: null, editingNote: null, editingReminder: null, showingOverview: false, loadToken: 0 };
let vehicleConsumptionSaveTimer = null;
let maintenancePictureLoad = Promise.resolve();
let maintenancePictureError = null;
let maintenancePictureToken = 0;
let maintenancePictureRestoreEditor = false;
const store = garageStorage.createStore({
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value)
});
const DATA_WARNING_DISMISSED_KEY = 'garageboek-data-warning-dismissed';
const $ = selector => document.querySelector(selector);
const formatLocale = { en: 'en-GB', fr: 'fr-BE', nl: 'nl-BE' }[garageI18n.locale];
const formatNumber = value => new Intl.NumberFormat(formatLocale).format(value);
const formatCurrency = value => new Intl.NumberFormat(formatLocale, { style: 'currency', currency: 'EUR' }).format(value);
const formatDate = value => new Intl.DateTimeFormat(formatLocale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const vehicleTypeLabel = type => ({
  Motorfiets: appText('motorcycle'),
  Auto: appText('car'),
  'Ander rollend materiaal': appText('vehicle2')
})[type] ?? type;
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

function showError(message) {
  const notice = $('#notice');
  notice.textContent = message;
  notice.hidden = false;
}
function clearError() { $('#notice').hidden = true; }
for (const button of document.querySelectorAll('.language-select [data-locale]')) {
  button.setAttribute('aria-pressed', String(button.dataset.locale === garageI18n.locale));
  button.addEventListener('click', () => {
    if (button.dataset.locale === garageI18n.locale) return;
    try {
      window.localStorage.setItem('garageboek-language', button.dataset.locale);
      window.location.reload();
    } catch (error) {
      showError(appText('saveLanguage', { error: error.message }));
    }
  });
}
function setDataWarningDismissed(dismissed) {
  const warning = $('#data-warning');
  if (!dismissed && !warning.hidden) return;
  warning.hidden = dismissed;
  try {
    if (dismissed) window.localStorage.setItem(DATA_WARNING_DISMISSED_KEY, 'true');
    else window.localStorage.removeItem(DATA_WARNING_DISMISSED_KEY);
  } catch (error) {
    showError(appText('saveMessage', { error: error.message }));
  }
}
try {
  $('#data-warning').hidden = window.localStorage.getItem(DATA_WARNING_DISMISSED_KEY) === 'true';
} catch (error) {
  showError(appText('readMessage', { error: error.message }));
}
function rememberSelection() {
  try { store.setSelectedVehicleId(state.selectedId); } catch (error) {
    showError(appText('rememberVehicle', { error: error.message }));
  }
}
function rememberView() {
  try { store.setLastView(state.showingOverview ? 'overview' : 'vehicle'); } catch (error) {
    showError(appText('rememberView', { error: error.message }));
  }
}
function setSidebarCollapsed(collapsed) {
  const button = $('#sidebar-toggle');
  $('#sidebar-heading').hidden = collapsed;
  $('#archive-heading').hidden = collapsed || !state.vehicles.some(v => v.archived);
  $('#sidebar-bottom').hidden = collapsed;
  document.querySelector('.sidebar').classList.toggle('collapsed', collapsed);
  button.setAttribute('aria-expanded', String(!collapsed));
  const label = appText(collapsed ? 'expandSidebar' : 'collapseSidebar');
  button.setAttribute('aria-label', label);
  button.title = label;
}
const SIDEBAR_SESSION_KEY = 'garageboek.sidebar';
try {
  const saved = window.sessionStorage.getItem(SIDEBAR_SESSION_KEY);
  if (saved !== null && saved !== 'collapsed' && saved !== 'expanded') {
    throw new Error(appText('invalidSidebarState'));
  }
  setSidebarCollapsed(saved === 'collapsed');
} catch (error) {
  showError(appText('readSidebarState', { error: error.message }));
}
$('#sidebar-toggle').addEventListener('click', event => {
  const collapsed = event.currentTarget.getAttribute('aria-expanded') === 'true';
  setSidebarCollapsed(collapsed);
  try {
    window.sessionStorage.setItem(SIDEBAR_SESSION_KEY, collapsed ? 'collapsed' : 'expanded');
  } catch (error) {
    showError(appText('saveSidebarState', { error: error.message }));
  }
});
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function initializeVehiclePanels() {
  for (const [index, panel] of Array.from(document.querySelectorAll('#dashboard > section.panel')).entries()) {
    const heading = panel.querySelector(':scope > .panel-heading');
    const titleElement = heading.querySelector('h3');
    const title = titleElement.textContent;
    const storageKey = `garageboek.panel.${titleElement.getAttribute('data-i18n')}`;
    const header = element('div', 'collapsible-panel-header');
    const body = element('div', 'collapsible-panel-body');
    body.id = `vehicle-panel-body-${index}`;
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved !== null && saved !== 'collapsed' && saved !== 'expanded') {
        throw new Error(appText('invalidPanelState'));
      }
      body.hidden = saved === 'collapsed';
    } catch (error) {
      showError(appText('readPanelState', { error: error.message }));
    }
    for (const child of Array.from(panel.children)) {
      if (child !== heading) body.append(child);
    }
    const toggle = element('button', 'panel-toggle', '−');
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', body.id);
    function updateToggle() {
      const expanded = !body.hidden;
      const label = appText(expanded ? 'collapsePanel' : 'expandPanel', { title });
      toggle.textContent = expanded ? '−' : '+';
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
    }
    toggle.addEventListener('click', () => {
      body.hidden = !body.hidden;
      updateToggle();
      try {
        window.sessionStorage.setItem(storageKey, body.hidden ? 'collapsed' : 'expanded');
      } catch (error) {
        showError(appText('savePanelState', { error: error.message }));
      }
    });
    updateToggle();
    header.append(heading, toggle);
    panel.append(header, body);
  }
}
initializeVehiclePanels();
function linkedText(tag, className, text) {
  const node = element(tag, className);
  for (const part of splitLinks(text)) {
    if (!part.url) {
      node.append(document.createTextNode(part.text));
    } else {
      const link = element('a', 'text-link', part.text);
      link.href = part.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', appText('opensNewTab', { title: part.text }));
      node.append(link);
    }
  }
  return node;
}
function checklistText(tag, className, text, updateText) {
  const node = element(tag, className);
  for (const [index, line] of text.split('\n').entries()) {
    if (index) node.append(document.createTextNode('\n'));
    const task = line.match(/^\s*(?:[-*+]\s+)?\[([ xX])\](?:\s+|$)(.*)$/);
    if (!task) {
      node.append(linkedText('span', '', line));
      continue;
    }
    const row = element('span', 'checklist-task');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = task[1].toLowerCase() === 'x';
    checkbox.setAttribute('aria-label', task[2] || appText('workPerformed'));
    checkbox.addEventListener('change', () => {
      const updatedLines = text.split('\n');
      updatedLines[index] = updatedLines[index].replace(/\[[ xX]\]/, checkbox.checked ? '[x]' : '[ ]');
      try {
        updateText(updatedLines.join('\n'));
      } catch (error) {
        checkbox.checked = !checkbox.checked;
        showError(error.message);
      }
    });
    row.append(checkbox, linkedText('span', '', task[2]));
    node.append(row);
  }
  return node;
}
function maintenanceDescription(entry) {
  return checklistText('span', 'notes', entry.description, description => {
    Object.assign(entry, store.saveMaintenance(entry.vehicle_id, entry.id, {
      ...entry,
      description
    }));
  });
}
function noteContent(note, className = 'note-content') {
  return checklistText('p', className, note.content, content => {
    Object.assign(note, store.saveNote(note.vehicle_id, note.id, {
      title: note.title,
      content
    }));
  });
}
function action(label, className, iconPath, handler) {
  const button = element('button', className);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', iconPath);
  svg.append(path);
  button.append(svg);
  button.addEventListener('click', handler);
  return button;
}
async function refreshVehicles(preferredId = state.selectedId) {
  state.vehicles = store.listVehicles();
  state.selectedId = state.vehicles.some(v => v.id === preferredId) ? preferredId : state.vehicles.find(v => !v.archived)?.id ?? null;
  renderVehicles();
  await loadSelected();
  rememberSelection();
}
function renderVehicles() {
  const list = $('#vehicle-list'), archive = $('#archive-list');
  list.replaceChildren();
  archive.replaceChildren();
  $('#archive-heading').hidden = document.querySelector('.sidebar').classList.contains('collapsed') || !state.vehicles.some(v => v.archived);
  const overviewButton = $('#show-overview');
  overviewButton.classList.toggle('active', state.showingOverview);
  if (state.showingOverview) overviewButton.setAttribute('aria-current', 'page');
  else overviewButton.removeAttribute('aria-current');
  for (const vehicle of state.vehicles) {
    const button = element('button', `vehicle-link${!state.showingOverview && vehicle.id === state.selectedId ? ' active' : ''}`);
    button.type = 'button';
    const vehicleLabel = appText('message2', {
      name: vehicle.name, type: vehicleTypeLabel(vehicle.type), archived: vehicle.archived ? appText('archived2') : ''
    });
    button.setAttribute('aria-label', vehicleLabel);
    button.title = vehicleLabel;
    if (!state.showingOverview && vehicle.id === state.selectedId) button.setAttribute('aria-current', 'true');
    const icon = element('span', 'vehicle-link-icon');
    icon.setAttribute('aria-hidden', 'true');
    const words = vehicle.name.trim().split(/\s+/);
    const initials = words.length > 1 ? Array.from(words[0])[0] + Array.from(words[1])[0] : Array.from(words[0]).slice(0, 2).join('');
    icon.append(element('span', 'vehicle-type-icon', vehicle.type === appText('motorcycle') ? '◈' : '▰'), element('span', 'vehicle-initials', initials.toLocaleUpperCase('nl')));
    const details = element('span', 'vehicle-details');
    details.append(element('strong', '', vehicle.name), element('small', '', vehicle.archived
      ? appText('archived3', { type: vehicleTypeLabel(vehicle.type) })
      : vehicleTypeLabel(vehicle.type)));
    button.append(icon, details);
    button.addEventListener('click', async () => {
      const hadFocus = document.activeElement === button;
      await selectVehicle(vehicle.id);
      if (hadFocus) (vehicle.archived ? archive : list).querySelector('[aria-current="true"]')?.focus();
    });
    (vehicle.archived ? archive : list).append(button);
  }
}
async function loadSelected() {
  const token = ++state.loadToken;
  const vehicle = state.vehicles.find(v => v.id === state.selectedId);
  $('#overview').hidden = !state.showingOverview;
  if (state.showingOverview) {
    $('#empty-garage').hidden = true;
    $('#dashboard').hidden = true;
    renderOverview();
    return;
  }
  $('#empty-garage').hidden = Boolean(vehicle);
  $('#empty-garage-message').textContent = state.vehicles.length
    ? appText('activeVehiclesAdd')
    : appText('addVehicleKeep');
  $('#dashboard').hidden = true;
  if (!vehicle) return;
  const entries = store.listMaintenance(vehicle.id);
  const notes = store.listNotes(vehicle.id);
  const reminders = store.listReminders(vehicle.id);
  if (token !== state.loadToken) return;
  state.entries = entries;
  state.notes = notes;
  state.reminders = reminders;
  $('#vehicle-name').textContent = vehicle.name;
  $('#vehicle-status').textContent = appText(vehicle.archived ? 'archivedVehicle' : 'selectedVehicle');
  $('#archive-vehicle').textContent = appText(vehicle.archived ? 'restore' : 'archive2');
  $('#vehicle-meta').textContent = [vehicleTypeLabel(vehicle.type), [vehicle.make, vehicle.model].filter(Boolean).join(' '), vehicle.license_plate].filter(Boolean).join('  ·  ');
  fillForm($('#vehicle-consumption-form'), vehicle);
  $('#vehicle-consumption-error').textContent = '';
  updateVehicleEnergyLabels();
  $('#vehicle-mileage-card').replaceChildren(createMileageCard(vehicle, entries, today()));
  $('#stat-odometer').textContent = entries.length ? `${formatNumber(entries[0].odometer)} km` : '—';
  $('#stat-count').textContent = formatNumber(entries.length);
  $('#stat-date').textContent = entries.length ? formatDate(entries[0].performed_on) : '—';
  renderHistory();
  renderChart(vehicle);
  renderCostChart();
  renderNotes();
  renderReminders(vehicle);
  $('#dashboard').hidden = false;
}
function reminderDetails(reminder, latest, day) {
  const result = garageInsights.reminderStatus(reminder, latest, day);
  const parts = [];
  if (reminder.due_date !== null) parts.push(appText('date4', { date: formatDate(reminder.due_date) }));
  if (reminder.due_odometer !== null) {
    parts.push(appText('limitKm', { odometer: formatNumber(reminder.due_odometer) }));
    parts.push(latest
      ? appText('readingKm2', { odometer: formatNumber(latest.odometer), date: formatDate(latest.performed_on) })
      : appText('odometerReadingAvailable'));
  }
  return { ...result, text: parts.join(' · ') };
}
function statusBadge(status) {
  return element('span', `status-label ${status}`, {
    due: appText('due'),
    upcoming: appText('upcoming'),
    planned: appText('scheduled'),
    unknown: appText('odometerReadingMissing')
  }[status]);
}
function vehicleMileageForecast(vehicle, entries, day, afterOdometer = 0) {
  if (vehicle.archived || entries.some(entry => entry.performed_on > day)) return null;
  return garageInsights.mileageForecast(entries, day, vehicle.service_interval_km, afterOdometer);
}
function renderReminders(vehicle) {
  const list = $('#reminders-list');
  list.replaceChildren();
  if (!state.reminders.length) {
    list.append(element('p', 'overview-empty', appText('maintenanceScheduled')));
  }
  const day = today();
  const latest = garageInsights.vehicleStats(state.entries, day).latest;
  for (const reminder of [...state.reminders].sort(garageInsights.compareReminders)) {
    const details = reminderDetails(reminder, latest, day);
    const row = element('div', 'overview-row'), info = element('div');
    info.append(element('strong', '', reminder.title), statusBadge(details.status), element('p', '', details.text));
    const buttons = element('div', 'row-actions');
    for (const [label, handler, className] of [
      [appText('edit'), () => openReminder(reminder), ''],
      [appText('completed'), () => deleteReminder(reminder, true), ''],
      [appText('delete'), () => deleteReminder(reminder, false), 'danger']
    ]) {
      const button = element('button', className, label);
      button.type = 'button';
      button.setAttribute('aria-label', appText('message3', { title: reminder.title, action: label.toLowerCase() }));
      button.addEventListener('click', handler);
      buttons.append(button);
    }
    row.append(info, buttons);
    list.append(row);
  }
  const highestPlannedMileage = state.reminders.reduce((highest, reminder) =>
    reminder.due_odometer === null ? highest : Math.max(highest, reminder.due_odometer), 0);
  const forecast = vehicleMileageForecast(vehicle, state.entries, day, highestPlannedMileage);
  if (forecast && forecast.odometer <= 4294967295) {
    const row = element('div', 'overview-row'), info = element('div');
    info.append(
      element('strong', '', appText('suggestedService')),
      element('p', '', appText('suggestedServiceDetails', {
        odometer: formatNumber(forecast.odometer), date: formatDate(forecast.date)
      }))
    );
    const button = element('button', 'overview-vehicle-button', appText('reviewSuggestedService'));
    button.type = 'button';
    button.addEventListener('click', () => openReminder(null, {
      title: appText('serviceIntervalTitle'),
      due_date: forecast.date,
      due_odometer: forecast.odometer
    }));
    row.append(info, button);
    list.append(row);
  }
}
function createMileageSparkline(entries, day) {
  const points = garageInsights.mileageSparkline(entries, day);
  if (!points.length) return null;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'overview-sparkline');
  svg.setAttribute('viewBox', '0 0 100 40');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const line = document.createElementNS(ns, 'polyline');
  line.setAttribute('points', points.map(point => `${point.x},${point.y}`).join(' '));
  svg.append(line);
  return svg;
}
function vehicleCostPerKilometer(entries, day, distance) {
  if (typeof garageInsights.costPerKilometer === 'function') {
    return garageInsights.costPerKilometer(entries, day);
  }
  const knownCosts = entries.filter(entry => entry.performed_on <= day && entry.cost !== null);
  const total = knownCosts.reduce((sum, entry) => sum + Number(entry.cost), 0);
  return {
    perKilometer: knownCosts.length && distance !== null && distance > 0 ? total / distance : null
  };
}
function vehicleEnergyCostPerKilometer(vehicle) {
  if (typeof garageInsights.energyCostPerKilometer === 'function') {
    return garageInsights.energyCostPerKilometer(vehicle);
  }
  if (vehicle.consumption_per_100 === null || vehicle.energy_price === null) {
    return { per100Km: null, perKilometer: null };
  }
  const per100Km = Number(vehicle.consumption_per_100) * Number(vehicle.energy_price);
  return { per100Km, perKilometer: per100Km / 100 };
}
function updateVehicleEnergyLabels() {
  const electric = $('#vehicle-energy-type').value === 'electric';
  $('#vehicle-consumption-unit').textContent = electric ? 'kWh/100 km' : 'L/100 km';
  $('#vehicle-energy-price-label').textContent = appText(electric ? 'electricityPrice' : 'fuelPrice');
  updateVehicleEnergyPreview();
}
function updateVehicleEnergyPreview() {
  const form = $('#vehicle-consumption-form');
  const consumption = Number(form.elements.namedItem('consumption_per_100').value);
  const price = Number(form.elements.namedItem('energy_price').value);
  const preview = $('#vehicle-energy-preview');
  if (!form.elements.namedItem('consumption_per_100').value || !form.elements.namedItem('energy_price').value) {
    preview.textContent = appText('enterValues');
    return;
  }
  const per100Km = consumption * price;
  preview.textContent = appText('calculatedEnergy', {
    per100: formatCurrency(per100Km), perKm: formatCurrency(per100Km / 100)
  });
}
function saveVehicleConsumption(vehicleId, data) {
  const formError = $('#vehicle-consumption-error');
  try {
    clearError();
    const vehicle = state.vehicles.find(item => item.id === vehicleId);
    if (!vehicle) throw new Error(appText('vehicleChange'));
    const savedVehicle = store.saveVehicle(vehicleId, { ...vehicle, ...data });
    state.vehicles = state.vehicles.map(item => item.id === vehicleId ? savedVehicle : item);
    formError.textContent = '';
    if (state.selectedId === vehicleId && !$('#dashboard').hidden) {
      $('#vehicle-mileage-card').replaceChildren(createMileageCard(savedVehicle, state.entries, today()));
    }
  } catch (error) {
    formError.textContent = error.message;
  }
}
function scheduleVehicleConsumptionSave(delay) {
  if (vehicleConsumptionSaveTimer !== null) clearTimeout(vehicleConsumptionSaveTimer);
  const form = $('#vehicle-consumption-form');
  const vehicleId = state.selectedId;
  const data = Object.fromEntries(new FormData(form));
  vehicleConsumptionSaveTimer = setTimeout(() => {
    vehicleConsumptionSaveTimer = null;
    saveVehicleConsumption(vehicleId, data);
  }, delay);
}
function createMileageCard(vehicle, entries, day, inOverview = false) {
  const row = element('article', 'overview-mileage-card'), info = element('div', 'overview-mileage-info');
  const sparkline = createMileageSparkline(entries, day);
  if (sparkline) row.append(sparkline);
  const stats = garageInsights.vehicleStats(entries, day);
  if (inOverview) info.append(element('strong', '', vehicle.name));
  let message = stats.latest
    ? appText('readingKm', { odometer: formatNumber(stats.latest.odometer), date: formatDate(stats.latest.performed_on) })
    : appText('odometerReadingRecorded');
  if (stats.decrease) message += ` ${appText('decreaseOdometer')}`;
  else if (stats.distance !== null) message += ` ${appText('kmAverage', {
    distance: formatNumber(stats.distance), firstDate: formatDate(stats.first.performed_on), lastDate: formatDate(stats.latest.performed_on)
  })}`;
  else if (stats.latest) message += ` ${appText('addReadings')}`;
  const description = element('p', '', message);
  if (!stats.decrease && stats.distance !== null) {
    description.append(element('strong', '', appText('kmPer', { distance: formatNumber(Math.round(stats.perYear)) })), '.');
  }
  info.append(description);
  const costs = garageInsights.annualCost(entries, day);
  const maintenancePerKilometer = vehicleCostPerKilometer(entries, day, stats.distance).perKilometer;
  const energyPerKilometer = vehicleEnergyCostPerKilometer(vehicle).perKilometer;
  const totalPerKilometer = maintenancePerKilometer === null && energyPerKilometer === null
    ? null
    : (maintenancePerKilometer ?? 0) + (energyPerKilometer ?? 0);
  const costDescription = element('p', '', appText('averageCost'));
  if (costs.perYear === null) {
    costDescription.append(appText('maintenanceCosts'));
  } else {
    costDescription.append(element('strong', '', appText('perCalendar', { cost: formatCurrency(costs.perYear) })), '.');
  }
  if (totalPerKilometer !== null) {
    costDescription.append(appText('totalCost'), element('strong', '', appText('perKm', { cost: formatCurrency(totalPerKilometer) })), ' (');
    const components = [];
    if (maintenancePerKilometer !== null) components.push(appText('maintenance2', { cost: formatCurrency(maintenancePerKilometer) }));
    if (energyPerKilometer !== null) components.push(appText('energy', { cost: formatCurrency(energyPerKilometer) }));
    costDescription.append(`${components.join(' + ')}).`);
  } else if (costs.perYear !== null) {
    costDescription.append(appText('costPer'));
  }
  info.append(costDescription);
  row.append(info);
  if (inOverview) {
    const button = element('button', 'overview-vehicle-button', appText('viewVehicle'));
    button.type = 'button';
    button.setAttribute('aria-label', appText('view', { name: vehicle.name }));
    button.addEventListener('click', () => selectVehicle(vehicle.id));
    row.append(button);
  }
  return row;
}
function renderOverview() {
  const data = store.read(), day = today();
  const activeVehicles = state.vehicles.filter(vehicle => !vehicle.archived);
  const activeIds = new Set(activeVehicles.map(vehicle => vehicle.id));
  $('#overview-vehicles').textContent = formatNumber(activeVehicles.length);
  $('#overview-entries').textContent = formatNumber(data.maintenance.filter(entry => activeIds.has(entry.vehicle_id)).length);
  const list = $('#overview-vehicles-list'), planning = $('#overview-reminders');
  list.replaceChildren();
  planning.replaceChildren();
  const notesGrid = $('#overview-notes');
  notesGrid.replaceChildren();
  let importantNotes = 0;
  for (const vehicle of activeVehicles) {
    const entries = data.maintenance.filter(entry => entry.vehicle_id === vehicle.id);
    list.append(createMileageCard(vehicle, entries, day, true));
    for (const note of data.notes.filter(item => item.vehicle_id === vehicle.id && item.important && !item.archived)) {
      importantNotes++;
      const card = element('article', 'note-card important');
      card.append(
        element('span', 'note-important-label', appText('important2')),
        linkedText('h4', '', note.title),
        noteContent(note, ''),
        element('span', 'overview-note-vehicle', vehicle.name)
      );
      const noteButton = element('button', 'overview-vehicle-button', appText('viewVehicle'));
      noteButton.type = 'button';
      noteButton.setAttribute('aria-label', appText('viewNote', { name: vehicle.name, title: note.title }));
      noteButton.addEventListener('click', () => selectVehicle(vehicle.id));
      card.append(noteButton);
      notesGrid.append(card);
    }
  }
  $('#overview-notes-empty').hidden = importantNotes > 0;
  const reminderOverview = garageInsights.overviewReminders(activeVehicles, data.maintenance, data.reminders, day);
  for (const { vehicle, reminder, latest } of reminderOverview.items) {
    const details = reminderDetails(reminder, latest, day);
    const taskRow = element('div', 'overview-row'), taskInfo = element('div');
    taskInfo.append(element('strong', '', appText('message', { name: vehicle.name, title: reminder.title })), statusBadge(details.status), element('p', '', details.text));
    const taskButton = element('button', 'overview-vehicle-button', appText('viewVehicle'));
    taskButton.type = 'button';
    taskButton.setAttribute('aria-label', appText('view2', { name: vehicle.name, title: reminder.title }));
    taskButton.addEventListener('click', () => selectVehicle(vehicle.id));
    taskRow.append(taskInfo, taskButton);
    planning.append(taskRow);
  }
  if (!activeVehicles.length) list.append(element('p', 'overview-empty', appText('activeVehiclesAddVehicle')));
  if (!reminderOverview.items.length) planning.append(element('p', 'overview-empty', appText('noScheduledWork')));
  $('#overview-due').textContent = formatNumber(reminderOverview.attentionCount);
}
async function selectVehicle(id) {
  state.showingOverview = false;
  state.selectedId = id;
  renderVehicles();
  try { clearError(); await loadSelected(); rememberSelection(); rememberView(); } catch (error) { showError(error.message); }
}
$('#show-overview').addEventListener('click', async () => {
  state.showingOverview = true;
  renderVehicles();
  try { clearError(); await loadSelected(); rememberView(); } catch (error) { showError(error.message); }
});
function renderNotes() {
  const previewCharacterLimit = 200;
  const grid = $('#notes-grid');
  const archivedGrid = $('#archived-notes-grid');
  const activeNotes = state.notes.filter(note => !note.archived);
  const archivedNotes = state.notes.filter(note => note.archived);
  grid.replaceChildren();
  archivedGrid.replaceChildren();
  $('#notes-empty').hidden = activeNotes.length > 0;
  $('#archived-notes-section').hidden = archivedNotes.length === 0;
  for (const note of state.notes) {
    const archived = note.archived;
    const targetGrid = archived ? archivedGrid : grid;
    const card = element('article', `note-card${note.important ? ' important' : ''}`);
    const header = element('div', 'note-card-header');
    const menu = element('details', 'note-menu');
    const toggle = element('summary', 'note-menu-toggle', '⋮');
    toggle.setAttribute('aria-label', appText('actions2', { title: note.title }));
    toggle.title = appText('noteActions');
    const controls = element('div', 'note-actions');
    if (archived) {
      const restore = element('button', '', appText('restore'));
      restore.type = 'button';
      restore.setAttribute('aria-label', appText('restore2', { title: note.title }));
      restore.addEventListener('click', () => { menu.open = false; setNoteArchived(note, false); });
      const remove = element('button', 'danger', appText('deletePermanently'));
      remove.type = 'button';
      remove.setAttribute('aria-label', appText('deletePermanently2', { title: note.title }));
      remove.addEventListener('click', () => { menu.open = false; toggle.focus(); deleteNote(note, true); });
      controls.append(restore, remove);
    } else {
      const mark = element('button', '', appText(note.important ? 'removeImportant' : 'markImportant'));
      mark.type = 'button';
      mark.setAttribute('aria-label', appText('message4', { title: note.title, action: mark.textContent }));
      mark.addEventListener('click', () => { menu.open = false; setNoteImportant(note); });
      const edit = element('button', '', appText('edit'));
      edit.type = 'button';
      edit.setAttribute('aria-label', appText('edit2', { title: note.title }));
      edit.addEventListener('click', () => { menu.open = false; openNote(note); });
      const archive = element('button', '', appText('archiveNoteAction'));
      archive.type = 'button';
      archive.setAttribute('aria-label', appText('archiveNote', { title: note.title }));
      archive.addEventListener('click', () => { menu.open = false; setNoteArchived(note, true); });
      controls.append(mark, edit, archive);
    }
    toggle.addEventListener('click', () => {
      if (!menu.open) {
        for (const other of targetGrid.querySelectorAll('.note-menu[open]')) other.open = false;
      }
    });
    menu.append(toggle, controls);
    header.append(linkedText('h4', '', note.title), menu);
    card.append(header);
    if (note.important) card.append(element('span', 'note-important-label', appText('important2')));
    card.append(noteContent(note));
    if (Array.from(note.content).length > previewCharacterLimit) {
      card.classList.add('truncated');
      const readMore = element('button', 'note-read-more', appText('readMore'));
      readMore.type = 'button';
      readMore.setAttribute('aria-expanded', 'false');
      readMore.addEventListener('click', () => {
        const expanded = card.classList.toggle('expanded');
        readMore.textContent = appText(expanded ? 'readLess' : 'readMore');
        readMore.setAttribute('aria-expanded', String(expanded));
      });
      card.append(readMore);
    }
    targetGrid.append(card);
  }
}
document.addEventListener('click', event => {
  for (const menu of document.querySelectorAll('.note-menu[open]')) {
    if (!menu.contains(event.target)) menu.open = false;
  }
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const menu = document.querySelector('.note-menu[open]');
  if (menu) {
    menu.open = false;
    menu.querySelector('summary').focus();
    event.preventDefault();
  }
});
function renderHistory() {
  const body = $('#history-body');
  body.replaceChildren();
  $('#history-empty').hidden = state.entries.length > 0;
  for (const entry of state.entries) {
    const row = element('tr');
    row.setAttribute('role', 'row');
    const date = element('td', '', formatDate(entry.performed_on));
    const work = element('td');
    work.append(linkedText('strong', '', entry.title));
    if (entry.description) work.append(maintenanceDescription(entry));
    if (entry.picture) {
      const picture = element('button', 'maintenance-picture');
      picture.type = 'button';
      picture.setAttribute('aria-label', appText('enlargePhoto'));
      const image = element('img');
      image.src = entry.picture;
      image.alt = '';
      picture.append(image);
      picture.addEventListener('click', () => showMaintenancePicture(entry.picture));
      work.append(picture);
    }
    const km = element('td', '', `${formatNumber(entry.odometer)} km`);
    const cost = element('td', '', entry.cost === null ? '—' : formatCurrency(entry.cost));
    const actions = element('td');
    const wrapper = element('div', 'actions');
    wrapper.append(
      action(appText('edit2', { title: entry.title }), 'table-action', 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z', () => openMaintenance(entry)),
      action(appText('delete2', { title: entry.title }), 'table-action danger', 'M4 7h16 M10 3h4 M6 7l1 13h10l1-13 M10 11v5 M14 11v5', () => deleteMaintenance(entry))
    );
    actions.append(wrapper);
    for (const [cell, label] of [[date, 'date'], [work, 'workObservations'], [km, 'odometer'], [cost, 'cost']]) {
      cell.dataset.label = appText(label);
    }
    for (const cell of [date, work, km, cost, actions]) cell.setAttribute('role', 'cell');
    row.append(date, work, km, cost, actions);
    body.append(row);
  }
}
function renderCostChart() {
  const container = $('#cost-chart');
  const details = $('#cost-chart-details');
  const list = $('#cost-chart-list');
  container.replaceChildren();
  list.replaceChildren();
  const entries = state.entries.filter(entry => entry.cost !== null).reverse();
  details.hidden = entries.length === 0;
  if (!entries.length) {
    container.append(element('div', 'chart-empty', appText('noRecordedCosts')));
    return;
  }

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const width = Math.max(900, 150 + entries.length * 40);
  svg.setAttribute('viewBox', `0 0 ${width} 240`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', appText('costChartDescription', { count: entries.length }));
  if (width > 900) svg.style.minWidth = `${width}px`;
  const add = (tag, attrs, content) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (content !== undefined) node.textContent = content;
    svg.append(node);
    return node;
  };
  const maxCost = entries.reduce((max, entry) => Math.max(max, Number(entry.cost)), 0);
  const scale = maxCost || 1;
  for (const value of maxCost ? [0, maxCost] : [0]) {
    const y = 190 - value / scale * 165;
    add('line', { x1: 125, x2: width - 25, y1: y, y2: y, stroke: '#edf1ec' });
    add('text', { x: 115, y: y + 4, 'text-anchor': 'end', fill: '#9daaa1', 'font-size': 11 }, formatCurrency(value));
  }
  const slot = (width - 150) / entries.length;
  entries.forEach((entry, index) => {
    const amount = Number(entry.cost);
    const height = amount === 0 ? 2 : amount / scale * 165;
    const label = appText('costChartEntry', {
      date: formatDate(entry.performed_on), title: entry.title, cost: formatCurrency(amount)
    });
    const bar = add('rect', {
      x: 125 + slot * index + slot * 0.15, y: 190 - height,
      width: slot * 0.7, height, fill: '#6f9c6d'
    });
    const title = document.createElementNS(ns, 'title');
    title.textContent = label;
    bar.append(title);
    list.append(element('li', '', label));
  });
  add('text', { x: 125, y: 225, 'text-anchor': 'start', fill: '#9daaa1', 'font-size': 11 }, formatDate(entries[0].performed_on));
  if (entries.length > 1) {
    add('text', { x: width - 25, y: 225, 'text-anchor': 'end', fill: '#9daaa1', 'font-size': 11 }, formatDate(entries.at(-1).performed_on));
  }
  container.append(svg);
}
function renderChart(vehicle) {
  const container = $('#chart');
  container.replaceChildren();
  chartZoomLevel = 1;
  if (container.style) container.style.removeProperty('height');
  if (container.dataset) delete container.dataset.baseHeight;
  container.scrollLeft = 0;
  const zoomControls = document.querySelector?.('#chart-zoom-controls');
  if (!state.entries.length) {
    if (zoomControls) zoomControls.hidden = true;
    container.append(element('div', 'chart-empty', appText('addMaintenanceSee')));
    updateChartZoomControls();
    return;
  }
  if (zoomControls) zoomControls.hidden = false;
  const points = [...state.entries].reverse();
  const day = today();
  const forecast = vehicleMileageForecast(vehicle, state.entries, day);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 900 240');
  svg.setAttribute('role', 'img');
  const chartDescription = appText('mileageChart', {
    count: points.length, firstDate: formatDate(points[0].performed_on), lastDate: formatDate(points.at(-1).performed_on)
  });
  svg.setAttribute('aria-label', forecast
    ? `${chartDescription} ${appText('mileageForecast', { odometer: formatNumber(forecast.odometer), date: formatDate(forecast.date) })}`
    : chartDescription);
  const add = (tag, attrs, content) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (content !== undefined) node.textContent = content;
    svg.append(node);
    return node;
  };
  const times = points.map(p => Date.parse(`${p.performed_on}T00:00:00Z`));
  const minTime = times.reduce((a, b) => Math.min(a, b));
  const forecastTime = forecast ? Date.parse(`${forecast.date}T00:00:00Z`) : null;
  const maxTime = Math.max(times.reduce((a, b) => Math.max(a, b)), forecastTime ?? -Infinity);
  const values = points.map(p => Number(p.odometer));
  if (forecast) values.push(forecast.odometer);
  const minValue = values.reduce((a, b) => Math.min(a, b)), maxValue = values.reduce((a, b) => Math.max(a, b));
  const { lower, upper, ticks } = garageInsights.mileageAxis(minValue, maxValue);
  const x = t => minTime === maxTime ? 470 : 75 + (t - minTime) / (maxTime - minTime) * 790;
  const y = v => 190 - (v - lower) / (upper - lower) * 165;
  for (const value of ticks) {
    const position = y(value);
    add('line', { x1: 75, x2: 865, y1: position, y2: position, stroke: '#edf1ec' });
    add('text', { x: 65, y: position + 4, 'text-anchor': 'end', fill: '#9daaa1', 'font-size': 11 }, formatNumber(value));
  }
  const linePoints = points.map((p, i) => `${x(times[i])},${y(values[i])}`);
  if (linePoints.length > 1) {
    add('polygon', {
      points: `${linePoints.join(' ')} ${x(times.at(-1))},190 ${x(times[0])},190`,
      fill: '#6f9c6d',
      'fill-opacity': 0.14
    });
  }
  add('polyline', { points: linePoints.join(' '), fill: 'none', stroke: '#6f9c6d', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  points.forEach((point, i) => {
    const circle = add('circle', { cx: x(times[i]), cy: y(values[i]), r: 4, fill: '#fff', stroke: '#6f9c6d', 'stroke-width': 2 });
    const title = document.createElementNS(ns, 'title');
    title.textContent = appText('km', {
      date: formatDate(point.performed_on), odometer: formatNumber(point.odometer), title: point.title
    });
    circle.append(title);
  });
  if (forecast) {
    const latest = points.at(-1);
    const latestTime = Date.parse(`${latest.performed_on}T00:00:00Z`);
    const forecastX = x(forecastTime);
    const forecastY = y(forecast.odometer);
    add('polyline', {
      points: `${x(latestTime)},${y(Number(latest.odometer))} ${forecastX},${forecastY}`,
      fill: 'none',
      stroke: '#b48b37',
      'stroke-width': 2,
      'stroke-dasharray': '6 5',
      'stroke-linecap': 'round'
    });
    add('circle', {
      cx: forecastX, cy: forecastY, r: 5, fill: '#fff', stroke: '#b48b37',
      'stroke-width': 2, class: 'mileage-forecast-marker'
    });
    add('text', {
      x: 865, y: Math.max(forecastY - 9, 14), 'text-anchor': 'end',
      fill: '#9a762e', 'font-size': 11
    }, appText('mileageForecast', {
      odometer: formatNumber(forecast.odometer), date: formatDate(forecast.date)
    }));
  }
  add('text', { x: minTime === maxTime ? 470 : 75, y: 225, 'text-anchor': minTime === maxTime ? 'middle' : 'start', fill: '#9daaa1', 'font-size': 11 }, formatDate(points[0].performed_on));
  if (minTime !== maxTime) add('text', { x: 865, y: 225, 'text-anchor': 'end', fill: '#9daaa1', 'font-size': 11 }, formatDate(forecast ? forecast.date : points.at(-1).performed_on));
  container.append(svg);
  updateChartZoomControls();
}
let chartZoomLevel = 1;
function updateChartZoomControls() {
  const zoomOut = document.querySelector?.('[data-chart-zoom="out"]');
  const reset = document.querySelector?.('[data-chart-zoom="reset"]');
  const zoomIn = document.querySelector?.('[data-chart-zoom="in"]');
  const level = document.querySelector?.('#chart-zoom-level');
  if (zoomOut) zoomOut.disabled = chartZoomLevel <= 1;
  if (reset) reset.disabled = chartZoomLevel === 1;
  if (zoomIn) zoomIn.disabled = chartZoomLevel >= 3;
  if (level) level.textContent = `${Math.round(chartZoomLevel * 100)}%`;
}
function setChartZoom(direction) {
  const container = $('#chart');
  const svg = container.querySelector('svg');
  if (!svg) return;
  if (direction === 'reset') chartZoomLevel = 1;
  else chartZoomLevel = Math.min(3, Math.max(1, chartZoomLevel + (direction === 'in' ? 0.5 : -0.5)));
  if (chartZoomLevel === 1) {
    svg.style.width = '100%';
    svg.style.height = '100%';
    svg.style.marginTop = '0';
    delete container.dataset.baseHeight;
    container.scrollLeft = 0;
  } else {
    const baseHeight = Number(container.dataset.baseHeight) || container.clientHeight;
    container.dataset.baseHeight = String(baseHeight);
    svg.style.width = `${chartZoomLevel * 100}%`;
    svg.style.height = `${chartZoomLevel * 100}%`;
    svg.style.marginTop = `${-baseHeight * (chartZoomLevel - 1) / 2}px`;
  }
  updateChartZoomControls();
}
for (const button of document.querySelectorAll?.('[data-chart-zoom]') ?? []) {
  button.addEventListener('click', () => setChartZoom(button.dataset.chartZoom));
}
function fillForm(form, data) {
  form.reset();
  const formError = form.querySelector('.form-error');
  if (formError) formError.textContent = '';
  for (const [key, value] of Object.entries(data)) {
    if (form.elements.namedItem(key)) form.elements.namedItem(key).value = value ?? '';
  }
}
function openVehicle(vehicle = null) {
  state.editingVehicle = vehicle?.id ?? null;
  $('#vehicle-dialog-title').textContent = appText(vehicle ? 'editVehicle' : 'addVehicle');
  const select = $('#vehicle-form [name=type]');
  select.querySelector('option[data-custom]')?.remove();
  if (vehicle && !Array.from(select.options).some(option => option.value === vehicle.type)) {
    const option = element('option', '', vehicle.type);
    option.value = vehicle.type;
    option.dataset.custom = 'true';
    select.append(option);
  }
  fillForm($('#vehicle-form'), vehicle || {});
  $('#vehicle-dialog').showModal();
}
function openMaintenance(entry = null) {
  state.editingEntry = entry?.id ?? null;
  $('#maintenance-dialog-title').textContent = appText(entry ? 'editMaintenance' : 'addMaintenance');
  fillForm($('#maintenance-form'), entry || { performed_on: today() });
  maintenancePictureToken++;
  maintenancePictureLoad = Promise.resolve();
  maintenancePictureError = null;
  $('#maintenance-picture-error').textContent = '';
  $('#maintenance-picture-error').hidden = true;
  updateMaintenancePicturePreview();
  const latest = entry ? null : state.entries[0];
  const hint = $('#maintenance-odometer-hint');
  hint.hidden = !latest;
  hint.textContent = latest
    ? appText('readingKm2', { odometer: formatNumber(latest.odometer), date: formatDate(latest.performed_on) })
    : '';
  $('#maintenance-dialog').showModal();
}
function updateMaintenancePicturePreview() {
  const picture = $('#maintenance-form [name=picture]').value;
  const preview = $('#maintenance-picture-preview');
  const thumbnail = $('#maintenance-picture-thumbnail');
  preview.hidden = !picture;
  thumbnail.src = picture;
}
function showMaintenancePicture(picture) {
  const image = $('#maintenance-picture-large');
  const maintenanceDialog = $('#maintenance-dialog');
  maintenancePictureRestoreEditor = maintenanceDialog.open;
  if (maintenancePictureRestoreEditor) maintenanceDialog.close();
  image.alt = appText('maintenancePhoto');
  const pictureDialog = $('#maintenance-picture-dialog');
  pictureDialog.showModal();
  requestAnimationFrame(() => {
    if (pictureDialog.open) image.src = picture;
  });
}
function closeMaintenancePicture() {
  $('#maintenance-picture-dialog').close();
  $('#maintenance-picture-large').src = '';
  if (maintenancePictureRestoreEditor) $('#maintenance-dialog').showModal();
  maintenancePictureRestoreEditor = false;
}
async function compressMaintenancePicture(file) {
  if (file.size > 25 * 1024 * 1024) throw new Error(appText('photoTooLargeUpload'));
  if (file.type && !file.type.startsWith('image/')) throw new Error(appText('invalidPicture'));
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const loaded = new Image();
      loaded.onload = () => resolve(loaded);
      loaded.onerror = () => reject(new Error(appText('photoReadError')));
      loaded.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error(appText('photoReadError'));
    const maxDimension = 1280;
    let scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error(appText('photoReadError'));
    for (let attempt = 0; attempt < 6; attempt++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const picture = canvas.toDataURL('image/jpeg', 0.72);
      const encoded = picture.slice(picture.indexOf(',') + 1);
      const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
      if (picture.startsWith('data:image/jpeg;base64,') && Math.floor(encoded.length * 3 / 4) - padding <= 200 * 1024) return picture;
      scale *= 0.8;
    }
    throw new Error(appText('photoCompressFailed'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
function openNote(note = null) {
  state.editingNote = note?.id ?? null;
  $('#note-dialog-title').textContent = appText(note ? 'editNote' : 'addNote');
  fillForm($('#note-form'), note || {});
  $('#note-dialog').showModal();
}
function openReminder(reminder = null, defaults = {}) {
  state.editingReminder = reminder?.id ?? null;
  $('#reminder-dialog-title').textContent = appText(reminder ? 'editMaintenance2' : 'scheduleMaintenance');
  fillForm($('#reminder-form'), reminder || defaults);
  $('#reminder-dialog').showModal();
}
async function submitForm(form, save, dialog, afterSave) {
  const button = form.querySelector('[type=submit]');
  let formError = form.querySelector('.form-error');
  if (!formError) {
    formError = element('p', 'form-error');
    formError.setAttribute('role', 'alert');
    form.insertBefore(formError, form.querySelector('.dialog-actions'));
  }
  formError.textContent = '';
  button.disabled = true;
  try {
    clearError();
    const result = await save(Object.fromEntries(new FormData(form)));
    if (dialog) dialog.close();
    await afterSave(result);
  } catch (error) {
    if (!dialog || dialog.open) formError.textContent = error.message;
    else showError(error.message);
  } finally { button.disabled = false; }
}
for (const selector of ['#add-vehicle', '#add-vehicle-side', '#add-first']) $(selector).addEventListener('click', () => openVehicle());
$('#dismiss-data-warning').addEventListener('click', () => {
  setDataWarningDismissed(true);
  $('#add-vehicle').focus();
});
$('#edit-vehicle').addEventListener('click', () => openVehicle(state.vehicles.find(v => v.id === state.selectedId)));
$('#add-maintenance').addEventListener('click', () => openMaintenance());
$('#add-note').addEventListener('click', () => openNote());
$('#add-reminder').addEventListener('click', () => openReminder());
for (const button of document.querySelectorAll('.close-dialog, .cancel-dialog')) button.addEventListener('click', () => button.closest('dialog').close());
$('#vehicle-form').addEventListener('submit', event => {
  event.preventDefault();
  const id = state.editingVehicle;
  const existingVehicle = state.vehicles.find(vehicle => vehicle.id === id);
  const startsProject = id === null && state.vehicles.length === 0;
  submitForm(event.currentTarget, data => store.saveVehicle(id, { ...existingVehicle, ...data }), $('#vehicle-dialog'), async vehicle => {
    if (startsProject) setDataWarningDismissed(false);
    state.showingOverview = false;
    await refreshVehicles(vehicle.id);
    rememberView();
  });
});
$('#vehicle-consumption-form').addEventListener('submit', event => {
  event.preventDefault();
  scheduleVehicleConsumptionSave(0);
});
$('#vehicle-energy-type').addEventListener('change', () => {
  updateVehicleEnergyLabels();
  scheduleVehicleConsumptionSave(0);
});
$('#vehicle-consumption-form [name=consumption_per_100]').addEventListener('input', () => {
  updateVehicleEnergyPreview();
  scheduleVehicleConsumptionSave(500);
});
$('#vehicle-consumption-form [name=energy_price]').addEventListener('input', () => {
  updateVehicleEnergyPreview();
  scheduleVehicleConsumptionSave(500);
});
$('#vehicle-consumption-form [name=consumption_per_100]').addEventListener('change', () => scheduleVehicleConsumptionSave(0));
$('#vehicle-consumption-form [name=energy_price]').addEventListener('change', () => scheduleVehicleConsumptionSave(0));
$('#maintenance-form').addEventListener('submit', event => {
  event.preventDefault();
  const vehicleId = state.selectedId, id = state.editingEntry;
  submitForm(event.currentTarget, async data => {
    await maintenancePictureLoad;
    if (maintenancePictureError) throw maintenancePictureError;
    data.picture = $('#maintenance-form [name=picture]').value;
    return store.saveMaintenance(vehicleId, id, data);
  }, $('#maintenance-dialog'), () => refreshVehicles(vehicleId));
});
$('#maintenance-picture-file').addEventListener('change', event => {
  const file = event.currentTarget.files[0];
  if (!file) return;
  const token = ++maintenancePictureToken;
  maintenancePictureError = null;
  $('#maintenance-picture-error').textContent = '';
  $('#maintenance-picture-error').hidden = true;
  maintenancePictureLoad = compressMaintenancePicture(file).then(picture => {
    if (token !== maintenancePictureToken) return;
    $('#maintenance-form [name=picture]').value = picture;
    updateMaintenancePicturePreview();
  }, error => {
    if (token !== maintenancePictureToken) return;
    maintenancePictureError = error;
    $('#maintenance-picture-file').value = '';
    $('#maintenance-picture-error').textContent = error.message;
    $('#maintenance-picture-error').hidden = false;
  });
});
$('#maintenance-picture-remove').addEventListener('click', () => {
  maintenancePictureToken++;
  maintenancePictureLoad = Promise.resolve();
  maintenancePictureError = null;
  $('#maintenance-picture-file').value = '';
  $('#maintenance-form [name=picture]').value = '';
  $('#maintenance-picture-error').textContent = '';
  $('#maintenance-picture-error').hidden = true;
  updateMaintenancePicturePreview();
});
$('#maintenance-picture-enlarge').addEventListener('click', () => {
  const picture = $('#maintenance-form [name=picture]').value;
  if (picture) showMaintenancePicture(picture);
});
$('#maintenance-picture-close').addEventListener('click', closeMaintenancePicture);
$('#maintenance-picture-dialog').addEventListener('cancel', event => {
  event.preventDefault();
  closeMaintenancePicture();
});
$('#note-form').addEventListener('submit', event => {
  event.preventDefault();
  const vehicleId = state.selectedId, id = state.editingNote;
  submitForm(event.currentTarget, data => store.saveNote(vehicleId, id, data), $('#note-dialog'), () => refreshVehicles(vehicleId));
});
$('#reminder-form').addEventListener('submit', event => {
  event.preventDefault();
  const vehicleId = state.selectedId, id = state.editingReminder;
  submitForm(event.currentTarget, data => store.saveReminder(vehicleId, id, data), $('#reminder-dialog'), () => refreshVehicles(vehicleId));
});
$('#archive-vehicle').addEventListener('click', async () => {
  const vehicle = state.vehicles.find(v => v.id === state.selectedId);
  if (!vehicle.archived && !confirm(appText('archiveHistory', { name: vehicle.name }))) return;
  try {
    clearError();
    store.setVehicleArchived(vehicle.id, !vehicle.archived);
    await refreshVehicles(vehicle.id);
  } catch (error) { showError(error.message); }
});
$('#delete-vehicle').addEventListener('click', async () => {
  const vehicle = state.vehicles.find(v => v.id === state.selectedId);
  if (!confirm(appText('deleteAssociated', { name: vehicle.name }))) return;
  try { clearError(); store.deleteVehicle(vehicle.id); await refreshVehicles(); } catch (error) { showError(error.message); }
});
async function deleteMaintenance(entry) {
  const vehicleId = state.selectedId;
  if (!confirm(appText('delete3', { title: entry.title }))) return;
  try { clearError(); store.deleteMaintenance(vehicleId, entry.id); await refreshVehicles(vehicleId); } catch (error) { showError(error.message); }
}
async function deleteNote(note, permanently = false) {
  const vehicleId = state.selectedId;
  if (!confirm(appText(permanently ? 'deleteNotePermanently' : 'deleteNote', { title: note.title }))) return;
  try { clearError(); store.deleteNote(vehicleId, note.id); await refreshVehicles(vehicleId); } catch (error) { showError(error.message); }
}
async function setNoteArchived(note, archived) {
  const vehicleId = state.selectedId;
  try { clearError(); store.setNoteArchived(vehicleId, note.id, archived); await refreshVehicles(vehicleId); } catch (error) { showError(error.message); }
}
async function setNoteImportant(note) {
  const vehicleId = state.selectedId;
  try { clearError(); store.setNoteImportant(vehicleId, note.id, !note.important); await refreshVehicles(vehicleId); } catch (error) { showError(error.message); }
}
async function deleteReminder(reminder, completed) {
  const vehicleId = state.selectedId;
  const question = appText(completed
    ? 'removeSchedule'
    : 'removeSchedule2', { title: reminder.title });
  if (!confirm(question)) return;
  try { clearError(); store.deleteReminder(vehicleId, reminder.id); await refreshVehicles(vehicleId); } catch (error) { showError(error.message); }
}
function downloadBackup() {
  const json = store.exportJson();
  const filename = downloadFilename();
  if (window.HouseholdAndroid?.saveBackup) {
    window.HouseholdAndroid.saveBackup(filename, json);
    return;
  }
  const link = element('a');
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  try {
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
function importSummary(data) {
  const records = data.maintenance.length + data.notes.length + data.reminders.length;
  return appText('vehiclesRecords', {
    count: formatNumber(data.vehicles.length), records: formatNumber(records)
  });
}
function chooseImport(current, imported) {
  const dialog = $('#import-dialog');
  $('#import-current').textContent = appText('session', { summary: importSummary(current) });
  $('#import-incoming').textContent = appText('fileOpen', { summary: importSummary(imported) });
  dialog.returnValue = '';
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
    dialog.showModal();
  });
}
$('#export-data').addEventListener('click', () => {
  try { clearError(); downloadBackup(); } catch (error) { showError(appText('downloadFailed', { error: error.message })); }
});
$('#import-data').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  try {
    clearError();
    if (file.size > 10 * 1024 * 1024) throw new Error(appText('fileLarger'));
    const contents = await file.text();
    const imported = garageStorage.validateData(JSON.parse(contents));
    const current = store.read();
    const snapshot = JSON.stringify(current);
    const choice = await chooseImport(current, imported);
    if (choice !== 'replace' && choice !== 'merge') return;
    if (JSON.stringify(store.read()) !== snapshot) throw new Error(appText('dataChanged'));
    try { downloadBackup(); } catch (error) { throw new Error(appText('creatingBackup', { error: error.message })); }
    if (choice === 'replace') store.importJson(contents);
    else store.mergeJson(contents);
    setDataWarningDismissed(false);
    await refreshVehicles(choice === 'replace' ? null : state.selectedId);
  } catch (error) {
    showError(appText('uploadFailed', {
      error: error instanceof SyntaxError ? appText('fileContain') : error.message
    }));
  } finally { input.value = ''; }
});
window.addEventListener('storage', event => {
  if (event.key !== garageStorage.KEY && event.key !== null) return;
  const openDialog = document.querySelector('dialog[open]');
  if (openDialog) openDialog.close();
  refreshVehicles().then(() => {
    showError(appText(openDialog
      ? 'dataChangedAnother'
      : 'dataUpdated'));
  }).catch(error => showError(error.message));
});
try {
  state.selectedId = store.getSelectedVehicleId();
} catch (error) {
  showError(appText('readVehicle', { error: error.message }));
}
try {
  state.showingOverview = store.getLastView() === 'overview';
} catch (error) {
  showError(appText('readView', { error: error.message }));
}
refreshVehicles().catch(error => showError(error.message));

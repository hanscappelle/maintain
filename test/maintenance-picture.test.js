const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('../public/app.js'), 'utf8');

function compressionContext(blobSizes) {
  const canvases = [];
  const encodings = [];
  let revokedUrl = null;
  class MockImage {
    constructor() {
      this.naturalWidth = 4000;
      this.naturalHeight = 2000;
    }
    set src(value) { this.onload(); }
  }
  const context = {
    appText: key => key,
    Image: MockImage,
    URL: {
      createObjectURL: () => 'blob:source',
      revokeObjectURL: url => { revokedUrl = url; }
    },
    document: {
      createElement: () => {
        const canvas = {
          getContext: () => ({ drawImage() {} }),
          toDataURL(type, quality) {
            encodings.push({ type, quality, width: canvas.width, height: canvas.height });
            const size = blobSizes.shift();
            return `data:image/jpeg;base64,${'A'.repeat(size / 3 * 4)}`;
          }
        };
        canvases.push(canvas);
        return canvas;
      }
    }
  };
  const start = source.indexOf('async function compressMaintenancePicture(');
  const end = source.indexOf('function openNote(', start);
  runInNewContext(source.slice(start, end), context);
  return { context, canvases, encodings, get revokedUrl() { return revokedUrl; } };
}

test('maintenance photos resize to 1280px and encode as compressed JPEG data URLs', async () => {
  const app = compressionContext([300 * 1024, 180 * 1024]);
  const picture = await app.context.compressMaintenancePicture({ size: 8 * 1024 * 1024, type: '' });

  assert.equal(app.encodings[0].type, 'image/jpeg');
  assert.equal(app.encodings[0].quality, 0.72);
  assert.deepEqual(app.encodings.map(({ width, height }) => [width, height]), [[1280, 640], [1024, 512]]);
  assert.match(picture, /^data:image\/jpeg;base64,/);
  assert.equal(app.revokedUrl, 'blob:source');
});

test('maintenance photo upload rejects files larger than 25 MB', async () => {
  const app = compressionContext([]);
  await assert.rejects(
    app.context.compressMaintenancePicture({ size: 26 * 1024 * 1024, type: 'image/jpeg' }),
    /photoTooLargeUpload/
  );
});

test('opening a photo from the edit form uses a popup dialog and restores the form when closed', () => {
  const maintenanceDialog = {
    open: true,
    close() { this.open = false; },
    showModal() { this.open = true; }
  };
  const pictureDialog = {
    open: false,
    showModal() { events.push('show'); this.open = true; },
    close() { this.open = false; }
  };
  const events = [];
  const image = {};
  Object.defineProperty(image, 'src', {
    set(value) { this.value = value; events.push('src'); },
    get() { return this.value; }
  });
  const context = {
    maintenancePictureRestoreEditor: false,
    appText: () => 'Maintenance photo',
    requestAnimationFrame: callback => callback(),
    $: selector => ({
      '#maintenance-picture-large': image,
      '#maintenance-dialog': maintenanceDialog,
      '#maintenance-picture-dialog': pictureDialog
    })[selector]
  };
  const start = source.indexOf('function showMaintenancePicture(');
  const end = source.indexOf('async function compressMaintenancePicture(', start);
  runInNewContext(source.slice(start, end), context);

  context.showMaintenancePicture('data:image/jpeg;base64,/9j/2Q==');

  assert.equal(maintenanceDialog.open, false);
  assert.equal(pictureDialog.open, true);
  assert.deepEqual(events, ['show', 'src']);
  assert.equal(image.src, 'data:image/jpeg;base64,/9j/2Q==');
  assert.equal(image.alt, 'Maintenance photo');
  context.closeMaintenancePicture();
  assert.equal(pictureDialog.open, false);
  assert.equal(image.src, '');
  assert.equal(maintenanceDialog.open, true);
});

test('maintenance history shows a thumbnail that opens the full photo', () => {
  const body = node('tbody'), empty = node('p');
  let enlarged = null;
  const context = {
    state: { entries: [{
      id: 1, title: 'Oil change', performed_on: '2026-01-01', odometer: 12000,
      description: '', cost: null, picture: 'data:image/jpeg;base64,/9j/2Q=='
    }] },
    $: selector => ({ '#history-body': body, '#history-empty': empty })[selector],
    element: node,
    linkedText: (tag, className, text) => node(tag, className, text),
    maintenanceDescription: () => node('span'),
    action: (label, className, iconPath, handler) => {
      const button = node('button', className);
      button.handler = handler;
      return button;
    },
    appText: key => key,
    formatDate: value => value,
    formatNumber: value => String(value),
    formatCurrency: value => String(value),
    showMaintenancePicture: picture => { enlarged = picture; },
    openMaintenance() {},
    deleteMaintenance() {}
  };
  const start = source.indexOf('function renderHistory()');
  const end = source.indexOf('function renderCostChart()', start);
  runInNewContext(`${source.slice(start, end)}\nrenderHistory();`, context);

  const work = body.children[0].children[1];
  const thumbnail = work.children[1];
  assert.equal(thumbnail.className, 'maintenance-picture');
  assert.equal(thumbnail.children[0].tag, 'img');
  thumbnail.listeners.click();
  assert.equal(enlarged, 'data:image/jpeg;base64,/9j/2Q==');
});

function node(tag, className = '', textContent = '') {
  return {
    tag, className, textContent, children: [], attributes: {}, listeners: {}, dataset: {},
    setAttribute(key, value) { this.attributes[key] = String(value); },
    addEventListener(key, handler) { this.listeners[key] = handler; },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; }
  };
}
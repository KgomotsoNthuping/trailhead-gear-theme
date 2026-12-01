const fs = require('node:fs');
const path = require('node:path');

const filename = path.resolve(__dirname, '..', 'config', 'settings_data.json');
const defaults = {
  'trail-light': {
    background: '#F6F5F0',
    text: '#17261F',
    button: '#1F4D3A',
    button_text: '#FFFFFF'
  },
  'night-camp': {
    background: '#10251E',
    text: '#F7F6F2',
    button: '#D4E9A5',
    button_text: '#10251E'
  }
};

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function main() {
  const original = fs.readFileSync(filename, 'utf8');
  const bom = original.startsWith('\uFEFF') ? '\uFEFF' : '';
  const text = original.slice(bom.length);
  const header = text.match(/^\s*\/\*[\s\S]*?\*\/\s*/)?.[0] || '';
  let data;
  try {
    data = JSON.parse(text.slice(header.length));
  } catch {
    throw new Error('settings_data.json could not be parsed. No settings were changed.');
  }
  if (!isObject(data)) throw new Error('Expected a settings object. No settings were changed.');
  const current = typeof data.current === 'string' ? data.presets?.[data.current] : data.current;
  if (!isObject(current)) throw new Error('The active theme settings were not found. No settings were changed.');
  if (Object.hasOwn(current, 'color_schemes') && !isObject(current.color_schemes)) {
    throw new Error('Existing colour schemes have an unexpected format. No settings were changed.');
  }
  let changed = false;
  if (!Object.hasOwn(current, 'color_schemes')) {
    current.color_schemes = {};
    changed = true;
  }
  for (const [id, fields] of Object.entries(defaults)) {
    if (!Object.hasOwn(current.color_schemes, id)) {
      current.color_schemes[id] = { settings: { ...fields } };
      changed = true;
      continue;
    }
    const scheme = current.color_schemes[id];
    if (!isObject(scheme)) throw new Error('Scheme ' + id + ' has an unexpected format. No settings were changed.');
    if (!Object.hasOwn(scheme, 'settings')) {
      scheme.settings = {};
      changed = true;
    }
    if (!isObject(scheme.settings)) throw new Error('Scheme ' + id + ' settings have an unexpected format. No settings were changed.');
    for (const [key, value] of Object.entries(fields)) {
      if (!Object.hasOwn(scheme.settings, key)) {
        scheme.settings[key] = value;
        changed = true;
      }
    }
  }
  if (!changed) {
    console.log('Colour schemes are already initialised. Existing values were kept.');
    return;
  }
  const temporary = filename + '.seed-' + process.pid + '.tmp';
  const next = bom + header + JSON.stringify(data, null, 2) + '\n';
  fs.writeFileSync(temporary, next, { encoding: 'utf8', flag: 'wx' });
  try {
    if (fs.readFileSync(filename, 'utf8') !== original) throw new Error('Settings changed while initialising. Pull the latest settings and try again.');
    fs.renameSync(temporary, filename);
  } finally {
    if (fs.existsSync(temporary)) fs.rmSync(temporary);
  }
  console.log('Added missing Trail light and Night camp settings. Existing values were kept.');
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

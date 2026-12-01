const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};
const read = filename => fs.readFileSync(path.join(root, filename), 'utf8');
const parse = (filename, generated = false) => {
  let content = read(filename).replace(/^\uFEFF/, '');
  if (generated) content = content.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, '');
  return JSON.parse(content);
};
const lookup = (object, key) => key.split('.').reduce((value, part) => value?.[part], object);
const ids = settings => new Map((settings || []).filter(item => item.id).map(item => [item.id, item]));
const expectedBlocks = {
  text: { text: 'text', text_style: 'select', alignment: 'text_alignment' },
  group: { layout_direction: 'select', alignment: 'select', padding: 'range', gap: 'range' },
  'trail-image': { image: 'image_picker', image_ratio: 'select' },
  'trail-button': { label: 'text', link: 'url', style: 'select' },
  stat: { value: 'text', label: 'text', small_unit: 'checkbox' },
  'gear-pick': { product: 'product' },
  '_trail-heading': { text: 'text', show_heading: 'checkbox' }
};
const expectedSection = { color_scheme: 'color_scheme', layout: 'select', split_ratio: 'select', gap: 'range', padding_top: 'range', padding_bottom: 'range' };
const schemas = new Map();
const sources = new Map();

function settingContract(settings, expected, scope) {
  const actual = ids(settings);
  check(actual.size === (settings || []).filter(item => item.id).length, scope + ': duplicate setting ID.');
  for (const [id, type] of Object.entries(expected)) {
    check(actual.has(id), scope + ': missing stable setting ID ' + id + '.');
    if (actual.has(id)) check(actual.get(id).type === type, scope + ': changed setting type for ' + id + '.');
  }
}

function sameOptions(schema, id, values, scope) {
  const setting = ids(schema.settings).get(id);
  const actual = setting?.options?.map(option => option.value).sort();
  check(JSON.stringify(actual) === JSON.stringify([...values].sort()), scope + ': changed saved option values for ' + id + '.');
}

function schemaFile(filename, name, expected) {
  const source = read(filename);
  const matches = [...source.matchAll(/\{%\s*schema\s*%\}([\s\S]*?)\{%\s*endschema\s*%\}/g)];
  if (matches.length !== 1) throw new Error(filename + ': expected one schema tag.');
  const schema = JSON.parse(matches[0][1]);
  schemas.set(name, schema);
  sources.set(name, source);
  settingContract(schema.settings, expected, filename);
  check(Array.isArray(schema.presets) && schema.presets.length > 0, filename + ': preset missing.');
  if (name !== 'trail-ready') {
    check(schema.tag === null, filename + ': keep tag null for conditional roots.');
    check((source.match(/\{\{\s*block.shopify_attributes\s*\}\}/g) || []).length === 1, filename + ': expected one editor root attribute.');
    check(source.includes('{% doc %}'), filename + ': LiquidDoc header missing.');
  }
  return schema;
}

function translations(value, locale, scope) {
  if (typeof value === 'string' && value.startsWith('t:')) {
    check(typeof lookup(locale, value.slice(2)) === 'string', scope + ': missing schema translation ' + value + '.');
  } else if (value && typeof value === 'object') {
    for (const child of Object.values(value)) translations(child, locale, scope);
  }
}

function presetBlocks(blocks, parent, depth = 1) {
  const parentSchema = schemas.get(parent);
  const allowed = (parentSchema.blocks || []).map(item => item.type);
  for (const block of blocks || []) {
    const target = schemas.get(block.type);
    check(Boolean(target), parent + ': preset references missing theme block ' + block.type + '.');
    check(depth <= 8, parent + ': preset exceeds eight nesting levels.');
    if (block.static) {
      const calls = [...sources.get(parent).matchAll(/content_for\s+['"]block['"]([^%]*)%\}/g)];
      const matchingCall = calls.some(match => {
        const type = match[1].match(/type:\s*['"]([^'"]+)['"]/)?.[1];
        const id = match[1].match(/id:\s*['"]([^'"]+)['"]/)?.[1];
        return type === block.type && id === block.id;
      });
      check(matchingCall, parent + ': static preset does not match its fixed Liquid type and ID.');
    } else {
      check(allowed.includes(block.type), parent + ': preset target is outside its allowlist: ' + block.type + '.');
    }
    if (!target) continue;
    const settings = ids(target.settings);
    for (const key of Object.keys(block.settings || {})) check(settings.has(key), block.type + ': unknown preset setting ' + key + '.');
    presetBlocks(block.blocks, block.type, depth + 1);
  }
}

function luminance(hex) {
  if (typeof hex !== 'string' || !/^#[\da-f]{6}$/i.test(hex)) throw new Error('Expected a six-digit hex colour, received ' + hex + '.');
  const values = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  return values.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
}

function contrast(first, second) {
  const values = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (values[1] + 0.05) / (values[0] + 0.05);
}

function main() {
  const schemaLocale = parse('locales/en.default.schema.json');
  const storefrontLocale = parse('locales/en.default.json');
  const globalSchema = parse('config/settings_schema.json');
  const globalSettings = globalSchema.flatMap(group => group.settings || []);
  settingContract(globalSettings, { type_primary_font: 'font_picker', max_page_width: 'select', min_page_margin: 'range', background_color: 'color', foreground_color: 'color', input_corner_radius: 'range', color_schemes: 'color_scheme_group' }, 'Global settings');
  const schemeGroup = ids(globalSettings).get('color_schemes');
  if (!schemeGroup) throw new Error('Global colour scheme group missing.');
  settingContract(schemeGroup.definition, { background: 'color', text: 'color', button: 'color', button_text: 'color' }, 'Colour scheme fields');
  translations(globalSchema, schemaLocale, 'Global settings');
  for (const [name, expected] of Object.entries(expectedBlocks)) schemaFile('blocks/' + name + '.liquid', name, expected);
  const section = schemaFile('sections/trail-ready.liquid', 'trail-ready', expectedSection);
  check(JSON.stringify(section.blocks) === JSON.stringify([{ type: 'group' }]), 'Trail-ready: keep only theme groups as dynamic children.');
  check(JSON.stringify(schemas.get('group').blocks?.map(block => block.type).sort()) === JSON.stringify(['group', 'text', 'trail-image', 'trail-button', 'stat', 'gear-pick'].sort()), 'Group: changed the documented block allowlist.');
  sameOptions(schemas.get('text'), 'text_style', ['text--title', 'text--subtitle', 'text--normal'], 'Text');
  sameOptions(schemas.get('group'), 'layout_direction', ['group--horizontal', 'group--vertical'], 'Group');
  sameOptions(schemas.get('group'), 'alignment', ['flex-start', 'center', 'flex-end'], 'Group');
  check(ids(section.settings).get('split_ratio')?.visible_if === "{{ section.settings.layout == 'split' }}", 'Trail-ready: column proportions must be conditional on Split.');
  check(section.presets?.length >= 2, 'Trail-ready: at least two section presets are required.');
  for (const [name, schema] of schemas) {
    translations(schema, schemaLocale, name);
    for (const match of sources.get(name).matchAll(/['"](trailhead\.[\w.]+)['"]\s*\|\s*t\b/g)) {
      check(typeof lookup(storefrontLocale, match[1]) === 'string', name + ': missing rendered translation ' + match[1] + '.');
    }
    for (const preset of schema.presets || []) {
      for (const key of Object.keys(preset.settings || {})) check(ids(schema.settings).has(key), name + ': unknown preset setting ' + key + '.');
      presetBlocks(preset.blocks, name);
    }
  }
  for (const preset of section.presets || []) {
    check(preset.blocks?.filter(block => block.static && block.id === 'heading' && block.type === '_trail-heading').length === 1, 'Trail-ready: each preset must preserve the fixed heading.');
  }
  const data = parse('config/settings_data.json', true);
  const current = typeof data.current === 'string' ? data.presets?.[data.current] : data.current;
  const schemes = current?.color_schemes || {};
  for (const id of ['trail-light', 'night-camp']) check(Boolean(schemes[id]), 'Missing starter scheme ' + id + '; run the colour seeder.');
  const ratios = {};
  for (const [id, scheme] of Object.entries(schemes)) {
    try {
      const colours = scheme.settings;
      const text = contrast(colours.text, colours.background);
      const button = contrast(colours.button_text, colours.button);
      check(text >= 4.5 && button >= 4.5, id + ': text or button contrast is below 4.5:1.');
      ratios[id] = { text: Number(text.toFixed(2)), button: Number(button.toFixed(2)) };
    } catch (error) {
      failures.push(id + ': ' + error.message);
    }
  }
  if (failures.length) {
    console.error(failures.map(message => '- ' + message).join('\n'));
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify({ valid: true, schemas: schemas.size, stableSettingContracts: true, presetTargetsAndTranslations: true, contrast: ratios, filesModified: 0 }, null, 2));
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

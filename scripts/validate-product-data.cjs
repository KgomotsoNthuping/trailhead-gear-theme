const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const readJson = filename => JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, '').replace(/^\s*\/\*[\s\S]*?\*\/\s*/, ''));
const contract = readJson(path.join(root, 'graphql/product-data-contract.json'));

function validateDefinitions(response) {
  const errors = [];
  const check = (condition, message) => { if (!condition) errors.push(message); };
  if (!response || (Object.hasOwn(response, 'errors') && (!Array.isArray(response.errors) || response.errors.length > 0))) return { valid: false, errors: ['The response contains top-level GraphQL errors.'] };
  const data = response.data || {};
  const validations = field => Object.fromEntries((Array.isArray(field?.validations) ? field.validations : []).map(value => [value.name, value.value]));
  const number = value => typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  const json = value => { try { return JSON.parse(value); } catch { return null; } };
  const grams = value => {
    const parsed = json(value);
    const units = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237, grams: 1, kilograms: 1000, ounces: 28.349523125, pounds: 453.59237 };
    if (!parsed || typeof parsed.value !== 'number' || !Number.isFinite(parsed.value) || !Object.hasOwn(units, parsed.unit)) return NaN;
    return parsed.value * units[parsed.unit];
  };
  for (const name of ['weight', 'rating', 'materials', 'chart']) {
    const field = data[name];
    const expected = contract[name];
    check(Boolean(field), 'Missing definition: custom.' + expected.key);
    check(field?.namespace === contract.namespace && field?.key === expected.key && field?.ownerType === 'PRODUCT', 'Wrong product identifier: ' + expected.key);
    check(field?.type?.name === expected.type, 'Wrong type: custom.' + expected.key);
    check(field?.access?.storefront === 'PUBLIC_READ', 'Enable Storefronts access: custom.' + expected.key);
  }
  const weight = validations(data.weight);
  check(grams(weight.min) === contract.weight.minimumGrams, 'Weight minimum must equal 1 g.');
  check(grams(weight.max) === contract.weight.maximumGrams, 'Weight maximum must equal 25 kg.');
  const choices = json(validations(data.rating).choices);
  check(Array.isArray(choices) && choices.length === contract.rating.choices.length && new Set(choices).size === choices.length && contract.rating.choices.every(value => choices.includes(value)), 'Waterproof choices must match the four exact labels.');
  const materials = validations(data.materials);
  check(number(materials['list.min']) === contract.materials.minimumItems && number(materials['list.max']) === contract.materials.maximumItems, 'Materials must allow 1 to 12 items.');
  const chart = data.sizeChart;
  check(chart?.type === contract.sizeChart.type && typeof chart?.id === 'string' && chart.id.startsWith('gid://shopify/MetaobjectDefinition/'), 'Missing Size chart definition with type size_chart.');
  check(chart?.access?.storefront === 'PUBLIC_READ', 'Enable Storefronts access on Size chart.');
  check(chart?.capabilities?.publishable?.enabled === true, 'Enable Active-draft status on Size chart.');
  const reference = validations(data.chart).metaobject_definition_id;
  check(typeof reference === 'string' && reference === chart?.id, 'The product chart reference must be limited to the Size chart definition.');
  const fields = Array.isArray(chart?.fieldDefinitions) ? chart.fieldDefinitions : [];
  check(new Set(fields.map(field => field.key)).size === fields.length, 'Size chart contains duplicate field keys.');
  check(!fields.some(field => field.required && !contract.sizeChart.fields.some(expected => expected.key === field.key)), 'Extra required Size chart fields would prevent the Packs entry from being created.');
  for (const expected of contract.sizeChart.fields) {
    const field = fields.find(item => item.key === expected.key);
    check(field?.type?.name === expected.type && field?.required === expected.required, 'Wrong type or required setting on Size chart: ' + expected.key);
    const rules = validations(field);
    for (const [name, value] of Object.entries(expected.validations)) check(number(rules[name]) === value, 'Wrong ' + name + ' validation on Size chart: ' + expected.key);
  }
  return { valid: errors.length === 0, errors };
}

function savedWeightBinding(template) {
  const section = Object.values(template.sections || {}).find(item => item.type === 'product' && item.disabled !== true);
  const visit = blocks => Object.values(blocks || {}).some(block => {
    if (block.disabled === true) return false;
    const value = block?.settings?.value;
    if (block.type === 'stat' && typeof value === 'string' && /\{\{[\s\S]*\b(?:product|closest\.product)\.metafields\.custom\.weight\b[\s\S]*\}\}/.test(value)) return true;
    return visit(block.blocks);
  });
  return Boolean(section && visit(section.blocks));
}

function validateProject() {
  const failures = [];
  const check = (condition, message) => { if (!condition) failures.push(message); };
  const schema = file => {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    const matches = [...source.matchAll(/\{%\s*schema\s*%\}([\s\S]*?)\{%\s*endschema\s*%\}/g)];
    if (matches.length !== 1) throw new Error('Expected one schema: ' + file);
    return JSON.parse(matches[0][1]);
  };
  const section = schema('sections/product.liquid');
  check(section.blocks?.some(block => block.type === 'stat'), 'The Product section must support Stat blocks.');
  const stat = schema('blocks/stat.liquid');
  for (const [id, type] of Object.entries({ value: 'text', label: 'text', small_unit: 'checkbox' })) check(stat.settings?.some(setting => setting.id === id && setting.type === type), 'Preserve Stat setting: ' + id);
  check(stat.presets?.some(preset => preset.name === 't:trailhead.blocks.stat.weight_preset' && preset.settings?.value === ''), 'Keep the Product weight preset value empty until connected.');
  const locale = readJson(path.join(root, 'locales/en.default.json'));
  for (const key of ['heading', 'weight', 'waterproof_rating', 'materials', 'size_chart', 'size', 'size_chart_for']) check(typeof locale.trailhead?.specs?.[key] === 'string' && locale.trailhead.specs[key].trim().length > 0, 'Missing specification label: ' + key);
  const variables = readJson(path.join(root, 'graphql/variables/read-product-data-definitions.json'));
  for (const name of ['weight', 'rating', 'materials', 'chart']) check(variables[name]?.namespace === contract.namespace && variables[name]?.key === contract[name].key && variables[name]?.ownerType === 'PRODUCT', 'Definition variables differ from the contract: ' + name);
  check(variables.chartType === contract.sizeChart.type, 'Wrong chart definition type in variables.');
  return { valid: failures.length === 0, errors: failures, savedWeightBinding: savedWeightBinding(readJson(path.join(root, 'templates/product.json'))) };
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    const requireBinding = args.includes('--require-binding');
    const filenames = args.filter(value => value !== '--require-binding');
    if (filenames.length > 1 || filenames.some(value => value.startsWith('--'))) throw new Error('Usage: node scripts/validate-product-data.cjs [graphql/local/definitions-response.json] [--require-binding]');
    const project = validateProject();
    const definitions = filenames.length ? validateDefinitions(readJson(path.resolve(filenames[0]))) : null;
    const errors = [...project.errors, ...(definitions?.errors || [])];
    if (requireBinding && !project.savedWeightBinding) errors.push('Save the product weight dynamic source in the product template first.');
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(JSON.stringify({ projectFilesValid: true, definitionsChecked: definitions !== null, definitionsValid: definitions?.valid ?? null, savedWeightBinding: project.savedWeightBinding, liveVisualChecks: 'Pending; inspect the actual storefront.', storeWrites: 0 }, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { validateDefinitions, savedWeightBinding, validateProject };

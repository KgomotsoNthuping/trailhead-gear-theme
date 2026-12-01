const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
const { validateDefinitions, savedWeightBinding, validateProject } = require('./validate-product-data.cjs');

const rules = object => Object.entries(object).map(([name, value]) => ({ name, value: typeof value === 'string' ? value : JSON.stringify(value) }));
const definition = (key, type, validations) => ({ namespace: 'custom', key, ownerType: 'PRODUCT', type: { name: type }, access: { storefront: 'PUBLIC_READ' }, validations: rules(validations) });
const chartId = 'gid://shopify/MetaobjectDefinition/FIXTURE_CHART';
const fixture = () => ({ data: {
  weight: definition('weight', 'weight', { min: { value: 0.001, unit: 'kg' }, max: { value: 25000, unit: 'g' } }),
  rating: definition('waterproof_rating', 'single_line_text_field', { choices: ['Waterproof 20 000 mm', 'Water-resistant', 'Not waterproof', 'Waterproof 10 000 mm'] }),
  materials: definition('materials', 'list.single_line_text_field', { 'list.min': 1, 'list.max': 12 }),
  chart: definition('size_chart', 'metaobject_reference', { metaobject_definition_id: chartId }),
  sizeChart: { id: chartId, type: 'size_chart', access: { storefront: 'PUBLIC_READ' }, capabilities: { publishable: { enabled: true } }, fieldDefinitions: [
    { key: 'title', required: true, type: { name: 'single_line_text_field' }, validations: rules({ max: 80 }) },
    { key: 'measurement_label', required: true, type: { name: 'single_line_text_field' }, validations: rules({ max: 80 }) },
    { key: 'sizes', required: true, type: { name: 'list.single_line_text_field' }, validations: rules({ 'list.min': 1, 'list.max': 20 }) },
    { key: 'measurements_cm', required: true, type: { name: 'list.number_decimal' }, validations: rules({ 'list.min': 1, 'list.max': 20, min: 0.1, max: 250 }) }
  ] }
} });
const rejected = [];
const reject = (name, change) => {
  const value = fixture();
  change(value);
  const result = validateDefinitions(value);
  assert.equal(result.valid, false, name);
  assert.ok(result.errors.length > 0, name);
  rejected.push(name);
};
assert.deepEqual(validateDefinitions(fixture()), { valid: true, errors: [] });
const longUnits = fixture();
longUnits.data.weight.validations = rules({ min: { value: 1, unit: 'grams' }, max: { value: 25, unit: 'kilograms' } });
assert.equal(validateDefinitions(longUnits).valid, true);
reject('zero weight minimum', value => { value.data.weight.validations = rules({ min: { value: 0, unit: 'g' }, max: { value: 25, unit: 'kg' } }); });
reject('missing weight validation', value => { value.data.weight.validations = []; });
reject('wrong weight maximum', value => { value.data.weight.validations = rules({ min: { value: 1, unit: 'g' }, max: { value: 50, unit: 'kg' } }); });
reject('dimension instead of weight', value => { value.data.weight.type.name = 'dimension'; });
reject('variant instead of product definition', value => { value.data.weight.ownerType = 'PRODUCTVARIANT'; });
reject('wrong namespace', value => { value.data.weight.namespace = 'app--fixture'; });
reject('missing product definition', value => { value.data.weight = null; });
reject('changed rating capitalization', value => { value.data.rating.validations = rules({ choices: ['Not Waterproof', 'Water-resistant', 'Waterproof 10 000 mm', 'Waterproof 20 000 mm'] }); });
reject('extra rating choice', value => { value.data.rating.validations = rules({ choices: ['Not waterproof', 'Water-resistant', 'Waterproof 10 000 mm', 'Waterproof 20 000 mm', 'Other'] }); });
reject('unbounded material list', value => { value.data.materials.validations = []; });
reject('product field storefront access disabled', value => { value.data.materials.access.storefront = 'NONE'; });
reject('chart storefront access disabled', value => { value.data.sizeChart.access.storefront = 'NONE'; });
reject('active-draft capability disabled', value => { value.data.sizeChart.capabilities.publishable.enabled = false; });
reject('reference restricted to another chart definition', value => { value.data.chart.validations = rules({ metaobject_definition_id: 'gid://shopify/MetaobjectDefinition/FIXTURE_OTHER' }); });
reject('unrestricted reference', value => { value.data.chart.validations = []; });
reject('missing chart definition', value => { value.data.sizeChart = null; });
reject('wrong chart field key', value => { value.data.sizeChart.fieldDefinitions[0].key = 'heading'; });
reject('chart field not required', value => { value.data.sizeChart.fieldDefinitions[0].required = false; });
reject('wrong chart list type', value => { value.data.sizeChart.fieldDefinitions[2].type.name = 'single_line_text_field'; });
reject('wrong decimal minimum', value => { value.data.sizeChart.fieldDefinitions[3].validations = rules({ 'list.min': 1, 'list.max': 20, min: 0, max: 250 }); });
reject('duplicate chart key', value => { value.data.sizeChart.fieldDefinitions.push(value.data.sizeChart.fieldDefinitions[0]); });
reject('additional required chart field', value => { value.data.sizeChart.fieldDefinitions.push({ key: 'notes', required: true, type: { name: 'single_line_text_field' }, validations: [] }); });
reject('partial data with GraphQL errors', value => { value.errors = [{ message: 'Synthetic permission failure' }]; });
const template = value => ({ sections: { main: { type: 'product', blocks: { weight: { type: 'stat', settings: { value } } } } } });
const bindingCases = [
  ['{{ product.metafields.custom.weight }}', true],
  ['{{ product.metafields.custom.weight.value }}', true],
  ['{{ closest.product.metafields.custom.weight.value }}', true],
  ['1.6 kg', false],
  ['', false],
  ['{{ product.metafields.other.weight }}', false],
  ['{{ product.metafields.custom.weight_label }}', false]
];
for (const [value, expected] of bindingCases) assert.equal(savedWeightBinding(template(value)), expected, value);
assert.equal(savedWeightBinding({ sections: {} }), false);
const disabledBlock = template('{{ product.metafields.custom.weight }}');
disabledBlock.sections.main.blocks.weight.disabled = true;
assert.equal(savedWeightBinding(disabledBlock), false);
const disabledSection = template('{{ product.metafields.custom.weight }}');
disabledSection.sections.main.disabled = true;
assert.equal(savedWeightBinding(disabledSection), false);
assert.equal(validateProject().valid, true);
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'trailhead-definitions-'));
try {
  const filename = path.join(temporary, 'definitions.json');
  fs.writeFileSync(filename, JSON.stringify(fixture()));
  const command = path.join(__dirname, 'validate-product-data.cjs');
  const valid = JSON.parse(execFileSync(process.execPath, [command, filename], { encoding: 'utf8' }));
  assert.equal(valid.definitionsChecked, true);
  assert.equal(valid.definitionsValid, true);
  const bad = fixture();
  bad.data.weight.validations = [];
  fs.writeFileSync(filename, JSON.stringify(bad));
  const invalid = spawnSync(process.execPath, [command, filename], { encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, '');
  console.log(JSON.stringify({ passed: true, fixtureDescription: 'Synthetic definition responses and template settings. No native store definitions or bindings were created or verified.', equivalentWeightUnitsAccepted: true, ratingChoiceOrderIndependent: true, rejectedDefinitionCases: rejected, savedBindingCases: bindingCases.map(([value, connected]) => ({ value, connected })), emptyTemplateHandled: true, disabledBlocksAndSectionsIgnored: true, projectContractsValid: true, cliSuccessAndFailureVerified: true, actualStoreChecks: 'Pending' }, null, 2));
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}

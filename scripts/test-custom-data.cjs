const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { collectMissingWeights } = require('./collect-missing-weights.cjs');

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'trailhead-catalogue-'));
const product = index => ({ id: 'gid://shopify/Product/FIXTURE_' + index, title: 'Fixture product ' + index, handle: 'fixture-product-' + index, weight: null });
const weight = (value = 1.6, unit = 'kilograms') => ({ namespace: 'custom', key: 'weight', type: 'weight', value: JSON.stringify({ value, unit }) });
const products = Array.from({ length: 30 }, (_, index) => product(index + 1));
for (const index of [0, 1, 9, 11, 14, 16]) products[index].weight = weight();

function fixture() {
  return {
    manifest: { pages: [{ variables: 'variables-1.json', response: 'response-1.json' }, { variables: 'variables-2.json', response: 'response-2.json' }] },
    variables: [{ first: 20, after: null, countLimit: null }, { first: 20, after: 'fixture-cursor-20', countLimit: null }],
    responses: [
      { data: { productsCount: { count: 30, precision: 'EXACT' }, products: { nodes: structuredClone(products.slice(0, 20)), pageInfo: { hasNextPage: true, endCursor: 'fixture-cursor-20' } } } },
      { data: { productsCount: { count: 30, precision: 'EXACT' }, products: { nodes: structuredClone(products.slice(20)), pageInfo: { hasNextPage: false, endCursor: 'fixture-cursor-30' } } } }
    ]
  };
}

function save(value) {
  const manifest = path.join(temporary, 'catalogue-pages.json');
  fs.writeFileSync(manifest, JSON.stringify(value.manifest));
  value.variables.forEach((variables, index) => fs.writeFileSync(path.join(temporary, 'variables-' + (index + 1) + '.json'), JSON.stringify(variables)));
  value.responses.forEach((response, index) => fs.writeFileSync(path.join(temporary, 'response-' + (index + 1) + '.json'), JSON.stringify(response)));
  return manifest;
}

try {
  const initial = collectMissingWeights(save(fixture()));
  assert.equal(initial.complete, true);
  assert.equal(initial.checkedProducts, 30);
  assert.equal(initial.missingWeightCount, 24);
  assert.equal(initial.invalidWeightCount, 0);
  assert.equal(initial.allWeightsValid, false);
  const filled = fixture();
  for (const response of filled.responses) for (const item of response.data.products.nodes) item.weight = weight();
  const manifest = save(filled);
  const complete = collectMissingWeights(manifest);
  assert.equal(complete.missingWeightCount, 0);
  assert.equal(complete.invalidWeightCount, 0);
  assert.equal(complete.allWeightsValid, true);
  const cli = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, 'collect-missing-weights.cjs'), manifest], { encoding: 'utf8' }));
  assert.deepEqual(cli, complete);
  const firstPageFilled = fixture();
  for (const item of firstPageFilled.responses[0].data.products.nodes) item.weight = weight();
  assert.equal(collectMissingWeights(save(firstPageFilled)).missingWeightCount, 10);
  const rejected = [];
  const rejects = (name, change) => {
    const value = fixture();
    change(value);
    assert.throws(() => collectMissingWeights(save(value)), Error, name);
    rejected.push(name);
  };
  rejects('missing final page', value => { value.manifest.pages.pop(); });
  rejects('wrong next-page cursor', value => { value.variables[1].after = 'wrong-cursor'; });
  rejects('restarted second page', value => { value.variables[1].after = null; });
  rejects('wrong page size', value => { value.variables[0].first = 10; });
  rejects('capped catalogue count', value => { value.variables[0].countLimit = 30; });
  rejects('GraphQL errors with partial data', value => { value.responses[0].errors = [{ message: 'Fixture failure' }]; });
  rejects('missing response data', value => { delete value.responses[0].data; });
  rejects('estimated catalogue count', value => { value.responses[0].data.productsCount.precision = 'AT_LEAST'; });
  rejects('catalogue count changed between pages', value => { value.responses[1].data.productsCount.count = 31; });
  rejects('missing catalogue product', value => { value.responses[1].data.products.nodes.pop(); });
  rejects('duplicate product across pages', value => { value.responses[1].data.products.nodes[0] = value.responses[0].data.products.nodes[0]; });
  rejects('repeated end cursor', value => { value.responses[1].data.products.pageInfo.endCursor = 'fixture-cursor-20'; });
  rejects('blank end cursor', value => { value.responses[0].data.products.pageInfo.endCursor = ''; });
  rejects('missing pageInfo', value => { delete value.responses[0].data.products.pageInfo; });
  rejects('invalid hasNextPage', value => { value.responses[0].data.products.pageInfo.hasNextPage = 'true'; });
  rejects('extra page after final response', value => { value.responses[0].data.products.pageInfo.hasNextPage = false; });
  rejects('oversized response page', value => { value.responses[0].data.products.nodes.push(product(31)); });
  rejects('incomplete intermediate page', value => { value.responses[0].data.products.nodes.pop(); });
  rejects('weight selection missing', value => { delete value.responses[0].data.products.nodes[0].weight; });
  rejects('product identity missing', value => { delete value.responses[0].data.products.nodes[0].id; });
  const invalid = [
    ['wrong metafield type', { ...weight(), type: 'single_line_text_field' }],
    ['wrong namespace', { ...weight(), namespace: 'app--fixture' }],
    ['malformed JSON', { ...weight(), value: '{' }],
    ['negative weight', weight(-60, 'grams')],
    ['zero weight', weight(0, 'grams')],
    ['over maximum', weight(25.1)],
    ['abbreviated API unit', weight(1.6, 'kg')],
    ['string amount', weight('1.6')]
  ];
  for (const [name, field] of invalid) {
    const value = structuredClone(filled);
    value.responses[1].data.products.nodes[9].weight = field;
    const result = collectMissingWeights(save(value));
    assert.equal(result.missingWeightCount, 0, name);
    assert.equal(result.invalidWeightCount, 1, name);
    assert.equal(result.allWeightsValid, false, name);
  }
  for (const [amount, unit] of [[1, 'grams'], [25, 'kilograms'], [1, 'ounces'], [1, 'pounds']]) {
    const value = structuredClone(filled);
    value.responses[0].data.products.nodes[0].weight = weight(amount, unit);
    assert.equal(collectMissingWeights(save(value)).allWeightsValid, true);
  }
  const empty = { manifest: { pages: [{ variables: 'variables-1.json', response: 'response-1.json' }] }, variables: [{ first: 20, after: null, countLimit: null }], responses: [{ data: { productsCount: { count: 0, precision: 'EXACT' }, products: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } } }] };
  assert.equal(collectMissingWeights(save(empty)).checkedProducts, 0);
  const incomplete = fixture();
  incomplete.manifest.pages.pop();
  const refused = spawnSync(process.execPath, [path.join(__dirname, 'collect-missing-weights.cjs'), save(incomplete)], { encoding: 'utf8' });
  assert.equal(refused.status, 1);
  assert.equal(refused.stdout, '');
  assert.match(refused.stderr, /another page is required/);
  console.log(JSON.stringify({ passed: true, fixtureDescription: 'Synthetic offline catalogue responses and fixture IDs; no network requests or live store writes.', pageSizes: [20, 10], catalogueProducts: 30, manuallyPopulatedFixtureProducts: 6, initialMissingWeights: initial.missingWeightCount, completedMissingWeights: complete.missingWeightCount, firstPageFullSecondPageMissing: 10, rejectedCoverageCases: rejected, invalidWeightsReportedSeparately: invalid.map(([name]) => name), acceptedBoundaryAndUnitCases: 4, emptyCatalogueSupported: true, cliSuccessAndFailureExitCodes: true, incompleteScanProducesNoSuccessOutput: true }, null, 2));
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}

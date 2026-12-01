const fs = require('node:fs');
const path = require('node:path');

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function readJson(filename) {
  return JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''));
}

function invalidWeight(field) {
  if (!field || field.namespace !== 'custom' || field.key !== 'weight' || field.type !== 'weight') return 'Expected a custom.weight field of type weight.';
  if (typeof field.value !== 'string') return 'Expected the metafield value to be a JSON string.';
  let value;
  try {
    value = JSON.parse(field.value);
  } catch {
    return 'The weight value is not valid JSON.';
  }
  const gramsPerUnit = { grams: 1, kilograms: 1000, ounces: 28.349523125, pounds: 453.59237 };
  if (!value || typeof value !== 'object' || !Object.hasOwn(gramsPerUnit, value.unit)) return 'The weight unit must be spelled out.';
  if (typeof value.value !== 'number' || !Number.isFinite(value.value)) return 'The weight amount must be a finite number.';
  const grams = value.value * gramsPerUnit[value.unit];
  if (grams < 1 || grams > 25000) return 'The weight is outside the planned 1 g to 25 kg range.';
  return null;
}

function collectMissingWeights(manifestPath) {
  const filename = path.resolve(manifestPath);
  const manifest = readJson(filename);
  requireValue(Array.isArray(manifest.pages) && manifest.pages.length > 0, 'The manifest needs at least one page.');
  const directory = path.dirname(filename);
  const productIds = new Set();
  const cursors = new Set();
  const missingWeights = [];
  const invalidWeights = [];
  const pages = [];
  let expectedAfter = null;
  let expectedCount;

  for (const [index, page] of manifest.pages.entries()) {
    const label = 'Page ' + (index + 1);
    requireValue(page && typeof page.variables === 'string' && typeof page.response === 'string', label + ': variables and response filenames are required.');
    const variables = readJson(path.resolve(directory, page.variables));
    const response = readJson(path.resolve(directory, page.response));
    requireValue(variables.first === 20, label + ': request exactly 20 products.');
    requireValue((variables.after ?? null) === expectedAfter, label + ': after does not match the preceding endCursor.');
    requireValue(variables.countLimit == null, label + ': keep the catalogue count uncapped.');
    requireValue(response && (!Object.hasOwn(response, 'errors') || (Array.isArray(response.errors) && response.errors.length === 0)), label + ': the response contains GraphQL errors.');
    const count = response.data?.productsCount;
    const products = response.data?.products;
    requireValue(count?.precision === 'EXACT' && Number.isInteger(count.count) && count.count >= 0, label + ': an exact catalogue count is required.');
    if (index === 0) expectedCount = count.count;
    requireValue(count.count === expectedCount, label + ': the catalogue count changed; capture the pages again.');
    requireValue(Array.isArray(products?.nodes) && products.nodes.length <= 20, label + ': the products connection is missing or oversized.');
    const pageInfo = products.pageInfo;
    requireValue(typeof pageInfo?.hasNextPage === 'boolean', label + ': pageInfo.hasNextPage is missing.');
    requireValue(pageInfo.endCursor === null || typeof pageInfo.endCursor === 'string', label + ': pageInfo.endCursor is missing.');
    if (products.nodes.length > 0) {
      requireValue(typeof pageInfo.endCursor === 'string' && pageInfo.endCursor.length > 0 && !cursors.has(pageInfo.endCursor), label + ': the end cursor is blank or repeated.');
      cursors.add(pageInfo.endCursor);
    }
    for (const product of products.nodes) {
      requireValue(product && typeof product.id === 'string' && product.id.startsWith('gid://shopify/Product/') && typeof product.title === 'string' && typeof product.handle === 'string', label + ': a product identity is missing.');
      requireValue(!productIds.has(product.id), label + ': a product was returned twice.');
      requireValue(Object.hasOwn(product, 'weight'), label + ': the weight selection is missing.');
      productIds.add(product.id);
      const item = { id: product.id, title: product.title, handle: product.handle };
      if (product.weight === null) missingWeights.push(item);
      else {
        const reason = invalidWeight(product.weight);
        if (reason) invalidWeights.push({ ...item, reason });
      }
    }
    const last = index === manifest.pages.length - 1;
    if (pageInfo.hasNextPage) {
      requireValue(!last, label + ': another page is required; do not report an empty missing-weight list yet.');
      requireValue(products.nodes.length === 20 && productIds.size < expectedCount, label + ': an incomplete or inconsistent intermediate page was returned.');
    } else requireValue(last, label + ': extra pages follow the final response.');
    pages.push({ page: index + 1, products: products.nodes.length, hasNextPage: pageInfo.hasNextPage });
    expectedAfter = pageInfo.endCursor;
  }
  requireValue(productIds.size === expectedCount, 'The collected products do not match the exact catalogue count.');
  return { complete: true, catalogueProducts: expectedCount, checkedProducts: productIds.size, pages, missingWeightCount: missingWeights.length, missingWeights, invalidWeightCount: invalidWeights.length, invalidWeights, allWeightsValid: missingWeights.length === 0 && invalidWeights.length === 0 };
}

if (require.main === module) {
  try {
    requireValue(process.argv.length === 3, 'Usage: node scripts/collect-missing-weights.cjs graphql/local/catalogue-pages.json');
    console.log(JSON.stringify(collectMissingWeights(process.argv[2]), null, 2));
  } catch (error) {
    console.error('Cannot collect weights: ' + error.message);
    process.exitCode = 1;
  }
}

module.exports = { collectMissingWeights };

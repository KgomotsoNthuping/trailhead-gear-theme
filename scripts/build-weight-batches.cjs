const fs = require('node:fs');
const path = require('node:path');
const { collectMissingWeights } = require('./collect-missing-weights.cjs');

const root = path.resolve(__dirname, '..');
const readJson = filename => JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''));

function buildWeightBatches(manifestPath) {
  const filename = path.resolve(manifestPath);
  const coverage = collectMissingWeights(filename);
  const manifest = readJson(filename);
  const products = new Map();
  for (const page of manifest.pages) {
    const response = readJson(path.resolve(path.dirname(filename), page.response));
    for (const product of response.data.products.nodes) {
      if (products.has(product.handle)) throw new Error('Repeated product handle: ' + product.handle);
      products.set(product.handle, product);
    }
  }
  const warehouse = readJson(path.join(root, 'graphql/warehouse-weights.json'));
  if (!Array.isArray(warehouse) || warehouse.length !== 30) throw new Error('The warehouse list must contain 30 products.');
  const handles = new Set();
  const fields = warehouse.map(item => {
    if (!item || typeof item.handle !== 'string' || handles.has(item.handle)) throw new Error('The warehouse handles must be unique.');
    handles.add(item.handle);
    const product = products.get(item.handle);
    if (!product) throw new Error('Missing catalogue product: ' + item.handle);
    if (!/^gid:\/\/shopify\/Product\/\d+$/.test(product.id)) throw new Error('Replace placeholder IDs with actual product IDs before building batches.');
    const factor = { grams: 1, kilograms: 1000 }[item.unit];
    if (typeof item.value !== 'number' || !Number.isFinite(item.value) || typeof factor !== 'number' || item.value * factor < 1 || item.value * factor > 25000) throw new Error('Invalid warehouse weight: ' + item.handle);
    return { ownerId: product.id, namespace: 'custom', key: 'weight', type: 'weight', value: JSON.stringify({ value: item.value, unit: item.unit }) };
  });
  const first = fields.slice(0, 25);
  const second = fields.slice(25);
  const invalid = structuredClone(second);
  invalid[4].value = JSON.stringify({ value: -60, unit: 'grams' });
  return {
    catalogueProducts: coverage.checkedProducts,
    warehouseProducts: fields.length,
    files: {
      'weights-batch-01.json': { metafields: first },
      'weights-batch-02-invalid.json': { metafields: invalid },
      'weights-batch-02.json': { metafields: second },
      'read-batch-02-weights.json': { ids: second.map(field => field.ownerId) }
    }
  };
}

function writeWeightBatches(result, outputDirectory) {
  const privateRoot = path.join(root, 'graphql/local');
  const destination = path.resolve(outputDirectory || path.join(privateRoot, 'warehouse'));
  const relative = path.relative(privateRoot, destination);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('Output must be inside graphql/local.');
  for (let current = destination; current !== root; current = path.dirname(current)) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error('The output directory must not use symbolic links.');
  }
  const outputs = Object.entries(result.files).map(([name, data]) => ({ filename: path.join(destination, name), contents: JSON.stringify(data, null, 2) + '\n' }));
  for (const output of outputs) if (fs.existsSync(output.filename)) throw new Error('Output already exists; choose a new directory under graphql/local.');
  fs.mkdirSync(destination, { recursive: true });
  for (const output of outputs) fs.writeFileSync(output.filename, output.contents, { flag: 'wx' });
  return outputs.map(output => path.relative(root, output.filename).split(path.sep).join('/'));
}

if (require.main === module) {
  try {
    if (process.argv.length < 3 || process.argv.length > 4) throw new Error('Usage: node scripts/build-weight-batches.cjs graphql/local/catalogue-pages.json [graphql/local/warehouse]');
    const result = buildWeightBatches(process.argv[2]);
    const files = writeWeightBatches(result, process.argv[3]);
    console.log(JSON.stringify({ generated: true, catalogueProducts: result.catalogueProducts, warehouseProducts: result.warehouseProducts, batchSizes: [25, 5], files, storeWrites: 0 }, null, 2));
  } catch (error) {
    console.error('Cannot build batches: ' + error.message);
    process.exitCode = 1;
  }
}

module.exports = { buildWeightBatches, writeWeightBatches };

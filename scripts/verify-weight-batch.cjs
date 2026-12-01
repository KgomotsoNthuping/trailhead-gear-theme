const fs = require('node:fs');
const { isDeepStrictEqual } = require('node:util');

const readJson = filename => JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''));
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };

function inputs(variables) {
  const fields = variables?.metafields;
  requireValue(Array.isArray(fields) && fields.length > 0 && fields.length <= 25, 'Provide between 1 and 25 weight inputs.');
  const owners = new Set();
  for (const field of fields) {
    requireValue(/^gid:\/\/shopify\/Product\/\d+$/.test(field?.ownerId) && !owners.has(field.ownerId), 'Inputs need unique actual product IDs.');
    owners.add(field.ownerId);
    requireValue(field.namespace === 'custom' && field.key === 'weight' && field.type === 'weight', 'Inputs must target custom.weight with type weight.');
    requireValue(typeof field.value === 'string', 'Weight values must be JSON strings.');
    const value = JSON.parse(field.value);
    const factor = { grams: 1, kilograms: 1000, ounces: 28.349523125, pounds: 453.59237 };
    requireValue(value && typeof value.value === 'number' && Number.isFinite(value.value) && Object.hasOwn(factor, value.unit), 'Invalid weight amount or unit.');
  }
  return fields;
}

function mutation(response) {
  requireValue(response && (!Object.hasOwn(response, 'errors') || (Array.isArray(response.errors) && response.errors.length === 0)), 'The mutation response contains top-level errors.');
  const result = response.data?.metafieldsSet;
  requireValue(result && Array.isArray(result.userErrors), 'The metafieldsSet payload and userErrors are required.');
  return result;
}

function verifySuccessfulBatch(variables, response) {
  const fields = inputs(variables);
  for (const field of fields) {
    const value = JSON.parse(field.value);
    const grams = value.value * { grams: 1, kilograms: 1000, ounces: 28.349523125, pounds: 453.59237 }[value.unit];
    requireValue(grams >= 1 && grams <= 25000, 'A successful batch must contain only weights from 1 g to 25 kg.');
  }
  const result = mutation(response);
  requireValue(result.userErrors.length === 0, 'The write returned userErrors.');
  requireValue(Array.isArray(result.metafields) && result.metafields.length === fields.length, 'The returned metafield count does not match the batch.');
  const expected = new Map(fields.map(field => [field.ownerId, field]));
  const seen = new Set();
  for (const field of result.metafields) {
    const owner = field?.owner?.id;
    requireValue(expected.has(owner) && !seen.has(owner), 'A returned owner is missing, unexpected or duplicated.');
    seen.add(owner);
    const input = expected.get(owner);
    requireValue(field.namespace === input.namespace && field.key === input.key && field.type === input.type && typeof field.value === 'string', 'A returned metafield has the wrong namespace, key or type.');
    requireValue(isDeepStrictEqual(JSON.parse(field.value), JSON.parse(input.value)), 'A returned weight does not match the requested value.');
  }
  return { verified: true, outcome: 'success', matchedProducts: seen.size, userErrors: [] };
}

function snapshot(response, fields) {
  requireValue(response && (!Object.hasOwn(response, 'errors') || (Array.isArray(response.errors) && response.errors.length === 0)), 'A snapshot contains top-level errors.');
  const nodes = response.data?.nodes;
  requireValue(Array.isArray(nodes) && nodes.length === fields.length, 'A snapshot must contain every requested product.');
  const owners = new Set(fields.map(field => field.ownerId));
  const values = new Map();
  for (const node of nodes) {
    requireValue(node?.__typename === 'Product' && owners.has(node.id) && !values.has(node.id), 'A snapshot product is missing, unexpected or duplicated.');
    requireValue(typeof node.handle === 'string' && Object.hasOwn(node, 'weight'), 'A snapshot needs each product handle and selected weight.');
    let value = null;
    if (node.weight !== null) {
      const field = node.weight;
      requireValue(field?.namespace === 'custom' && field.key === 'weight' && field.type === 'weight' && typeof field.value === 'string', 'A snapshot has an invalid weight field.');
      requireValue(typeof field.id === 'string' && typeof field.compareDigest === 'string', 'A populated snapshot weight needs its ID and compareDigest.');
      value = { id: field.id, namespace: field.namespace, key: field.key, type: field.type, value: JSON.parse(field.value), compareDigest: field.compareDigest };
    }
    values.set(node.id, { handle: node.handle, weight: value });
  }
  return values;
}

function verifyRejectedBatch(variables, beforeResponse, response, afterResponse) {
  const fields = inputs(variables);
  const negativeIndexes = fields.flatMap((field, index) => JSON.parse(field.value).value < 0 ? [index] : []);
  requireValue(negativeIndexes.length === 1, 'The rejected example must contain exactly one negative weight.');
  const result = mutation(response);
  requireValue(result.userErrors.length > 0, 'The expected rejected write has no userErrors.');
  requireValue(result.metafields === null || (Array.isArray(result.metafields) && result.metafields.length === 0), 'A refused batch must not report saved metafields.');
  const index = negativeIndexes[0];
  requireValue(result.userErrors.some(error => Array.isArray(error.field) && error.field[0] === 'metafields' && String(error.field[1]) === String(index)), 'No user error points to the negative input.');
  const before = snapshot(beforeResponse, fields);
  const after = snapshot(afterResponse, fields);
  for (const [id, value] of before) requireValue(isDeepStrictEqual(value, after.get(id)), 'A product changed after the refused batch.');
  return { verified: true, outcome: 'rejected', checkedProducts: fields.length, unchangedProducts: fields.length, rejectedInputIndex: index, rejectedProductHandle: before.get(fields[index].ownerId).handle, userErrors: result.userErrors };
}

if (require.main === module) {
  try {
    const [mode, ...filenames] = process.argv.slice(2);
    let result;
    if (mode === 'success' && filenames.length === 2) result = verifySuccessfulBatch(...filenames.map(readJson));
    else if (mode === 'rejection' && filenames.length === 4) result = verifyRejectedBatch(...filenames.map(readJson));
    else throw new Error('Usage: node scripts/verify-weight-batch.cjs success <variables> <response>, or rejection <variables> <before> <response> <after>');
    console.log(JSON.stringify({ ...result, verification: 'Saved response bodies only; record HTTP status and API costs separately.' }, null, 2));
  } catch (error) {
    console.error('Cannot verify batch: ' + error.message);
    process.exitCode = 1;
  }
}

module.exports = { verifySuccessfulBatch, verifyRejectedBatch };

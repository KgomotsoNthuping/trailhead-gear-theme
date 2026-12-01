# Operation notes

Normal operations belong in `graphql/queries.graphql`; the mock query belongs in `graphql/storefront-mock-shop.graphql`. Each operation is named, uses variables and requests mutation user errors. Purposes, costs and observed errors are recorded here.

Committed variable templates contain placeholders. Put actual store IDs, populated variables and raw responses in ignored `graphql/local/`, and redact any evidence before committing it. No access token belongs in the theme or repository.

For every write, record the variables-case name, HTTP status, top-level errors, user errors, requested/actual cost and read-back result. Record the refused second weight batch separately from its corrected retry. Never fill Pending cells with estimated values and call them observations.

## Operation review

Admin API version: `2026-10`. Store-specific results remain Pending until executed on the store. Read requested and actual cost from each response's `extensions.cost`; record missing metadata as absent. Requested cost follows the requested shape and connection sizes, while actual cost can be lower when fewer objects are returned. Keep separate entries for distinct variables cases and pages.

| Operation | Purpose | Requested cost | Actual cost | Observed store error |
| --- | --- | --- | --- | --- |
| `ReadProductDataDefinitions` | Inspect all four product definitions and Size chart configuration | Pending | Pending | Pending |
| `ListProductSpecs` | Read 20 products per page, follow cursors and collect every missing weight | Pending per page | Pending per page | Pending |
| `ReadProductSpecs` | Read each updated product, including its linked chart | Pending per product | Pending per product | Pending |
| `ReadProductWeights` | Compare all five products around the refused batch | Pending per snapshot | Pending per snapshot | Pending |
| `SetProductMetafields` | Three ratings, chart links, warehouse batches and Trek's weight change | Pending per case | Pending per case | Pending |
| `CreateSizeChart` | Create the Active Packs entry for the existing definition | Pending | Pending | Pending |
| `ListProductMetafields` | Locate the experimental app namespace, following cursors | Pending per page | Pending per page | Pending |
| `DeleteProductMetafields` | Remove the exact misplaced experimental field | Pending | Pending | Pending |
| `MockStorefrontProducts` | Read public mock catalogue data | Separate Storefront metadata | Separate Storefront metadata | Not a store operation |

`ReadProductDataDefinitions` uses `variables/read-product-data-definitions.json`, which needs no resource IDs. Grant the GraphiQL app `read_metaobject_definitions` in addition to product and metaobject access. Save the raw result in `graphql/local/definitions-response.json` and run `node scripts/validate-product-data.cjs graphql/local/definitions-response.json`. This reads a file; it does not perform another API request.

## Diagnostic files

The misspelt-field query is kept separately in `graphql/experiments/misspelt-product-field.graphql` so it cannot invalidate the normal operation document. Its `id` variable can use the local copy of `variables/read-product-specs.json`. Record the real validation message and suggestion, then return to the valid query.

`graphql/experiments/specs-without-guards.liquid.txt` is an intentionally incomplete display for the preview-only empty-state check. Follow the backup and restoration commands in `docs/SHOPIFY_SETUP.md`. Keep the production snippet restored and finish with clean checks.

The invalid-rating and omitted-namespace variables remain under `variables/experiments/`. Record each actual response separately and undo each experiment before the next. Do the empty-state check before the map receives its warehouse weight.

## Warehouse weights

Admin API version: `2026-10`. Use the existing `SetProductMetafields` mutation for all three attempts. The normal batches explicitly target `custom.weight` with type `weight`. Values contain JSON strings with spelled-out units.

| Template | Inputs | Purpose |
| --- | --- | --- |
| `variables/weights-batch-01.json` | 25 | First 25 products in warehouse order |
| `variables/experiments/weights-batch-02-invalid.json` | 5 | Negative map value at input index 4; expect the entire call to be refused |
| `variables/weights-batch-02.json` | 5 | Retry the same five products with only the map corrected to 60 g |

Templates retain placeholder IDs. `scripts/build-weight-batches.cjs` maps handles from a complete saved catalogue scan and writes actual-ID files only under ignored `graphql/local/`. It does not contact Shopify or execute a mutation.

Use `ReadProductWeights` for the five-product before/after snapshots, and `ListProductSpecs` across all catalogue pages for the final missing-weight scan. The [batch guide](../docs/WEIGHT_BATCHES.md) includes the commands and required response checks.

| Store execution | HTTP | Requested cost | Actual cost | userErrors | Read-back result |
| --- | --- | --- | --- | --- | --- |
| Batch 1: 25 weights | Pending | Pending | Pending | Pending | Pending |
| Batch 2: rejected negative map | Pending | Pending | Pending | Pending | All five must remain unchanged |
| Batch 2: corrected five weights | Pending | Pending | Pending | Pending | Pending |
| Final catalogue page 1 | Pending | Pending | Pending | N/A | Pending |
| Final catalogue page 2 | Pending | Pending | Pending | N/A | Pending |

Record each page separately and add rows if the catalogue needs more pages. Read costs from `extensions.cost`, including throttle status. An absent cost field is recorded as absent. HTTP 200 alone does not establish success: inspect top-level errors, `userErrors`, returned owners and values, then read the products again.

Local fixture reports live under `docs/checks/`. They check the tooling with synthetic data and do not replace the store's actual responses or prove its definition rejected a value.

# operation notes


Normal operations belong in `graphql/queries.graphql`; the mock query belongs in `graphql/storefront-mock-shop.graphql`. Each operation is named, uses variables and requests mutation user errors. Purpose, cost and actual-error notes live here to keep code comment-free; this differs from the brief's inline-comment requirement.

Committed variable templates contain placeholders. Put actual store IDs, populated variables and raw responses in ignored `graphql/local/`, and redact any evidence before committing it. No access token belongs in the theme or repository.

For every write, record the variables-case name, HTTP status, top-level errors, user errors, requested/actual cost and read-back result. Record the refused second weight batch separately from its corrected retry. Never fill Pending cells with estimated values and call them observations.
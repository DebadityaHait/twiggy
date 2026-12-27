# Architecture

~~~mermaid
flowchart LR
  Web[React chat] -->|streaming| Genie[Genie]
  Genie -->|MCP SDK| Tools[Typed tools]
  Client[External assistant] -->|Bearer /mcp| Tools
  Tools --> Commerce[Commerce services]
  Web -->|account and cart API| Commerce
  Commerce --> DB[(Postgres or local PGlite)]
  Clock[Order simulator] --> DB
  Commerce -->|events| Web
~~~

## Request boundaries

The browser signs up, logs in or opens a guest session. Passwords are derived with salted scrypt. Token lookups use SHA-256 digests. MCP accepts bearer credentials independently of browser cookies. The authenticated user determines ownership. A group link permits participation in one shared cart, with placement reserved for its host.

Genie uses the SDK client in src/agent/toolbox.ts with an in-process transport to the same MCP route. This avoids a network round trip inside the application. External clients use Streamable HTTP. Input and output schemas live in src/mcp. The service layer enforces policy even if a client skips search and submits a dish ID directly.

## Data and ordering

- Users own profiles, credentials, carts, orders and conversations. A cart contains restaurant-scoped lines and a revision. Guest portions retain their attribution.
- Restaurants and dishes retain the supplied IDs. Travel minutes are the ceiling of straight-line kilometres times 1.3 times 60 divided by 25. The location comes from a selected area or city fallback. This is an estimate without traffic or routing data.
- A confirmation binds an expiring secret to the owner, cart revision, bill and profile snapshot. The hash includes prices, portions, address, diet and allergen restrictions. The revision detects edits even when the final content matches again.
- Placement locks the cart and confirmation in a transaction, verifies validity and checks current policy. It records the order, line snapshots and initial event, consumes the confirmation and clears the cart together. A client checking a completed in-app approval can receive the existing order. It cannot create another one with that ID.
- Orders advance through PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED. Cancellation is allowed through PREPARING. The local server runs the simulator. Browser clients receive progress updates.

## Ask, act and stop

Genie interprets constraints before choosing the rules or model path. An ambiguous request gets a question. A concrete edit changes the cart and requires a fresh preview. A plain yes is interpreted against a pending bill. A model cannot grant its own approval in chat. External bearer-only clients have to obtain the human response themselves. The server can verify the ID and additional challenge, but a bearer token alone cannot prove who typed yes.

A per-request price ceiling is a hard constraint. A saved usual budget can be exceeded with acknowledgment. Above ₹2,000 the MCP path requires a second confirmation ID. The chat displays the bill deadline and hides stale actions. Server checks remain authoritative regardless of browser clock or network delays.

## Trade-offs and evidence

Local PGlite is convenient for evaluation but serializes database access. Run the same races on managed PostgreSQL before relying on multi-instance behavior. Verify the live URL with npm run verify. The local test suite checks expiry, isolation, replay, edit reversal and parallel attempts. The separate evaluator reads raw catalogue facts to check outcomes. Its known sample cases cannot establish performance on new language.

## What failed and why the checks live here

A live sesame-allergy conversation passed the original cart checks, yet the assistant suggested another cuisine in prose. No dish in the dataset has a sesame label. The chat now checks unverified restrictions before asking a model to recommend food. The conversation test requires an explanation that names the missing label. Search removes alternatives and the group planner checks every seat. The commerce layer still refuses an unsafe write independently.

Food parsing also used to discard the thumbs-down in “yes 👎”. Approval now inspects the original characters before interpreting the words. Tests cover contradictory replies on both the initial bill and the second high-value question. The policy mutation script checks that removing this protection causes an assertion failure in a disposable copy.

In the imported version, changing a portion from one to two and back restored the original bill hash. That revived an old approval. A prompt cannot coordinate two callers or revoke a credential. The cart revision now participates in preview reuse, pending approval lookup and placement. The checkout tests also race two different valid IDs for one revision and invalidate the second high-value challenge after an edit.

The agent in src/agent/edits.ts requests a replacement in a single add_to_cart call. In src/services/cart.ts the expected old quantity must still match. The service removes the line and validates its replacement in one transaction. A blocked replacement rolls back, leaving the earlier bill usable. The profile, clear and checkout paths take the cart lock before modifying dependent state. Unknown allergen labels stop an add or preview because the catalogue cannot establish safety.

In a live hybrid evaluation, a dessert request with a clear ceiling ended in a list of choices. Genie now uses catalogue search directly for parsed cuisine and budget requests. In another run the model asked a question followed by an invitation. The final punctuation hid the question from the evaluator. The agent now reports questions before trailing sentences, while placement still requires separate explicit consent. A failed assertion and a later connection loss can both count on one task.

OzeeP-Git supplied the MIT-licensed base. Codex helped adapt checkout, guardrails, agent routing, tests and deployment. Checks included reproducing the undo issue, comparing catalogue records and travel estimates independently in evals/catalogue.ts, testing a scripted model in tests/genie.test.ts and exercising the public service through Playwright and the MCP SDK. See the README for measured coverage and limitations.

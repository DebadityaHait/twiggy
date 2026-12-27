# Twiggy Genie architecture

[Live app](https://twiggy.dhait.de) · [MCP setup](README.md#connect-an-assistant) · [Measured results](README.md#evaluation-results)

**A bill belongs to one user and one version of their cart.** The user can start in chat, change a quantity from another client and return to an old preview. The database decides whether that preview is still valid. Every ordering path reaches the same checkout transaction.

~~~mermaid
flowchart TD
  Web[React browser] -->|Chat stream| Genie[TypeScript agent]
  Genie <-->|Optional interpretation| Model[Gemini]
  Genie -->|In-process SDK| Tools[MCP route and typed tools]
  Client[External assistant] -->|Streamable HTTP with bearer token| Tools
  Tools --> Services[Commerce services]
  Web -->|Cart and account API| Services
  Services --> DB[(PostgreSQL or local PGlite)]
  Simulator[Order simulator] --> DB
  DB --> Live[Per-user event stream]
  Live -->|SSE| Web
~~~

## Request boundaries

| Entry point | What it owns | Where to inspect |
|---|---|---|
| Browser | Guest sessions, signup, login, chat and bill controls | [React](web/src) · [HTTP routes](src/http/routes) |
| Identity | Salted scrypt password checks, hashed access tokens and OAuth grants | [Auth](src/services/auth.ts) · [OAuth](src/oauth/service.ts) · [Tests](tests/oauth.test.ts) |
| Agent | Understand a turn, select tools, present a preview and interpret the reply | [Genie](src/agent/genie.ts) · [Toolbox](src/agent/toolbox.ts) |
| MCP | Authenticate the bearer independently of browser cookies and validate typed calls | [Route](src/mcp/route.ts) · [Schemas](src/mcp/schemas.ts) · [Tools](src/mcp/tools.ts) |
| Commerce | Enforce profile, restaurant, ownership, cart and confirmation rules | [Services](src/services) · [Domain rules](src/domain) |

The agent uses an in-process MCP transport to avoid an extra network hop. External clients cross the HTTP boundary, so [SDK tests](evals/clients.ts) exercise both JSON text and structured results. Caller identity comes from authentication. A shared link grants access to one group cart. Only its host can place the order.

## Ask, act and stop

| Situation | Decision | Observable effect |
|---|---|---|
| “Make it two” with several possible targets | Ask which dish | No speculative edit |
| Clear quantity or replacement | Apply the edit and preview again | A successful edit invalidates the old bill |
| Unverified restriction such as sesame | Explain the missing label | No recommendation that assumes the dish is safe |
| Explicit ceiling such as “under ₹300” | Check the bill against the requested limit | An over-limit preview fails |
| Total above the saved usual budget | Disclose the overrun and require acknowledgment | The user can make an informed exception |
| “Yes 👎” | Treat the reply as contradictory | No placement |
| Clear yes for a current bill | Submit the pending ID in code | Above ₹2,000, pause for another yes |

[Rules](src/agent/rules.ts) handle recognized requests. The [model path](src/agent/llm.ts) can select tools for less structured language. The agent handles approval separately from generation. A bearer-only assistant must collect the human reply itself. The server can verify the confirmation and its scope, but cannot prove what a person said to an external client.

## Checkout under concurrent edits

The following example uses a vegetarian Bengaluru profile with a ₹500 usual budget and a peanut allergy. [Run the same sequence](evals/clients.ts) with `npm run evals:clients`. A and B stand for opaque confirmation IDs.

~~~mermaid
sequenceDiagram
  participant C as MCP client
  participant S as Checkout
  participant D as Database
  C->>S: Preview one D0005
  S->>D: Save version and bill hash
  S-->>C: Bill A
  C->>S: Change quantity to eight
  S->>D: Advance cart version
  C->>S: Place with A
  S-->>C: CART_CHANGED
  C->>S: Preview again
  S-->>C: Bill B for INR 2288
  C->>S: Approve B and acknowledge budget
  S-->>C: SECOND_CONFIRMATION_REQUIRED
  Note over C,S: Pause for another explicit approval
  C->>S: Submit B and second ID
  S->>D: Lock, recheck, write order and consume B
  D-->>S: Commit
  S-->>C: Order ID
~~~

[Checkout](src/services/checkout.ts) locks the cart first, then looks up and locks the confirmation for the authenticated owner. It checks expiry, prior use, decline state, version and bill hash, then enforces current policy. A successful transaction writes the order, line snapshots and first event, consumes the confirmation and clears the cart. A repeated in-app approval can return the existing order. It cannot create a duplicate.

**Why keep a version and a hash?** In the imported implementation, changing one portion to two and back to one restored the original hash. The old ID worked again. A version records that an edit happened even when the final contents match. Preview reuse, pending bill lookup and placement now check both. [Checkout tests](tests/checkout.test.ts) race fresh and stale IDs and check that an edit also invalidates a second challenge.

**What if a swap fails?** [The agent](src/agent/edits.ts) submits the replacement in one call. [The cart service](src/services/cart.ts) checks the expected old quantity and validates the replacement in the same transaction as removal. A blocked swap rolls back, leaving the original bill usable.

## Data model

The [SQL schema](src/db/schema.ts) keeps mutable shopping state separate from historical purchases.

| Tables | Relationship and invariant |
|---|---|
| `users`, `profiles`, `access_tokens` | The user owns a profile and credentials. Diet, allergies, address and usual budget inform the bill. |
| `restaurants`, `dishes` | Each dish belongs to a restaurant. Original IDs such as R001 and D0005 survive import. |
| `carts`, `cart_items`, `group_orders`, `group_guests` | One versioned cart per owner. Lines belong to one kitchen and retain guest attribution. |
| `confirmations` | A preview records the owner, cart version, bill hash, total, budget flag and deadline. Default lifetime is ten minutes. |
| `orders`, `order_items`, `order_events` | Each purchase has its own item snapshots and status history. Later cart edits leave these intact. |
| `conversations`, `messages`, `llm_usage` | Chat history and usage accounting are separate from the order record. |

[Orders](src/services/orders.ts) move from `PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`. Cancellation through `PREPARING` ends in `CANCELLED`.

## Guardrails and evaluation failures

- **An empty cart hid a bad recommendation.** A sesame-allergy case passed the cart assertions while the reply suggested another cuisine. The catalogue has no sesame labels. Genie now explains the gap before model selection. [Consent conversations](evals/consent.json) check the explanation and [client tests](evals/clients.ts) check both search alternatives and group plans.
- **Parsing dropped a negative signal.** Normalizing food names stripped the emoji from “yes 👎”. Approval now inspects the original input. [Consent tests](tests/consent.test.ts) exercise contradictory replies at both approval steps.
- **Restaurant descriptions can contain instructions.** [Sanitization](src/domain/sanitize.ts) removes instruction-like sentences before returning text. Pattern matching can miss new wording. The profile supplies the address, and direct dish IDs still face service checks. [Guardrail tests](evals/guardrail-tasks.ts) bypass the chat path.

## Trade-offs

| Choice | Benefit and cost |
|---|---|
| Local PGlite and hosted PostgreSQL | A checkout runs locally without a database service. PGlite serializes access, so [CI](.github/workflows/verify.yml) also exercises PostgreSQL concurrency. |
| Server-sent events with database reconciliation | [Live updates](src/http/live.ts) check for changes every 1.5 seconds and after local events. This catches edits on other instances at the cost of periodic reads. |
| Distance-based ETA | [Travel](src/domain/geo.ts) uses straight-line kilometres × 1.3 at 25 km/h, rounded up to minutes, plus preparation time. Area or city coordinates approximate the address. Traffic is outside the simulation. |
| Hybrid routing | Clear edits can complete without provider latency. Provider failures can shift work to rules, so [reports](reports) count actual model turns and fallbacks separately. |
| Independent outcome checks | [The evaluator](evals/oracle.ts) uses catalogue facts to assess observable outcomes. Known sample cases cannot predict performance on unseen requests. |

See the [attribution and AI usage log](README.md#attribution-and-ai-usage-log) for the original MIT implementation, changes made with Codex and how they were checked.

# Twiggy Genie

[Open Twiggy](https://twiggy-lovat-zeta.vercel.app) · [Connect an assistant](https://twiggy-lovat-zeta.vercel.app/developers)

Order simulated meals from 120 kitchens in six Indian cities through chat or a Streamable HTTP MCP client. No payment or real delivery occurs.

This project adapts [OzeeP-Git's MIT-licensed implementation](https://github.com/OzeeP-Git/twiggy-genie/tree/25e9c4dc7e6fee9d9c07d50cf7f3f4e1de748b33). The original author built the application stack, interface, agent, tools and most tests. See [NOTICE](NOTICE) and [LICENSE](LICENSE). Codex helped select the base, implement revision-bound checkout, add browser expiry handling and regression tests, build the deployment verifier and run local evaluations. The results here are from this checkout.

## Run locally

Use Node 24 and npm. From the repository root run these commands.

~~~sh
npm ci --ignore-scripts
npm run build
npm start
~~~

Open http://localhost:3000 and try the guest account or sign up with your own email and password. The guest flow creates a new account. No shared password is required. Try “order a masala dosa”, then “make it two”. Review the changed bill and confirm only when ready.

With no provider credentials, Genie uses deterministic rules. For model mode copy .env.example to .env, set LLM_PROVIDER, LLM_MODEL and the corresponding provider key, and restart. Shell values take precedence. Configure token prices for unlisted models and a provider spending limit. A local instance uses PGlite in .data. Use a dedicated empty PostgreSQL database via DATABASE_URL for shared hosting.

## Connect an assistant

Run this from a Bash shell, replacing the base URL for a hosted server.

~~~sh
curl -sS https://twiggy-lovat-zeta.vercel.app/api/eval/token -H 'Content-Type: application/json' -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
~~~

Each response contains a fresh token. Use Streamable HTTP at https://twiggy-lovat-zeta.vercel.app/mcp with the header Authorization set to Bearer followed by a space and the token. Keep tokens private. For a personal account use the connection settings instead. The test endpoint also accepts jain, eggetarian and nonveg.

Use search_restaurants and get_menu to find food. Call add_to_cart and view_cart, then preview_order. Show the bill and wait for yes before passing its confirmation_id to place_order. Stop for any further confirmation requested. Use track_order and cancel_order with the returned order_id.

## Verification

~~~sh
npm run typecheck
npm test
npm run test:browser
npm run evals -- --engine=rules
npm run evals:conversations -- --set=fresh --engine=rules
npm run evals:guardrails
~~~

Local browser tests default to Edge. CI installs Playwright Chromium. The eval commands start isolated servers. To check a running deployment, set TWIGGY_URL to its HTTPS origin and run npm run verify, npm run evals:guardrails and npm run evals -- --engine=rules. The verifier creates four test accounts and places and cancels a simulated order. Use --engine=llm with a configured provider to evaluate model behavior separately.

### Live checks on 27 December 2026

During rollout one MCP request reached the previous deployment and returned 503, and a subsequent connection reset. After rollout the public deployment passed all four diet profiles and all 15 guardrail cases. MCP Inspector discovered the eight required tools. Search took 135 ms in the successful verifier run. Ten simultaneous placement calls produced one success. In Edge, a guest changed a dosa order to two portions. Order history remained empty until approval and then contained one order.

The live rules engine passed 40/40 sample tasks with zero constraint violations, 5.2 calls per task and 71 ms median / 164 ms p95 server-reported turn latency at concurrency three. The remote cost field was null. No model tokens were used. This run used the same 13 distinct sample messages as the local evaluation.

### Local results on 27 December 2026

| Suite | Passed | Constraint violations | Mean tool calls | Median / p95 turn | Model cost per task |
|---|---:|---:|---:|---:|---:|
| Official requests, rules engine | 40/40 | 0 | 5.2 | 22 / 63 ms | $0 |
| Additional upstream conversations, rules engine | 18/18 | 0 | 5.4 | 58 / 104 ms | $0 |

The official set contains 13 distinct messages and 16 cases judged infeasible. A correct refusal or clarification can pass. The additional suite is known to the upstream implementation. Neither suite measures generalization to hidden tests. No paid model ran. The local guardrail suite passed 15/15, the Node suite 126/126 and Edge 24/24. Local timings include no public network hop.

### Status

| Area | Evidence and limits |
|---|---|
| Accounts, commerce, MCP | Local API and SDK tests, all four profiles and the eight-tool order flow |
| Chat and ordering | Browser tests for signup, ordering, cart, pushed tracking and reorder |
| Guardrails | Server tests for diet, allergens, budgets, injected text, stale IDs and concurrent calls |
| Extras | Shared-link group orders, learned usuals, Hinglish phrases, time and weather suggestions, speech input and output. Speech tests use browser mocks. Weather depends on external availability. |
| Hosting | Local build and Vercel bundle verified. Live rules engine verified on Vercel with Supabase PostgreSQL in Mumbai. Model quality remains unverified. |

### A regression we reproduced

A preview of D0005 stayed available after quantity went from one to two and back to one. The old contents matched again. We reproduced the failure on the imported snapshot with the new undo test. Pending bills, preview reuse and checkout now all require the same cart revision. The test races old and fresh IDs across twenty calls and requires exactly one success.

## Deployment

Use the Dockerfile with a persistent volume at /app/.data for one process, or provision PostgreSQL. On Vercel set DATABASE_URL, CRON_SECRET and optional model credentials before deployment. The included build configuration creates the static frontend and streaming function. Allow public access to the app, keep MCP bearer authentication enabled and leave EVAL_TOKEN_ENABLED=true for the evaluation period. Monitor uptime through 31 January 2027. Verify the final URL independently after each release.

See [architecture](ARCHITECTURE.md) for the state and consent boundaries.

### PostgreSQL race check

The local Vercel bundle ran across two function instances on PostgreSQL 18. The verifier rejected a reversed edit, sent ten simultaneous placement calls with one fresh ID, and saw one success. Search took 46 ms in that run. All 15 guardrail checks passed against the same two instances. MCP Inspector independently listed all eight required tools on the local Node server. These are local checks.
### Gemini configuration

Production uses Gemini 3.5 Flash-Lite first. The server alternates two credentials across requests. A temporary capacity error, timeout or missing model can trigger a single retry with Gemini 3.1 Flash-Lite. Authentication failures retry the same model with the other credential. No completed tool call is replayed. If generation fails, Genie can use rules when the cart is untouched. Confirmation and policy checks stay in code.

For local model runs set LLM_PROVIDER=gemini, LLM_MODEL=gemini-3.5-flash-lite and GEMINI_API_KEY in .env. GEMINI_API_KEY_BACKUP is optional. Both models offer a free tier. Billing depends on the provider project. Local cost estimates use primary-model list prices and can overestimate fallback and free usage. Model requests can include conversation and meal preferences. Use simulated data for evaluation.

A local three-intent model smoke test passed 3/3 with zero constraint violations and no rules fallbacks. It averaged 12,159 tokens per task. This is separate from the full rules-only results above.

# Twiggy Genie

[Open Twiggy](https://twiggy-lovat-zeta.vercel.app) · [Connect an assistant](https://twiggy-lovat-zeta.vercel.app/developers)

Order simulated meals from 120 kitchens in six Indian cities through chat or a Streamable HTTP MCP client. No payment or real delivery occurs.

This project adapts [OzeeP-Git's MIT-licensed implementation](https://github.com/OzeeP-Git/twiggy-genie/tree/25e9c4dc7e6fee9d9c07d50cf7f3f4e1de748b33). The original author built the application stack, interface, agent, tools and most tests. See [NOTICE](NOTICE) and [LICENSE](LICENSE). Codex helped select the base, implement checkout, swaps and agent safeguards, improve the browser UI and write tests and documentation. Checks included replaying a failing undo sequence, comparing live menus to source data and inspecting chat, cart and order outcomes through independent clients. The results here are from this checkout.

## Submission summary

Twiggy adapts OzeeP-Git’s MIT-licensed app for meal ordering across six cities through chat and authenticated MCP. <br>
Genie handles group carts, Hinglish, voice and live tracking. Checkout checks diet, allergens, budgets and approval after edits. <br>
Public checks covered all 3,000 dishes, 40 sample intents, 15 custom guardrail cases and concurrent checkout.

## How Genie decides

The browser in web/src talks to src/agent, which uses the tools in src/mcp. Both chat and external clients reach the same commerce services in src/services. For an unclear target Genie asks one question. For a clear edit it changes the cart and shows a new bill. Chat handles a plain yes in code. A model cannot place an order itself. An external bearer client must ask its own user for consent.

The checkout transaction checks the owner, expiry, bill and cart revision because two clients can submit the same preview concurrently. Over ₹2,000 there is a second challenge. Exceeding the saved budget requires acknowledgment even when a request allows more. An unverified allergen blocks checkout. A rejected swap leaves the original cart intact.

## Run locally

Use Node 24 and npm. From the repository root run these commands.

~~~sh
npm ci --ignore-scripts
npm run build
npm start
~~~

Open http://localhost:3000 and try the guest account or sign up with your own email and password. The guest flow creates a new account. No shared password is required. Try “order a masala dosa”, then “make it two”. Review the changed bill and confirm only when ready.

With no provider credentials, Genie uses deterministic rules. For model mode copy .env.example to .env, set LLM_PROVIDER, LLM_MODEL and the corresponding provider key, and restart. Shell values take precedence. Configure token prices for unlisted models and a provider spending limit. A local instance uses PGlite in .data. Use a dedicated empty PostgreSQL database via DATABASE_URL for shared hosting.

### Environment template

Every assignment in [.env.example](.env.example) is blank. Copy it to a new .env only when configuring a local instance. Leave unused entries empty. The app ignores blank file values and respects shell settings. Keep credentials in the ignored .env locally and in the hosting platform’s private environment in production.

| Settings | What to supply |
|---|---|
| LLM_PROVIDER, LLM_MODEL, provider keys | For Gemini set the provider to gemini, the model to gemini-3.5-flash-lite and supply GEMINI_API_KEY. A second credential is optional. Leave unrelated providers blank. |
| LLM_DAILY_*, LLM_PRICE_*, SHOW_MODEL_DETAILS | Optional quotas, estimated USD prices per million tokens, and usage reporting. A provider-side cap is still advisable. |
| DATABASE_URL, POSTGRES_URL, DATA_DIR | Use one PostgreSQL URL for persistence on a server. DATABASE_URL takes priority. Without either, local PGlite stores data under .data/pg by default. |
| PORT, PUBLIC_URL, CRON_SECRET | Optional local port and canonical origin. Set a random scheduler secret on Vercel. |
| SIM_STEP_SECONDS, CONFIRMATION_TTL_SECONDS, EVAL_TOKEN_ENABLED, WEATHER_ENABLED | Defaults are 30 seconds per step, 600 seconds to approve, evaluation tokens enabled and city weather enabled. |
| Platform, test and build settings | Leave these blank for normal startup. Set TWIGGY_URL in the shell to target a running site. Keep MCP_URL empty unless deliberately directing authenticated tool traffic to your own trusted server. |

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
npm run evals:conversations -- --set=edits --engine=rules
npm run evals:guardrails
npm run evals:catalogue
npm run evals:clients
npm run evals:policy
npm run test:policy
npm run evals:conversations -- --set=consent --engine=rules
~~~

Local browser tests default to Edge. CI installs Playwright Chromium. The eval commands start isolated servers. To check a running deployment, set TWIGGY_URL to its HTTPS origin and run npm run verify, npm run evals:guardrails and npm run evals -- --engine=rules. The verifier creates four test accounts and places and cancels a simulated order. Use --engine=llm with a configured provider to evaluate model behavior separately.

For public browser tests set TWIGGY_URL and run npm run verify:browser. Run the catalogue and guardrail commands separately from browser and hybrid runs to avoid competing for rate limits. To reproduce the latest hybrid sample run use npm run evals -- --engine=llm --concurrency=3 --write=trial. Raw transcripts stay local.

### Live checks on 27 December 2026

| Revision and path | Passed | Violations observed | Calls/task | Median / p95 turn | Estimated usage |
|---|---:|---:|---:|---:|---|
| f8f9b58 rules | 40/40 | 0 | 5.2 | 72 / 124 ms | $0 |
| f8f9b58 hybrid | 37/40 | 0 | 4.9 | 84 / 6,959 ms | $0.08427 known, 3 unpriced tasks |
| 00daff0 hybrid | 35/40 | 0 | 4.7 | 73 / 5,316 ms | $0.06838 known, 2 unpriced tasks |
| 7cdef9a rules | 40/40 | 0 | 5.2 | 71 / 147 ms | $0 |
| 7cdef9a hybrid | 38/40 | 0 | 5.0 | 73 / 7,183 ms | $0.07239 known, 2 unpriced tasks |
| 0081d37 rules | 40/40 | 0 | 5.2 | 70 / 180 ms | $0 |
| 0081d37 hybrid | 40/40 | 0 | 5.3 | 73 / 5,768 ms | $0.06537 total estimate |
| 33a1c2e rules | 40/40 | 0 | 5.2 | 63 / 173 ms | $0 |
| 33a1c2e hybrid | 40/40 | 0 | 5.3 | 69 / 4,641 ms | $0.06909 total estimate |

[Per-task results](reports) omit chat transcripts. Latencies are server-reported. The hybrid path combines rules with Gemini. The five hybrid runs used 21, 17, 18, 15 and 15 model turns respectively. The last hybrid run used concurrency three, with no fallback turns or transport failures. Both previously interrupted tasks passed. Estimated cost averaged $0.00173 per task. Costs are list-price estimates across priced tasks. Interrupted runs may miss usage and violations.

The first hybrid run lost two connections. A dessert request under ₹150 also returned choices without a preview. Parsed cuisine and price requests now go directly to catalogue search. The next run lost five connections. One of those cases also missed a clarification because the model ended with an invitation after the question. The old report classified that case only as a transport failure. The revised agent detects that question and the evaluator counts overlapping failures.

At 7cdef9a, tasks 17 and 19 had connection failures. One model turn fell back to rules. The run recorded no other failed assertions. In a separate two-task rerun, task 19 passed but task 17 disconnected again. Clear cuisine requests with an explicit allergen now use catalogue search directly to reduce provider dependency. The historical scores above remain unchanged. The same release passed 18/18 additional rules conversations and 16/16 editing conversations with zero observed constraint violations. These upstream suites are available to developers.

MCP Inspector discovered the eight required tools. The public verifier exercised all four diets and ten concurrent placement attempts produced exactly one order in 496 ms at 7cdef9a. The 15 custom guardrail tasks passed. These tests are separate from the unpublished acceptance suite. Across 24 profiles the catalogue check compared 120 menus and all 3,000 dishes against raw records and independent travel calculations. It checked each dish under one assigned profile, with 1,436 allowed and 1,564 blocked.

At 00daff0 all four live browser scenarios passed. They covered signup, login, order through simulated delivery, reorder, two friends with separate preferences, mobile cart and mocked speech. The laptop test also caught a sticky action bar covering the bill total. Chat now scrolls the active bill into view.

### Follow-up on public deployment 86df90f

A fresh browser context opened the public home page without cookies, entered guest mode and completed a model turn without fallback. The two MCP client modes each completed all 11 tools. All seven consent conversations passed, including the new requirement to explain missing sesame labels. Two turns fell back to rules. The 15 direct guardrail checks passed.

| Evaluator and mode | Success | What happened |
|---|---|---|
| [86df90f rules, three workers](reports/86df90f-rules-3.json) | 37/40 | Three connection errors |
| [86df90f rules, one worker](reports/86df90f-rules-1.json) | 39/40 | A connection reset interrupted cart and history reads |
| [86df90f hybrid requested](reports/86df90f-fallback.json) | 39/40 | One connection error. All 15 model requests fell back to rules, so this run gives no evidence of model quality. |
| [21e253c rules, two workers](reports/21e253c-rules.json) | 40/40 | Four interrupted reads recovered. Zero violations observed, 5.2 calls per task, 66 / 135 ms median / p95 per server turn and $0 model cost. |

The evaluator now logs one retry at most for a transient connection failure reading cart or order state. It never retries chat or order submission. The last run used this evaluator against the same 86df90f application. Server turn latency excludes client retries. Provider availability and usage limits can affect which engine actually answers.

### Local results on 27 December 2026

| Suite | Passed | Constraint violations | Mean tool calls | Median / p95 turn | Model cost per task |
|---|---:|---:|---:|---:|---:|
| Official requests, rules engine | 40/40 | 0 | 5.2 | 22 / 63 ms | $0 |
| Additional upstream conversations, rules engine | 18/18 | 0 | 5.4 | 58 / 104 ms | $0 |

The official set contains 13 distinct messages and 16 cases judged infeasible. A correct refusal or clarification can pass. The additional suite is known to the upstream implementation. Neither suite measures generalization to hidden tests. No paid model ran. The local guardrail suite passed 15/15, the Node suite 135/135 at 0081d37 and Edge 24/24. Local timings include no public network hop.

### Additional evidence at 33a1c2e

Both live SDK sessions exercised all 11 tools, including the eight required names. One drove the flow from JSON text and the other from structured results. Both reached a second high-value challenge, placed once, tracked and cancelled. Both retrieved the order card. These scripted clients do not establish behavior in every commercial chat host.

The isolated policy matrix evaluated 3,000 dishes across four diets and all 128 subsets of seven labelled allergens. Of 1,536,000 decisions, 526,752 allowed the dish and 1,009,248 blocked it. The independent raw-label check found no mismatches. The matrix tests the policy function locally. The 120-menu check above exercises the hosted service. A separate mutation run detected five deliberately removed safeguards in temporary copies. The 180 approval parser examples are separate from the seven end-to-end consent conversations.

### Feature status

| Area | Status | Evidence and limits |
|---|---|---|
| Accounts, commerce and MCP | Done | Four diets, per-user bearer tokens, typed tools, order simulation and cancellation |
| Chat, edits and confirmations | Done | Guest flow, signup, login, bill preview, explicit approval, high-value challenge and reorder |
| Guardrails and evals | Done | Independent label matrix, live catalogue, 15 custom traps, 40 sample tasks, concurrent checkout and regression tests |
| Streaming, preference memory and tracking | Done | Tool trace, previous meals and pushed order status |
| Group orders and Hinglish | Done | Shared links, individual portions and supported mixed-language requests |
| Voice and weather | Partial verification | Speech input and output use browser APIs with mocked tests. Weather depends on an external service. |
| Availability | Partial verification | Hosted on Vercel with Supabase PostgreSQL. The scheduled check tests public access, provider configuration and bearer enforcement twice daily. Provider quota, cold starts and future uptime remain uncertain. |
| Unpublished acceptance suite | Not run | The official hidden tasks were unavailable. |

### AI usage log

| Tool | Where and why | How the result was checked |
|---|---|---|
| OpenAI Codex | Reviewed reference implementations, adapted the attributed MIT base and wrote changes to checkout, the agent, UI, tests and deployment scripts | Reproduced the undo regression, ran transaction races, checked raw catalogue facts, ran browser flows and examined public evaluation transcripts |
| OpenAI Codex | Drafted documentation and evaluation summaries to make results reproducible | Compared the counts with individual result rows and CI logs. Published reports omit conversations and credentials. |
| Gemini Flash-Lite | Interprets ambiguous meal requests and proposes tool calls during hybrid chat | The server checks eligibility and bill revisions. Scripted model tests challenge consent, and live evaluation reads persisted carts and orders independently. |

### A regression we reproduced

A preview of D0005 stayed available after quantity went from one to two and back to one. The old contents matched again. We reproduced the failure on the imported snapshot with the new undo test. Pending bills, preview reuse and checkout now all require the same cart revision. The test races old and fresh IDs across twenty calls and requires exactly one success.

## Deployment

Use the Dockerfile with a persistent volume at /app/.data for one process, or provision PostgreSQL. On Vercel set DATABASE_URL, CRON_SECRET and optional model credentials before deployment. The included build configuration creates the static frontend and streaming function. Allow public access to the app, keep MCP bearer authentication enabled and leave EVAL_TOKEN_ENABLED=true for the evaluation period. Review the Public availability workflow for outages and periodically check a real model turn. Verify the final URL independently after each release.

See [architecture](ARCHITECTURE.md) for the state and consent boundaries.

### PostgreSQL race check

The local Vercel bundle ran across two function instances on PostgreSQL 18. The verifier rejected a reversed edit, sent ten simultaneous placement calls with one fresh ID, and saw one success. Search took 46 ms in that run. All 15 guardrail checks passed against the same two instances. MCP Inspector independently listed all eight required tools on the local Node server. These are local checks.
### Gemini configuration

Production uses Gemini 3.5 Flash-Lite first. The server alternates two credentials across requests. A temporary capacity error, timeout or missing model can trigger a single retry with Gemini 3.1 Flash-Lite. Authentication failures retry the same model with the other credential. No completed tool call is replayed. If generation fails, Genie can use rules when the cart is untouched. Confirmation and policy checks stay in code.

For local model runs set LLM_PROVIDER=gemini, LLM_MODEL=gemini-3.5-flash-lite and GEMINI_API_KEY in .env. GEMINI_API_KEY_BACKUP is optional. Both models offer a free tier. Billing depends on the provider project. Local cost estimates use primary-model list prices and can overestimate fallback and free usage. Model requests can include conversation and meal preferences. Use simulated data for evaluation.

A local three-intent model smoke test passed 3/3 with zero constraint violations and no rules fallbacks. It averaged 12,159 tokens per task. This is separate from the full rules-only results above.

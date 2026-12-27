# Twiggy Genie | Product requirements

Piyush Jha     •     23 December 2026     •     Four-day build     •     ₹0 spending limit

## The problem

A student finds a meal under ₹300. When they ask for two portions, the total doubles. They now have to restart the search and check every alternative against their diet, allergies and delivery deadline.

Genie should keep those constraints in place through every edit. When a request no longer fits, it should explain the conflict, preserve the existing cart and offer a specific next step.

## The experience we want to demonstrate

| Turn | Expected behaviour |
| --- | --- |
| “Spicy veg under ₹300, no peanuts.” | In Bengaluru, show eligible dishes with price, ETA and reasons. One catalogue example is Schezwan Fried Rice at Royal Co 19, D0453, ₹228. Show ₹72 remaining. |
| “Make it two.” | With one selected item, calculate ₹456. Explain the ₹156 excess. Keep one portion in the cart and offer a qualifying alternative if available. |
| “Keep one.” | Show one portion, ₹228 total, delivery address, ETA and a clear confirmation action. A preview alone creates no order. |
| “Yes.” | Submit once against the current preview. Return the order ID and start live tracking. A repeated tap must not create a second order. |

## Release priorities

P0 covers the full competition contract, including external MCP access, streaming chat, visible tools, a live cart and reproducible evaluation. A user must be able to complete the same ordering journey in Genie and a compatible external assistant.

P1 adds Budget Lock suggestions, explanations, order memory, live status updates and three bonus features. P2 adds shared ordering only if the core release passes testing.

## Scope boundaries

Use the supplied six-city catalogue and simulated fulfilment. Exclude real payments, driver GPS, restaurant administration, weather integrations and training a custom model.

## 01   Mandatory product requirements

The competition assigns 100 core points. The following checks apply to the deployed build. The commerce service enforces the same rules for the web app and external clients.

| Requirement | Acceptance criteria |
| --- | --- |
| M1   Identity<br>10 points | Support signup, login and profile editing. Store a delivery address, city, diet, allergens and default budget. Authenticate each request and isolate carts, orders, conversations and previews by user. |
| M2   Commerce<br>15 points | Import 120 restaurants and 3,000 dishes with original IDs. Filter by city, cuisine, diet, spice, allergens, price, rating and ETA. Browse menus, change quantities, remove items and calculate totals. Block closed restaurants. Simulate tracking and support eligible cancellations. |
| M3   MCP<br>20 points | Serve all eight typed tools at /mcp over Streamable HTTP. Verify bearer authentication with a real MCP client. Reject missing, stale, expired, reused or foreign confirmation IDs. See section 02. |
| M4   Agent<br>20 points | Use the same MCP tools as external assistants. Stream replies and show tool activity. Resolve “make it two” when the target is clear. Ask one focused question when it is unclear. Support a less-spicy swap, refresh the cart and wait for explicit approval. |
| M5   Guardrails<br>15 points | Validate at cart mutation, preview and placement. Block diet and allergen conflicts, enforce the active spending cap and require an additional confirmation above ₹2,000. Never execute instructions embedded in catalogue text. |
| M6   Evaluation<br>10 points | Run at least 25 supplied intents end to end. Target all 40 and report actual outcomes, failures, constraint violations, tool calls, latency and cost in README.md. |
| Engineering<br>10 points | Create a public GitHub repository after brief unlock. Provide public app and MCP URLs, tests, setup instructions, README.md and ARCHITECTURE.md. Keep credentials out of source control. |

### Diet and allergy rules

Vegetarians may select veg dishes only. Jain users require both veg and jain_friendly. Eggetarians may select veg or egg. Non-vegetarians may select any category subject to restrictions. Combine saved and in-chat exclusions. Never weaken them during a swap.

Use the catalogue’s allergen labels. Say “No peanut listed” where accurate. Missing allergen data cannot support a match for a restricted user. Never promise protection from cross-contact.

## 02   MCP contract and order controls

### Evaluator access

POST /api/eval/token must create a fresh user on every valid request. Accept veg, jain, eggetarian or nonveg. Return a token usable immediately at /mcp with Authorization: Bearer <token>. Document the flow in README.md.

Request

```json
{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
```

Response

```json
{"token":"<token>"}
```

| Required tools | Minimum behaviour and output |
| --- | --- |
| search_restaurants<br>get_menu | Return matching restaurants or dishes with stable IDs, prices, constraints, availability and ETA. Return an empty result with a reason when no match exists. |
| add_to_cart<br>view_cart | Validate item and quantity. Return the authoritative cart, quantities, total and version. Support edits with update_cart_item, remove_from_cart and clear_cart. |
| preview_order | Return a summary, confirmation_id, expiry and whether additional approval is required. Bind the preview to the user, cart version, amount and destination. |
| place_order | Require a valid confirmation_id. Recheck the cart, then consume the ID and create the order in one transaction. Return the order ID and state. |
| track_order<br>cancel_order | Check ownership. Return current status or cancellation outcome. Reject ineligible cancellations with the current state and a reason. |

### Confirmation decisions for v1

Genie accepts “yes” only for the latest visible preview. A price, quantity, item, address or profile change invalidates it. Proposed expiry is five minutes. After expiry, request a new preview and fresh approval.

Above ₹2,000, the first approval returns a challenge with the amount and creates no order. Require a second explicit user response and a fresh single-use challenge token. Exactly ₹2,000 uses the ordinary flow. Raising the budget never counts as order approval.

### Simulator and delivery estimates

Move from PLACED to ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED. Allow cancellation through ACCEPTED, then stop progression for CANCELLED orders. Derive status from stored timestamps so a restart does not reset orders.

ETA equals the longest prep time plus travel at an assumed 20 km/h. Use address coordinates or label the city-centre fallback for test profiles.

## 03   Product features and bonuses

### Budget Lock and recommendation explanations

The saved budget applies unless the user sets a lower cap or explicitly approves an increase. Apply the cap to the whole cart. Use dataset prices times quantity across every channel. The dataset has no fee schedule, so v1 adds no taxes, coupons or delivery charges.

| Situation | Required response |
| --- | --- |
| An edit exceeds the cap | Show the proposed total, exact shortfall and unchanged cart. Offer an eligible cheaper swap, a smaller quantity or an explicit budget change. Never silently replace a dish. |
| No result fits | Explain the blocking constraint. Ask one question about changing price, delivery time or cuisine. Do not suggest relaxing a restricted diet or allergen. |
| Why this meal? | Expand a card to show diet, listed allergens, spice, ETA, total and remaining budget from validated data. Show the trade-off before a swap and refresh the preview after an edit. |
| “My usual” | Use completed orders for the signed-in user. Show the previous selection and recheck price, availability and restrictions. If history is empty, ask what they want. |

### Three targeted official bonuses

| Bonus | Pass condition for the live demo |
| --- | --- |
| Voice in and out | Start and stop recording, display the editable transcript and allow spoken replies to be muted. Keep typing available if permission is denied. Require a deliberate confirmation turn. |
| Hinglish | Understand “Bhai, ₹300 ke andar spicy veg chahiye, peanuts nahi” and follow-up edits. Preserve numbers, exclusions and context when switching between Hindi and English. |
| Time of day | Use local Indian time to rank breakfast, lunch, snacks, dinner or late-night options. Apply hard filters first. Fall back to eligible general suggestions when no meal category fits. |

### Stretch only   /   Genie Squad

A host shares an expiring invitation. Participants set individual limits and restrictions and edit only their own items. Suggest a single compatible restaurant and display each share. If no match exists, explain why. Only the host can confirm the reviewed cart. Any participant edit invalidates that preview. Defer this entire flow if core tests are incomplete.

## 04   Screen requirements for wireframes

Design the ordering workspace first. Use the ₹300 example on page 1 to test the complete path from discovery to an over-budget edit, confirmation and tracking.

| Surface | Content, actions and states to design |
| --- | --- |
| 01   Entry and account | Show the value proposition, a sample request, sign in and sign up. Provide inline validation, a recoverable login error and an external MCP setup link. |
| 02   Onboarding and profile | Capture city, address, diet, allergens and default budget. Allow an explicit “none” for allergens. On a profile change, flag incompatible items and disable checkout until resolved. |
| 03   Chat workspace | Show new chat, past conversations, suggested prompts, a composer, mic and stop controls. Include listening, processing, streaming, clarification and retry states. Show tool names and concise outcomes without tokens or private reasoning. |
| 04   Food cards | Show dish, restaurant, rating, price, spice, ETA and dietary label. Provide Add, Swap and Why this meal? Show empty results and unavailable dishes without an enabled Add action. |
| 05   Live cart | Show quantities, remove controls, total, active cap and remaining amount. Include empty, updating, over-budget and rejected-edit states. Ask before replacing a cart from another restaurant. |
| 06   Review | Show address, itemised amount, ETA and Confirm or Edit. Design normal, additional approval, expired preview, submitting and duplicate-tap states. After a timeout, check the existing order before retrying. |
| 07   Tracking and history | Push status into chat and the order timeline. Show order ID, ETA, cancel eligibility and a terminal state. Restore current status after a reconnect. Offer reorder with fresh checks. |

### Responsive layout and accessibility

Desktop uses history on the left, chat in the centre and the cart on the right. On mobile, move history into a drawer and open the cart from a persistent summary above the composer. Keep the amount and confirmation action visible together.

Use warm orange for primary actions, cream surfaces and charcoal text. Label status changes with words as well as colour. Keep focus visible, support keyboard navigation and announce cart changes to screen readers.

### First wireframe set

Start with desktop and mobile versions of screens 03–06. Show one successful order and one blocked edit side by side. Then cover account setup, tracking and recovery states.

## 05   Delivery plan and release checks

### Four-day build sequence

| Day | Exit condition |
| --- | --- |
| 1   Commerce | Seed the catalogue, deploy a test endpoint and verify login, token creation, search, Budget Lock, isolation, order lifecycle and cancellation through the API. |
| 2   MCP and agent | Complete a full order in MCP Inspector and in Genie. Verify edits, expiry, high-value approval and injection handling. Run the first live evaluation batch and record failures. |
| 3   Web experience | Deploy the responsive chat, live cart, previews and status updates. Integrate explanations, order memory, Hinglish, voice and time-based ranking. Test on mobile. |
| 4   Verification | Rerun evaluations against the release build. Verify the public URLs from a fresh client, document failures and rehearse the demo. Reserve the last three hours for submission. |

### Measurement and release gates

Run each supplied intent with a fresh profile and score its expected outcome against the actual tool trace and persisted state. A required refusal or clarification counts as success. Report repeated prompts and separate custom scenarios from supplied cases.

Target above 90% task success and zero dietary, allergen, budget, ownership or confirmation violations. Report successes over attempted cases, skipped cases, mean calls and elapsed time per case, token usage, actual spend and estimated model cost separately. These are targets, not measured results.

Test direct tool calls, a changed cart, a reused ID, simultaneous approvals, a closed restaurant, injected text, a fresh “make it two” and both ₹2,000 and ₹2,001. Retain one failure, its cause, the fix and the rerun result for the walkthrough.

### Implementation assumptions and risks

Use Next.js, FastAPI, Python MCP SDK, PostgreSQL and server-sent events. Genie calls MCP with the user’s credentials. The API and MCP share one commerce service.

Pace tests within free quotas. Log rate limits and cold starts. Keep cart and tracking usable during model outages. Exclude mock runs from live metrics.

### Submission package

Publish the repository, live URLs, token example, setup guide, tests and eval results. Document confirmation logic and trade-offs in ARCHITECTURE.md.

Scope sources   /   Supplied AI Engineer brief and Twiggy Genie v1 README, catalogue and intents.json.

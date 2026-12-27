# Stitch screen mapping

The [design system](../design-reference/stitch_twiggy_genie_landing_page/twiggy_genie_design_system.md) and 29 HTML/PNG pairs are local references. Each screenshot links to the matching folder with code.html beside it. Restore from the root Stitch archive for these local links. The unnumbered desktop landing page plus 01–24 and 26–29 make 29. The export skips 25.

## Phase 6 Next.js implementation

All 29 designs have a route or conditional UI state. Labels below describe the state within the indicated module. Browser verification is recorded in [progress](PROGRESS.md). Manual visual review remains open.

| Source screen | PNG pixels | Viewport and responsive markers | Route or component |
| --- | --- | --- | --- |
| [01 login](<../design-reference/stitch_twiggy_genie_landing_page/01_login/screen.png>) | 1280 × 1024 | viewport / lg, sm @media | `/login` |
| [02 signup](<../design-reference/stitch_twiggy_genie_landing_page/02_signup/screen.png>) | 1280 × 1024 | viewport / lg, sm @media | `/signup` |
| [03 delivery location](<../design-reference/stitch_twiggy_genie_landing_page/03_delivery_location/screen.png>) | 1280 × 1075 | viewport / lg, sm @media | `/onboarding/location` |
| [04 food preferences](<../design-reference/stitch_twiggy_genie_landing_page/04_food_preferences/screen.png>) | 1280 × 1099 | viewport / lg, sm @media | `/onboarding/diet` |
| [05 allergies and budget lock](<../design-reference/stitch_twiggy_genie_landing_page/05_allergies_and_budget_lock/screen.png>) | 1280 × 1342 | viewport / sm | `/onboarding/safety` |
| [06 personalisation complete](<../design-reference/stitch_twiggy_genie_landing_page/06_personalisation_complete/screen.png>) | 1280 × 1113 | viewport / lg, sm @media | `/onboarding/complete` |
| [07 signed in home food discovery](<../design-reference/stitch_twiggy_genie_landing_page/07_signed_in_home_food_discovery/screen.png>) | 1280 × 3159 | viewport / lg, md, sm @media | `/home` |
| [08 search and discovery](<../design-reference/stitch_twiggy_genie_landing_page/08_search_and_discovery/screen.png>) | 1280 × 1632 | viewport / lg, md, sm @media | `/search` |
| [09 restaurant menu](<../design-reference/stitch_twiggy_genie_landing_page/09_restaurant_menu/screen.png>) | 1280 × 1542 | viewport / lg, md, sm @media | `/restaurants/[id]` |
| [10 food item details](<../design-reference/stitch_twiggy_genie_landing_page/10_food_item_details/screen.png>) | 1280 × 1024 | viewport / md, sm @media | Dish dialog in site.tsx |
| [11 restricted food and smart alternatives](<../design-reference/stitch_twiggy_genie_landing_page/11_restricted_food_and_smart_alternatives/screen.png>) | 1280 × 1024 | viewport / sm @media | Restricted dish dialog and compatible swaps in discover.tsx and site.tsx |
| [12 genie welcome workspace](<../design-reference/stitch_twiggy_genie_landing_page/12_genie_welcome_workspace/screen.png>) | 1280 × 1024 | viewport / lg, sm, xl @media | `/genie` |
| [13 live ai tool execution](<../design-reference/stitch_twiggy_genie_landing_page/13_live_ai_tool_execution/screen.png>) | 1280 × 1061 | viewport / lg, sm, xl @media | Stream activity in conversation.tsx |
| [14 interactive food recommendations](<../design-reference/stitch_twiggy_genie_landing_page/14_interactive_food_recommendations/screen.png>) | 1280 × 1142 | viewport / lg, sm, xl @media | Numbered meal cards in conversation.tsx and ui.tsx |
| [15 multi turn editing and budget conflict](<../design-reference/stitch_twiggy_genie_landing_page/15_multi_turn_editing_and_budget_conflict/screen.png>) | 1280 × 1024 | viewport / lg, sm, xl @media | Budget review in conversation.tsx and site.tsx |
| [16 intelligent clarification](<../design-reference/stitch_twiggy_genie_landing_page/16_intelligent_clarification/screen.png>) | 1280 × 1024 | viewport / lg, sm, xl @media | Clarifying turn in conversation.tsx |
| [17 voice and hinglish ordering](<../design-reference/stitch_twiggy_genie_landing_page/17_voice_and_hinglish_ordering/screen.png>) | 1280 × 1183 | viewport / lg, sm, xl @media | Hinglish composer and browser-native voice panel with editable transcript, errors and playback in voice.tsx and conversation.tsx |
| [18 smart cart and budget lock](<../design-reference/stitch_twiggy_genie_landing_page/18_smart_cart_and_budget_lock/screen.png>) | 1280 × 1024 | viewport / lg, md, sm, xl @media | `/cart` |
| [19 checkout and order preview](<../design-reference/stitch_twiggy_genie_landing_page/19_checkout_and_order_preview/screen.png>) | 1280 × 1024 | viewport / lg, md, sm, xl @media | `/checkout` |
| [20 high value additional confirmation](<../design-reference/stitch_twiggy_genie_landing_page/20_high_value_additional_confirmation/screen.png>) | 1280 × 1024 | viewport / lg, md, sm @media | Second decision dialog in purchase.tsx |
| [21 order success](<../design-reference/stitch_twiggy_genie_landing_page/21_order_success/screen.png>) | 1280 × 1024 | viewport / sm @media | `/orders/[id]/success` |
| [22 live order tracking](<../design-reference/stitch_twiggy_genie_landing_page/22_live_order_tracking/screen.png>) | 1280 × 1295 | viewport / lg, md, sm, xl @media | `/orders/[id]` |
| [23 order history and meal memory](<../design-reference/stitch_twiggy_genie_landing_page/23_order_history_and_meal_memory/screen.png>) | 1280 × 1024 | viewport / md, sm @media | `/orders` |
| [24 profile and preferences](<../design-reference/stitch_twiggy_genie_landing_page/24_profile_and_preferences/screen.png>) | 1280 × 1401 | viewport / lg, md, sm, xl @media | `/profile` |
| [26 ai chat order preview and confirmation](<../design-reference/stitch_twiggy_genie_landing_page/26_ai_chat_order_preview_and_confirmation/screen.png>) | 1280 × 1024 | viewport / lg, sm, xl @media | Restorable decision card in conversation.tsx |
| [27 ai chat order success and live tracking](<../design-reference/stitch_twiggy_genie_landing_page/27_ai_chat_order_success_and_live_tracking/screen.png>) | 1280 × 1261 | viewport / lg, sm, xl @media | Order status in conversation.tsx |
| [28 intelligent meal swap and cart editing](<../design-reference/stitch_twiggy_genie_landing_page/28_intelligent_meal_swap_and_cart_editing/screen.png>) | 1280 × 1024 | viewport / lg, md, sm, xl @media | Swap dialog in discover.tsx and cart in purchase.tsx |
| [29 connected assistants and mcp settings](<../design-reference/stitch_twiggy_genie_landing_page/29_connected_assistants_and_mcp_settings/screen.png>) | 1280 × 1554 | viewport / lg, md, sm, xl @media | `/settings/assistants` |
| [twiggy genie desktop landing page](<../design-reference/stitch_twiggy_genie_landing_page/twiggy_genie_desktop_landing_page/screen.png>) | 1440 × 5201 | viewport / lg, md, sm @media | `/` |

## Visual conventions

Use Midnight Plum #241631 on hero areas, Royal Plum #573581 for secondary controls, Electric Pistachio #D4FF68 with dark ink #201D24 for actions and Budget Lock, Soft Lavender #EDE5FF for Genie, Vanilla Cream #FCFAF5 for discovery, and white bordered cards. The starter ivory #FFFBF3 differs slightly. Use Plus Jakarta Sans for headings and DM Sans for body text. Keep the tactile purple Genie, Indian food photography and restrained motion. Support reduced motion, keyboard focus and text labels for status.

Share the location header, search input, food cards, dietary chips, safety notices, quantity stepper, budget meter, order timeline and chat composer. Replace prototype prices, links, account values, tool traces and statuses with authenticated backend data. Say which allergens are listed and avoid guarantees.

## Responsive plan and asset audit

Screenshot widths and counts are {1280: 28, 1440: 1}. The table records static HTML hints. At desktop width use a history rail, conversation and live cart. Collapse the rail on tablets. On phones use a drawer for history, persistent cart summary above the composer and full-width sheets for review. Keep price and approval together. Verify at 375, 768 and 1440 px in the web phase.

Static parsing covered src, srcset, href, poster, action and CSS url() references. No scripts executed. 44 empty, fragment or script-only references need navigation review. Screens with unresolved relative file references are 01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 27, 28, 29. External host counts include lh3.googleusercontent.com (110), fonts.googleapis.com (87), cdn.tailwindcss.com (29), fonts.gstatic.com (28). For example, ../home/HomeDiscovery.html points to a missing page. Map it to /home. Remote availability and browser interactions are unverified. The archive supplies screenshots and HTML, with no separate font files, food photo library or mascot source. Bundle approved assets locally before relying on them.

## Phase 6 review notes

- The catch-all App Router page uses site.tsx for session and cart context. account.tsx covers 01-06, 24 and 29. discover.tsx covers the landing page and 07-11. conversation.tsx covers 12-17 and 26-27. purchase.tsx covers 18-23 and shares dish alternatives for 28. ui.tsx provides shared accessible dialogs and food cards.
- The official catalogue supplies names, prices, restrictions and availability. Local artwork and category photos illustrate the UI. Delivery and charges follow the simulator. Examples of couriers, payment providers and fees in the prototypes have no corresponding real integrations.
- DM Sans is bundled locally for body and headings. Plus Jakarta Sans was unavailable in the offline cache. CSS transitions and voice waveforms respect reduced motion. Phase 7A adds browser-native speech capture and playback; mocked browser tests pass, while physical device audio remains a manual check. The voice panel follows screen 17's Midnight Plum stage, Pistachio waveform and review-before-send controls.
- Manual pass: inspect the landing and account screens with keyboard and phone touch. Compare discovery and menus with a restricted item, open the alternatives and review a restaurant switch. Check standard and high-value previews, stale decisions, order status, cancellation and a delivered reorder. In chat, try English and Hinglish, reload during a review, decline a change, stop a stream, refresh history and check tracking. Review MCP credential generation and revocation without photographing the credential.

## Phase 7B Genie Squad

Genie Squad is an intentional extension beyond the 29 Stitch references, using the same plum, ivory, lavender and pistachio system, shared components, food artwork, chips, steppers, budget meter, sheets and order timeline.

| Surface | Route or component | Purpose and checked states |
| --- | --- | --- |
| Squad lobby | `/squad` in `squad.tsx` | Create or join a squad, private invitation link copy, active squad list, refresh |
| Squad join | `/squad/join#token` in `squad.tsx` | Private token read from the URL fragment, explicit join, expired/revoked/closed invitation errors |
| Squad room | `/squad/[id]` in `squad.tsx` | Members, effective rules, shared restaurant choice, compatible menu, own dish quantity controls, shared bill split, readiness, host invitation management |
| Squad decisions | Sheets in `squad.tsx` | Over-budget approval, restaurant switch replacement, remove/leave/close confirmations, host preview and second approval above ₹2,000, cancellation confirmation |
| Shared order | Order panel in `squad.tsx` | Simulated status tracking, per-member shares, host cancellation, member read-only view |

Playwright checks at 1320, 768 and 375 px cover the lobby and room without horizontal overflow. Screens use text labels, keyboard-reachable controls, status chips and a persistent allergen notice; manual visual and screen-reader review remains open. The UI states that billing and delivery are simulated and that allergen checks do not guarantee safety.

## Phase 7C UI refinement and accessibility

- **Landing and brand.** The hero uses clean local artwork (`Art id={12}`, `/art/12.webp`) with separate translucent Budget Lock and white Genie-picks overlays. This removes duplicate baked-in text from `hero.webp`. The hero scales to 92% width with rounded framing below 900 px and is checked for 1320/768/375 px overflow.
- **Palette, type and motion.** Midnight Plum `#241631`, Royal Plum `#573581`, Electric Pistachio `#D4FF68`, Soft Lavender `#EDE5FF` and Vanilla Cream `#FCFAF5` are the active tokens. Headings prefer locally available DM Sans with the display stack; body remains DM Sans. Restrained `floatGentle`, `floatSlow`, `sparkleTwinkle`, `micPulse` and `activePulse` motion runs on the hero mascot, overlays, Genie avatar, voice stage and active tracking milestone; the global `prefers-reduced-motion` rule disables it.
- **Access and navigation.** Dark surfaces use the pistachio focus outline with white outlines on lime buttons. `Sheet` restores focus on close. Onboarding progress is an accessible list with current step, and the setup header is auth-aware. Safe internal redirects cover 401 login return, signup food intent and onboarding destination preservation; external, protocol-relative, backslash and auth-page targets are rejected.
- **Conversation and voice.** Chat uses a dedicated 44 px Genie avatar, visible running-tool status, friendly fallback text and stream reconciliation on abort. The latest delivered order appears as meal memory. The current order card supports explicit cancellation. On phones or short viewports the voice panel compacts its mascot/waveform into a two-column header, keeps the editable transcript and action buttons visible, restricts long replies to a scrollable region and stacks the footer.
- **Tracking and Squad.** Tracking milestones expose list semantics and `aria-current="step"` with a pistachio active pulse. The landing hero, memory card, Squad navigation, readiness status and cancellation errors have dedicated responsive styles. Squad section links are keyboard reachable; restaurant selection collapses after choice; the shared bill exposes quantity controls only for the signed-in member's own dishes; host approval is called out before checkout.
- **Manual pass still required.** Side-by-side comparison with all 29 Stitch screenshots at desktop, tablet and phone sizes, physical-device microphone/speaker checks, and screen-reader review remain owner tasks. Automated geometry covers homepage, authenticated core routes, voice panel, Squad lobby/room and the landing hero.

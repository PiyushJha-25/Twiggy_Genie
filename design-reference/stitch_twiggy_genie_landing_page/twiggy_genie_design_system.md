---
name: "Twiggy Genie — Midnight Plum × Electric Pistachio"
description: "Playful, intelligent, high-contrast consumer design system for Twiggy Genie, an AI-native Indian food ordering platform pairing Midnight Plum dark hero moments with warm Vanilla Cream food discovery."
---

## Overview

Twiggy Genie is an AI-native Indian food ordering platform built around conversational intelligence, dietary safety, and budget control ("Your cravings. Your rules."). The visual identity balances editorial warmth with consumer-tech precision: deep **Midnight Plum** anchors high-impact hero and closing moments, **Electric Pistachio** drives primary actions and AI highlights, and **Vanilla Cream** and **Pure White** create an appetising, uncluttered canvas for food discovery.

The design style blends **Tactile Consumer Craft** (soft clay-like 3D mascot, realistic food photography, natural ambient shadows) with **High-Contrast Editorial Clarity** (bold Plus Jakarta Sans headlines, clean DM Sans UI copy, generous whitespace, and zero visual clutter).

## Colors

The **Midnight Plum × Electric Pistachio** palette pairs rich, appetizing plum tones with high-energy pistachio accents and warm cream surfaces.

- **Primary Midnight Plum (`#241631`):** Hero canvas, footer canvas, and deep brand anchor.
- **Secondary Royal Plum (`#573581`):** Interactive plum accents, secondary highlights, and rich brand typography.
- **Electric Pistachio (`#D4FF68`):** Primary CTAs, Budget Lock progress, and AI magic sparkles. Always paired with dark ink text (`#201D24`).
- **Mango Peach (`#FFAB76`):** Warm culinary highlights and secondary badges.
- **Soft Lavender (`#EDE5FF`):** Subtle feature card surfaces and conversational tinting.
- **Vanilla Cream (`#FCFAF5`):** Primary light-mode discovery canvas.
- **Semantic Status:** Success Green (`#20734B`) for verified dietary matches and within-budget states; Error Coral (`#C83E4D`) for over-budget warnings and allergen alerts.

```yaml
colors:
  midnight-plum: "#241631"
  royal-plum: "#573581"
  electric-pistachio: "#D4FF68"
  mango-peach: "#FFAB76"
  soft-lavender: "#EDE5FF"
  vanilla-cream: "#FCFAF5"
  pure-white: "#FFFFFF"
  ink-black: "#201D24"
  muted-text: "#746F79"
  success-green: "#20734B"
  error-coral: "#C83E4D"
  plum-elevated: "#392A46"
  plum-border: "#50405E"
  plum-muted: "#D4BFE3"
  cream-border: "#E7E0EB"
  lavender-border: "#D9B9FF"
  success-surface: "#E8F5EE"
  error-surface: "#FFEDEA"
  peach-surface: "#FFF3EB"
  primary: "#241631"
  on-primary: "#FFFFFF"
  accent: "#D4FF68"
  on-accent: "#201D24"
  surface: "#FCFAF5"
  on-surface: "#201D24"
  surface-card: "#FFFFFF"
  on-surface-card: "#201D24"
```

## Typography

A dual-font pairing balances expressive consumer personality with crisp interface legibility:

- **Plus Jakarta Sans** drives display headlines and section titles with tight tracking and confident weight.
- **DM Sans** powers all interface controls, conversational prompts, food metadata, and body copy.

```yaml
typography:
  display-hero:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 76px
    fontWeight: 800
    lineHeight: 82px
    letterSpacing: -2px
  display-hero-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 38px
    letterSpacing: -0.75px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 56px
    letterSpacing: -1px
  headline-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  headline-md-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.3px
  title-lg:
    fontFamily: "DM Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "DM Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.1px
  body-lg:
    fontFamily: "DM Sans"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "DM Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-sm:
    fontFamily: "DM Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "DM Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  label-md:
    fontFamily: "DM Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "DM Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

The desktop landing page targets a `1440px` viewport with a centered `1280px` maximum content width, generous `80px` horizontal margins at `1440px`, and an intentional rhythm between dark plum focal bands and warm cream discovery sections. All spacing adheres strictly to an **8px** grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  gutter-2xl: 48px
  section-sm: 64px
  section: 96px
  page-margin: 32px
```

## Elevation & Depth

Depth is achieved through **Tonal Layering** and **Soft Natural Ambient Shadows** tinted toward Midnight Plum (`rgba(36, 22, 49, 0.08)` on light surfaces, `rgba(12, 6, 18, 0.35)` on dark surfaces), paired with crisp `1px` borders (`cream-border`, `lavender-border`, `plum-border`).

- **Do not use** heavy drop shadows, rainbow gradients, generic neon glows, or excessive glassmorphism (`backdrop-blur`).
- Use restrained radial illumination behind the 3D Genie mascot in dark plum sections to create studio-lit depth.

## Shapes

Generous, friendly corner radii unify the tactile 3D character with the digital UI:

- **Feature cards & interactive demos:** `24px` (`xl`) to `32px` (`2xl`)
- **Food recommendation cards:** `20px` (`lg`) to `24px` (`xl`)
- **Buttons:** `14px` (`DEFAULT`) to `16px` (`md`)
- **Conversational search bars, suggestion chips, and status pills:** `9999px` (`full`)

```yaml
rounded:
  sm: 8px
  DEFAULT: 14px
  md: 16px
  lg: 20px
  xl: 24px
  2xl: 32px
  full: 9999px
```

## Motion & Micro-interaction

Motion feels buoyant, responsive, and unhurried. Interactive controls respond immediately (`120ms`), cards lift subtly on hover (`220ms`), and the 3D Genie mascot and floating ingredients use gentle, reduced-motion-safe floating curves. Always animate `transform` and `opacity` only, and respect `prefers-reduced-motion: reduce`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  card-hover:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 300ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  progress-fill:
    duration: 450ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
```

## Voice & Content Strategy

- **Tone:** Playful, intelligent, warm, and trustworthy. Speaks like a sharp, food-loving friend—comfortable in English and natural Hinglish.
- **Clarity & Restraint:** No buzzwords ("Reimagine", "Seamlessly", "Elevate"), no fake customer statistics, no fabricated restaurant ratings, and no invented nutritional values.
- **Currency & Numbers:** Always format Indian Rupee prices with `₹` and `tabular-nums` (e.g. `₹228`, `₹300`).
- **Icons:** Use Material Symbols Outlined for interface icons and crisp inline SVGs for Indian Veg/Non-Veg dietary markers and the Twiggy Genie brand mark. Never use emojis as UI icons.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`

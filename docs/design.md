---
version: alpha
name: Cursor
description: Editor-black, white type, nothing between you and the code.
colors:
  primary: "#FFFFFF"
  secondary: "#8C8C8C"
  tertiary: "#FFFFFF"
  neutral: "#000000"
  surface: "#111111"
  on-primary: "#000000"
typography:
  display:
    fontFamily: Inter
    fontSize: 4.5rem
    fontWeight: 500
    letterSpacing: "-0.04em"
  h1:
    fontFamily: Inter
    fontSize: 2.25rem
    fontWeight: 500
    letterSpacing: "-0.025em"
  body:
    fontFamily: Inter
    fontSize: 0.95rem
    lineHeight: 1.55
  label:
    fontFamily: Geist Mono
    fontSize: 0.72rem
    letterSpacing: "0.02em"
rounded:
  sm: 4px
  md: 8px
  lg: 12px
spacing:
  sm: 8px
  md: 16px
  lg: 32px
components:
  button-primary:
    backgroundColor: "{colors.tertiary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: 12px 20px
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.lg}"
    padding: 24px
---
## Overview

Cursor: an editor that is also the brand — true-black surfaces, high-contrast white type, a thin grey for secondary, and a monospace that carries the whole product. The accent is white; buttons invert instead of colouring.

## Colors

The palette is built around high-contrast neutrals and a single accent that drives interaction.

- **Primary (`#FFFFFF`):** Headlines and core text.
- **Secondary (`#8C8C8C`):** Borders, captions, and metadata.
- **Tertiary (`#FFFFFF`):** The sole driver for interaction. Reserve it.
- **Neutral (`#000000`):** The page foundation.

## Typography

- **display:** Inter 4.5rem
- **h1:** Inter 2.25rem
- **body:** Inter 0.95rem
- **label:** Geist Mono 0.72rem

## Do's and Don'ts

- **Do** use Tertiary for exactly one action per screen.
- **Do** let Neutral carry the composition — negative space is a feature.
- **Don't** introduce gradients. This system is flat on purpose.
- **Don't** mix Tertiary with alternate accents; the single-accent rule is load-bearing.
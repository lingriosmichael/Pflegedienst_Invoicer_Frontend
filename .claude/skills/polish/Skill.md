---
name: polish
description: Audits and polishes a UI for visual taste and motion quality in one pass — catches generic AI-design tells (default color/type/gradient choices) and AI-slop motion patterns (stagger-spam, hover-scale-on-everything, missing reduced-motion, mismatched easing). Use before shipping any screen, when asked to "polish" the UI, or when invoked as /polish.
---

# Polish

One reviewer, two lenses that share a single principle: restraint. A page that looks templated and a page that moves like a template are the same failure — decisions made by default instead of on purpose. This skill audits both together and proposes fixes together, so the visual language and the motion language end up telling the same story.

Run this on an existing screen or component. It's a review pass, not a from-scratch design brief — if there's no UI yet, use `frontend-design` first to establish the token system this skill will check against.

## Step 1 — Establish the language

Before flagging anything, read the screen's existing decisions:
- Palette: named hex values in use, and whether one accent carries the page or several compete.
- Type: which faces/weights are doing which job (display, body, data/caption).
- Motion: what's already animating, at what duration/easing, and whether it's consistent.

If no consistent language exists yet, that's the first finding — inconsistency itself reads as unpolished before any individual choice does.

## Step 2 — Visual taste checklist

Flag anything that matches an AI-default rather than a deliberate choice for this product:
- Warm cream (~#F4F1EA) background + high-contrast serif + terracotta/clay accent (~#D97757) — this is Claude's own accent color, so it's a specific tell on someone else's product.
- Near-black background + single acid-green or vermilion accent.
- Broadsheet layout: hairline rules, zero border-radius, dense newspaper columns, used regardless of subject.
- Numbered markers (01/02/03) on content that isn't actually sequential.
- A big-number-plus-small-label hero with a gradient accent, used because it's easy rather than because it's the best fit.
- Generic system-font stack where a considered type pairing would carry more personality.

For each flag: name what's generic about it, and propose one specific alternative grounded in what this product actually is — not a swap to a different default.

## Step 3 — Motion checklist (Kowalski-style restraint)

- **Duration**: UI feedback (button state, toggle, input) sits in ~140–220ms. Content reveals and page transitions can run longer, but justify why.
- **Properties**: animate `transform` and `opacity` only. Flag anything animating `top`/`left`/`width`/`height` — layout-thrashing, not performant.
- **Easing**: one easing language across the whole surface. Flag mixed cubic-beziers doing the same job in different places. No default CSS `ease`/`linear` on anything meant to feel considered.
- **Frequency gates**: flag motion applied to *everything* of a type (every card hover-scales, every list item staggers) rather than to the moments that actually carry state or hierarchy. A pulsing "live" dot on a static element, hover-scale on every card, stagger on long lists — these are the 2026 AI-slop tells.
- **Accessibility**: every automatic or scroll-linked animation needs a `prefers-reduced-motion` fallback. No exceptions.
- **Cleanup**: any observer, timer, or animation instance created in JS gets torn down (unmount / effect cleanup). Flag leaks.

## Step 4 — Cross-check the two lenses

This is the part a separate visual audit and a separate motion audit would miss: does the motion match the visual register?
- A minimal, high-precision visual direction calls for quick, quiet motion — not a bouncy spring easing.
- A maximalist, expressive visual direction can carry more elaborate motion — but still one motion language, not scattered effects.
- The "signature element" from the visual design (if one exists) is the natural place to spend the one bold motion moment. Don't spend boldness in two unrelated places.

## Step 5 — Report and fix

Output a table: `Location | Issue | Category (visual/motion/both) | Fix`. Then implement the fixes directly in the code, smallest diff that resolves each flagged item — this is a polish pass, not a rewrite. Re-read the changed files after editing before considering a fix done.

## Invocation

Trigger this automatically when the user says "polish," "does this look AI-generated," "review the motion," or similar — and support it as an explicit `/polish` slash command for pre-ship review.
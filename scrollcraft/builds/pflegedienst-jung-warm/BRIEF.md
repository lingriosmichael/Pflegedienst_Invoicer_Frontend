# Pflegedienst Jung — "Warm" landing page variant (A/B test B)

**Status update (2026-09-11, later same day): promoted to production.** The client reviewed the
A/B variant, approved it outright, and asked to replace the main landing page with it. It is now
deployed at `pflegedienst_gui/public/landing/` (served at `/` via the existing Next.js rewrite)
and is no longer an A/B variant sitting alongside the old design — the old design's own source
mirror (`scrollcraft/builds/pflegedienst-jung/`, outside this repo) still exists for history but
is no longer live or synced. `public/landing-b/` (the staging copy used during review) was
removed once promoted, so the built page exists in exactly one place in this repo. See
`AGENTS.md` (`Invoicer/AGENTS.md`, Frontend rules) for the updated file-sync pointer and the
root-absolute-path requirement the deployed copy needs that this build-source copy does not.

Also added post-approval, per further client feedback: a "Für Mitarbeiter" nav link to `/login`,
a larger/more legible logo, and a tightened type-hierarchy pass (the trust section's heading was
downsized from `sc-display--lg` to `--md` so it stops competing with the hero for visual weight).

Interview conducted via direct product request in an existing long working session (not a fresh
Step-0 interview dialogue). The user gave strong explicit direction on brand, palette, content
source, image policy, and structure; remaining creative choices (vibe words, journey shape, energy
curve, grammar, signature move) are **authored under that direction**, marked below.

## 1. Vibe (authored, derived from explicit direction)

Three to five words: **soft, trustworthy, sunlit, unhurried.**
References (authored, since none were given): the muted warmth of a well-run German
Landhaus/guesthouse; a Céline Sciamma film's daylight interiors; a good local bakery's paper
packaging, not a hospital brochure.

User's verbatim direction: "softer version of the company colours... too strong for the landing
page, maybe we use a softer faded version of them... Use a similar font like the logo... consider
the company is a Pflegedienst, so I need the landing site to be professional, and warm."

## 2. Scroll journey (authored, following the existing site's information architecture)

1. **Arrival** — the softened brand mark, a warm sunlit home interior, the tagline.
2. **Trust** — who they are, the "so much independence as possible" promise, 15+ years.
3. **What they do** — the three real service groups from `content-reference.md`.
4. **Who comes to you** — the team (named, no invented photos of them), against the left-hand
   photographic memory-strip (the requested "left scrolling bar").
5. **Reach out** — contact block, one CTA.

## 3. Energy curve (authored)

Calm throughout; this is deliberately **not** a loud page. One lift: the hero's dimensional
scroll-in (parallax planes settling as the visitor's first scroll registers). Everything after
that is even, legible, unhurried, matching a home-care brand's actual promise.

## 4. Feeling curve and peak

- **Arrival**: quiet relief. Caused by: warm light, a real room, no stock-photo gloss, headline
  readable instantly (greet cue).
- **Trust**: being taken seriously. Caused by: plain sentences, the 15+ Jahre count landing as a
  real number, no salesy claims.
- **What they do**: clarity, "oh, that's exactly what I need." Caused by: three named, concrete
  service groups, not a marketing hero shot pretending to be a checklist.
- **Who comes to you**: warmth, a face put to the promise (named team, not stock photos of
  strangers standing in for them). Caused by: the memory-strip settling alongside plain, honest
  named roles.
- **Reach out**: confidence to pick up the phone. Caused by: no form friction, a plain phone
  number and address, nothing hidden behind a modal.

**Peak**: the hero's opening few hundred pixels of scroll, where the room's planes separate (the
window light pulling back, the chair settling forward) under the visitor's own hand, and the
headline's line-by-line assembly lands exactly as the room finishes settling. The sentence a
visitor would say: "it felt like walking into someone's actual living room, not a website."

**Tell-someone sentence**: "It's the site where scrolling in feels like being welcomed into a
real home, not scrolled past a stock photo."

**Authored silence**: the pause between the hero settling and the trust chapter's first line
(cue starts at 0.18, not 0) is deliberate breathing room, not dead scroll.

## 5. Signature move (authored, this is literally what the user asked for)

A **left-edge vertical memory-strip**: a fixed photographic rail (desktop only) that plays
independently of section acts, scrubbing through a small set of warm home-care stills as the
visitor scrolls the whole page, not tied to any single act's progress. It behaves like a
filmstrip of "the visit so far" running alongside the read, is deliberately restrained (small,
edge-anchored, never covers content), and is unique to this build.

## 6. Aesthetic range (authored, per user direction)

Premium-minimal to editorial-warm. Explicitly not brutalist, not maximalist, not playful/retro.
"Professional and warm" per the user, which reads as restrained typography, generous white
(cream) space, one soft accent colour, real photographic warmth instead of decoration.

## 7. Structure: distinct chapters, not one continuous world

Distinct sections/chapters (arrival, trust, services, team, contact), each landing on its own
flat ground with a hard cut between grounds, not a single continuous camera flight. The
persistent left rail is the one continuous element and is deliberately chrome, not content: it
never becomes the thing being read.

## 8. Assets available

**Update (same day, after client review):** the client explicitly authorized using the real
photos in `landing_page/company_images/` and `landing_page/staff/`, taking responsibility for
obtaining consent for whichever images were actually used ("we will get the sign permission
depending on the images you decide to use"). The page now uses:
- The real logo (`brand_guidelines/logo.png`, transparent PNG) in the nav bar, replacing the
  earlier CSS sun-mark placeholder.
- 8 selected `company_images/` photos (outings, walks, café visits) in the left memory-rail,
  widened from 6.5rem to 17rem so they read as actual photos rather than a thin decorative
  strip.
- `company_images/WhatsApp Image 2026-09-11 at 14.50.26.jpeg` (a staff member with a client) as
  the trust section's figure, replacing the generated entry-door still.
- All 8 `staff/` photos in a new self-animating right-drifting marquee under "Menschen, die zu
  Ihnen kommen", replacing the two named avatar cards (Petra Jung / Carmen Hans are now named in
  plain text only, not tied to a specific photo, since no photo of either of them specifically
  was confirmed).

The two kie.ai generated stills (`assets/hero.jpg`, `assets/entry.jpg`) remain in use for the
hero background only, which the client did not ask to change.

### Original asset notes (pre-update, kept for history)

- Logo: `pflegedienst_gui/brand_guidelines/logo.png` (house/sun/bed mark, strong red #E2231A +
  gold #FFD400, bold rounded/slightly-italic display face). Colours softened per direction:
  muted terracotta and warm honey, not the saturated originals.
  Content: `pflegedienst_gui/landing_page/content-reference.md` (facts/copy, reused, not
  invented).
- Real photos in `landing_page/company_images/` and `/staff/`: **not used**. They contain
  unconsented identifiable clients; the user has not yet supplied a verified staff-only list.
- Generated imagery: two kie.ai stills (`seedream/5-pro`), one style preamble, both inspected
  before use:
  - `out/01-hero-bg.png` — sunlit Saxon living-room interior (16:9), hero background plane.
  - `out/02-entry.png` — warm front-entrance scene with a cane and flowers (3:4), used in the
    trust chapter and as one memory-strip frame.
  **Budget constraint, disclosed to the user and accepted by them mid-build**: the kie.ai
  account had 38 credits; each still cost ~14, leaving 10 after two stills, not enough for the
  originally planned 6 to 8 asset set (layered hero compositing, five to six distinct rail
  images). Per the user's explicit choice ("stretch the budget: 1 hero + CSS-only depth"), the
  hero's dimensional layering is built from **one photographic plane plus CSS-only atmosphere**
  (a soft light-bloom foreground layer, a vignette, drawn in CSS, not generated), and the
  memory-strip reuses the two real generated stills under distinct duotone/crop treatments
  rather than five to six unique generations. No fabricated stock photography or placeholder
  people were used. Team members are named per `content-reference.md` but **not** shown with
  any photo (real or generated), since inventing an AI face for a real named person
  (Petra Jung, Carmen Hans) would misrepresent them.

## Grammar note (see build report for full fingerprint/device reasoning)

Adapted **chaptered editorial**: hard cuts between named chapters, no continuous drift, no
sequence chrome. Two deliberate deviations from the canonical form, disclosed here rather than
silently: (1) the hero chapter carries a full photographic scene rather than a text-only title
page, because the client's explicit brief is a warm image-led hero; (2) the close uses a small
magnetic CTA rather than a plain running-text link, kept restrained (no spotlight sweep) to stay
inside the "professional and warm" range rather than filmic-default polish.

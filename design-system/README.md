# ESSENCE design system (v0.2)

The homepage's existing components, restructured to follow vercel.com's layout
system. Only the hero keeps the ember look as brand colour. Everything else is neutral
grey, and the structure does the work.

- `design-system/index.html`: live preview of every component, using real copy,
  numbers and screenshots. Open it with `open design-system/index.html`, or at
  `/design-system/` on `npm run dev`. The button in the bottom-right hides the orange
  component labels.
- `design-system/ember.css`: tokens and components, namespaced `.ds-*` / `--ds-*`.

Nothing here is wired into `index.html` or `styles.css` yet.

---

## 1. What changed from v0.1, and why

v0.1 read as AI-generated. The tells were: uppercase eyebrows above every heading,
numbered sections (`01 — Results`), a serif italic word in every headline, a lede under
every heading, warm "paper" backgrounds, and every section being a rounded card with a
soft shadow.

Vercel's homepage uses none of those. It works like this:

1. **A heading stands alone.** It has no label above it and no paragraph under it. It
   spans 8 of 12 columns, is set at 600 weight with tight tracking, and wraps at about
   18 characters.
2. **Proof comes as a two-tone sentence.** The fact is in full black and the context is
   in grey: "**Notion powers millions** of agent conversations daily on Vercel."
3. **Proof rows sit on a 12-column grid.** The heading spans 8 columns, a big visual
   sits under it, and a 3-column side column holds the proof sentence and a short list.
   Rows alternate left and right.
4. **Image tiles have their caption in the bottom-left corner,** and the tiles form a
   7 + 5 column bento.
5. **The gaps between sections are huge,** 160–208px, so each idea gets its own screen.
6. **Neutral greys.** There's no accent colour outside the hero.

---

## 2. Rules

- **Never use** eyebrows, section numbers, all-caps labels, accent or serif fonts in
  headings, or a lede paragraph under a section heading.
- Use **one font** (Plus Jakarta Sans): 600 for headings and 500/400 for everything
  else.
- **Headings in sentence case,** with no full stop at the end.
- **Supporting copy goes in the two-tone sentence,** not in a paragraph.
- **Make the content the visual.** The dashboard screenshots *are* the imagery, laid out
  in a large frame.
- **Cards only where something is clickable or self-contained** (story tiles, the
  pricing table). Sections themselves are never boxed.
- **Two buttons maximum:** black primary and white secondary, both pills. On the dark
  hero the primary is white.
- **One CTA label:** "Apply to partner with us". Tier buttons name the tier.

---

## 3. Tokens

| Group | Values |
|---|---|
| Neutrals | page `#fafafa`, surface `#fff`, well `#f2f2f2`, text `#171717`, text-2 `#5c5c5c`, text-3 `#8f8f8f` (decorative only), border `rgba(0,0,0,.08)` |
| Hero only | ink `#0c0a12` → ember `#5c1d10` / `#9a3412` / `#f97316`, plus grain. Ember appears elsewhere only as the "Recommended" badge and focus rings. |
| Type | h1 40–76px, h2 32–56px (line-height 1, −0.045em), h3 20–24px, copy 16px, small 14px |
| Grid | 1080px page, 12 columns, 20px gutter, 20–32px margins. A single column below 960px. |
| Spacing | section gap 120–208px. Case rows 96–192px apart. Heading to content 80px. |
| Shape | radius 6 (screenshots), 12 (tiles, wells, table), pill (buttons). Borders are drawn as 1px shadows. |

---

## 4. Components (current → new)

| Current | New | Structure |
|---|---|---|
| `.hero` | `.ds-hero` | Ember backdrop kept. Centred 640px column with the H1 (second line in the ember gradient, same font), one line of copy, two equal pill buttons, and the partner badges small underneath. |
| `.client-logos` (box with a paragraph) | `.ds-marquee` inside the hero | Full-width row of white logos at the bottom of the hero. No box, no caption. |
| `.stats-row` (two stat cards) | `.ds-statement--xl` | One large two-tone sentence: "**$4.9M generated for our partners.** Retention now drives 30.6% of their revenue…" |
| `.client-results` carousel | `.ds-case` rows | Three rows, one per case, alternating sides. Heading (the result), a well with before/after dashboards layered and tagged, and a side column with the two-tone proof sentence and a "Results" list. No carousel, so every case is visible. |
| `.testimonials` quote cards + video cards | `.ds-tile` bento | Four tiles at 7 + 5 / 5 + 7 columns. Video tiles use the YouTube still with the quote and name bottom-left. They load the player on click (one iframe instead of three on page load). Linear Bar gets a metric tile (20% → 33%). No stars. |
| `.service-tiers` cards | `.ds-plans` | One bordered table split by hairlines into three columns: name, one line, button, then a check list. Scale has the "Recommended" badge and the only black button. |
| `.cta-section` + `.faq-section` | `.ds-faq`, then `.ds-close` | FAQ comes first, then the page ends on a centred heading and two buttons with nothing around them, as Vercel does. |
| `.site-footer` pill | `.ds-footer` | Top border, then the logo plus three link columns. |

Placeholder copy written for the preview: the hero line under the H1, the case headings
for cases 2 and 3 (rewritten), "Founders who made retention a real channel", "Questions
brands ask before they start", and the case list items. The numbers all come from the
current page, its commented-out markup or the screenshot alt text.

---

## 5. Migrating (once the other work on `index.html` is done)

1. Link `design-system/ember.css` after `styles.css`, or copy its tokens into
   `styles.css`.
2. Migrate in this order, one at a time: hero + marquee → statement → case rows →
   story tiles → pricing table → FAQ + closing CTA → footer.
3. For each one, swap the markup to the `.ds-*` classes, then delete the old selectors
   from every layer of `styles.css`. Today the same selectors are overridden 2–4 times
   across the base, "Design System", "Flair", "Mobile Refinement" and hero layers.
4. Delete `.eyebrow` / `.testimonials__eyebrow` and the emerald colours outright.
5. Keep the behaviour hooks: `data-ph-cta*` attributes and the header's `is-collapsed` /
   `is-on-dark` logic. The `data-results-*` carousel JS is no longer needed once the case
   rows replace it.

`/design-system/` deploys with the site but is unlinked and set to `noindex`. Delete it
or exclude it before launch if it shouldn't be reachable.

---

## Direction B: Night (`b/index.html`, `b/night.css`)

A second direction with the same content, for comparison. Reference: linear.app, resend.com, raycast.com. Switch between A and B with the pill at the bottom left of either preview.

- **Surface:** one near-black page (`#08070a`) with hairline dividers (`rgba(255,255,255,.08)`) in place of cards.
- **Ember as light only:** a glow falling from the top of the hero, a lit edge on the recommended plan, and the live hero's gradient rising from the bottom of the closing section. No orange text or orange buttons.
- **Type:** Inter at 500 weight with tight tracking. Headlines fade from white to grey. Section headings are two-tone: the claim in white, the context in grey.
- **New patterns versus A:**
  - The hero shows a product window (a real Klaviyo result, tilted back and fading out).
  - A static logo wall flattened to white replaces the marquee.
  - A stat strip divided by hairlines.
  - One tabbed case viewer replaces three alternating rows.
  - The testimonials are one featured quote, then three videos with captions underneath, then a row of three quotes.
  - Plans are separate cards, and only the recommended one is lit.
  - The FAQ uses plus/minus toggles.
  - The closing section is a horizon.
- **New copy to approve:**
  - "Real accounts, real numbers. Straight from Klaviyo."
  - "Retention now drives a third of their revenue."
  - "Every plan is done for you."
  - "Tell us about your store. If we're a fit, your first flows go live within two weeks."
  - The stat "7–14 days from kickoff", which comes from the FAQ answer.

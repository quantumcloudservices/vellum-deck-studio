# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite + Tailwind CSS (modular, interactive local web app; client-side state persisted to `localStorage`, live Scryfall card search/image fetching with full pre-seeded offline fallback dataset).

## Users

Magic: The Gathering players managing a personal physical collection, binders, wishlists, and multiple constructed decks across Commander (EDH), Modern, Standard, and Pioneer formats.

## Product Purpose

A modern, minimalist personal MTG vault and deck studio where players can catalog their cards with foil/condition tracking, monitor collection value and set completion, build and analyze decks with live mana curves and legality checks, goldfish/playtest opening hands, and calculate missing cards and checkout estimates.

## Positioning

Combines gallery-grade archival minimalism (where MTG card art is the hero) with deep deckbuilding precision—seamlessly connecting what you own, what each deck needs, and what's left on your buy list in a single calm workspace.

## Operating Context

Used on desktop and tablet at home while sorting binders, brewing new Commander or 60-card lists, goldfishing opening hands before Friday Night Magic, and pricing missing singles before placing an order.

## Capabilities and Constraints

- Multiple dedicated views: Overview/Dashboard, Collection & Binders (with foil/condition/set completion/CSV export), Deck Library & Interactive Deckbuilder (Commander 100-card + 60-card formats, mana curve, color distribution, type breakdown, legality check), Playtest / Goldfish Hand Simulator (shuffle, draw 7, mulligan, draw turn, play lands/track mana, tap/untap), and Wishlist & Missing-Cards Checkout Calculator (per-deck missing diff, lowest price source comparison, cart summary, CSV/buylist export).
- Real MTG card art & metadata loaded via the public Scryfall API (`api.scryfall.com`) with curated fallback card data and clean typographic/SVG fallback artwork if offline or rate-limited.
- All edits (adding cards to collection, creating/editing decks, toggling foil, adjusting wishlist quantities) persist in `localStorage`.
- Illustrative market values, historical price trends, and store vendor prices are clearly labeled as illustrative/sample or Scryfall market snapshot data.

## Brand Commitments

- Name: **Vellum** (**Vellum Deck Studio**)
- Aesthetic constraints from user: modern, minimalist, super attractive.

## Evidence on Hand

- Live Scryfall API for real card names, mana costs, type lines, oracle text, legalities, market USD prices, and card art crops/images.
- Curated starter collection & 3 complete/partial sample decks (Commander, Modern, Standard) pre-seeded for immediate visual inspection.

## Product Principles

1. **Card art leads.** Neutral, calm archival surfaces let richly illustrated Magic cards stand out without competing neon chrome.
2. **Every view answers one real question.** Overview = portfolio health; Collection = what I own; Decks = how it plays; Playtest = does it curve; Buy List = what I still need.
3. **Zero dead controls.** Search, filters, adding/removing cards, foil/condition edits, deck legality checks, CSV export, and goldfish hands all work locally right away.
4. **Honest precision.** Tabular numerals for prices, quantities, mana values, and set completion; clearly distinguish owned vs. missing vs. proxied copies.

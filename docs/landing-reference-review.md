# Open Books landing page reference review

13 December 2026 · Public pages inspected with REA MCP in an isolated Chrome session.

## Positioning

**Turn your financial statements into verifiable data.**

A number can be read correctly and still land in the wrong column. The page should let a reader answer three questions. Where did the value come from? Did it stay in the right place? Does the arithmetic hold?

The audience includes people reviewing documents and developers building data pipelines. Start with the shared need. Introduce role-specific tasks later. Arithmetic can flag a discrepancy, but two errors can cancel out. A matching total alone cannot prove every row was mapped correctly.

## Observed page structure

| Page | DOM nodes | Video elements | Astro islands |
| --- | ---: | ---: | ---: |
| [Interfaze](https://interfaze.ai/) | 3022 | 0 | 0 |
| [Parse](https://reducto.ai/parse) | 1238 | 1 | 2 |
| [Extract](https://reducto.ai/extract) | 1297 | 1 | 2 |
| [Split](https://reducto.ai/split) | 1276 | 1 | 2 |
| [Classify](https://reducto.ai/classify) | 1218 | 1 | 2 |
| [Finance](https://reducto.ai/industries/finance) | 1523 | 6 | 2 |

These counts describe the captured DOM, including hidden elements. They do not measure performance or prove that a video played. REA inspected the DOM, accessibility tree and loaded resource names. No sign-in, upload, service calls on behalf of a user, or private backend inspection was needed.

Interfaze loaded Next.js assets. The landing page offers a task selector, model choice, prompt, file input, examples and a Run action. The technical sections add SDK options, benchmark comparisons, field locations, deployment choices and FAQs. The useful sequence for Open Books is to make a sample runnable before asking someone to read the technical details.

The Reducto product pages loaded shared Astro assets, including a product SEO module. Each page narrows its promise to one task, gives a visual example, explains the steps, answers task-specific questions and provides separate paths to documentation and a trial. The finance page has a different structure, with customer evidence, workflow problems, use cases and guides. These are observations of public pages, not conclusions about implementation behind the APIs.

## Product mapping

| Reference | What the page explains | Open Books equivalent | Boundary |
| --- | --- | --- | --- |
| Interfaze | Pick a task, supply a sample, run it | Four tabs, one input area, one Run action, results below | No decorative model selector |
| Parse | Recover structure from a document | Show dates, descriptions and values as rows | Describe supported layouts only |
| Extract | Return fields with evidence | Trace a field back to the page or row | Avoid promising an arbitrary user-defined schema |
| Split | Find document section boundaries | Choose how many extracted rows to group together | Row grouping differs from semantic PDF splitting |
| Classify | Route a document by category | Identify the detected format, type and layout | Avoid implying automatic downstream routing |
| Finance | Connect workflow problems to real documents | Show a shifted column, a transposed digit and a source check | Keep currency and profession out of the core proposition |

## Acceptance checks

- Keep the headline exact across screen sizes. Make the sample usable without supplying a private file.
- With the same result loaded, change tabs and inspect the output each one promises.
- Swap digits and verify the arithmetic fails. Restore the original value and verify the result recovers.
- Show what source references can establish when the totals happen to agree.
- Preserve the actual source units in parsed records. Keep illustrative copy independent of any currency.
- Keep visible FAQs and structured answers synchronized. Check metadata, keyboard navigation, mobile overflow and reduced motion.


## Motion observations

These are markup and CSS observations, not playback guarantees. Interfaze exposes 160 ms control transitions and SVG transitions at 240/380 ms with `cubic-bezier(.22,1,.36,1)`. Captured Reducto product pages each contain one autoplay, muted, inline video loop; its finance page contains six video nodes with mixed autoplay attributes. Shared CSS includes hover and `prefers-reduced-motion` rules. Open Books uses 160 ms control transitions and 320 ms highlights; its source trace starts in view and the final check stays visible.

# Open Books · Paper Sky

Open Books checks the figures in financial records. Give the reader a clear path from a figure to the row it came from. Use the pixel landscape when welcoming someone into the product. Once a document is open, give the space to the document.

## Visual identity

Use the Open Books by Lumeo lockup in navigation. Keep the Lumeo mark at 22–26 px high. The large lowercase wordmark is a separate interactive illustration. Use the supplied nine-letter grid in [pixel-memory.ts](components/paper/pixel-memory.ts) at a 252 × 45 aspect ratio. Geist Pixel is the heading face. It does not reproduce the custom wordmark.

On the homepage, [backwater palms](components/paper/backwaters.tsx) frame the wordmark with a low shoreline and broken reflections. On phones, the shoreline sits below the lettering. Account pages retain the mountain horizon. The canvas is decorative and ignores pointer events. Keep the still SVG visible until the interactive canvas is ready. Preserve pointer, keyboard, touch and reduced-motion handling.

## Palette

Light is the initial theme. Respect the saved choice in `openbooks-theme` across page transitions. Read the active values from [theme-tokens.css](app/brand/theme-tokens.css). The marketing wrapper in [site.css](app/styles/site.css) also defines local equivalents.

| Role | Light | Dark |
| --- | --- | --- |
| Page | #F7F9F6 | #0B0F08 |
| Input or document | #FFFFFF | #1E2820 |
| Secondary surface | #EEF2ED | #2D3F31 |
| Primary text | #0B0F08 | #EEF0F3 |
| Action and verified result | #0E6A47 | #ADE6C4 |
| Secondary accent | #6E4FA6 | #AD8FD5 |
| Discrepancy | #C0574F | #E6ADAD |

Use #52605A for supporting text in light mode. Use #DBE2DA for marketing rules and #E2E8E1 for workspace rules. Reserve pale mint #ADE6C4 and pale plum #AD8FD5 for illustration on the light background. Pair result colors with plain-language verdicts. Keep errors readable at text contrast.

## Typography and rhythm

- Set page titles in self-hosted [Geist Pixel](public/fonts/geist-pixel) at weight 400, line height 1.12 and tracking −0.025em. Public titles scale from 36 to 64 px. The workspace heading scales from 29 to 50 px.
- Use Inter for prose, navigation, buttons and section titles. Body copy is 16–18 px with a line height near 1.55. Use 14 px for quiet navigation and at least 16 px for editable text on phones.
- Use Geist Mono and tabular numerals for amounts, technical identifiers and code. Right-align figures within a column. Preserve the printed precision of each amount.
- Use a 48 px navigation row and a single pixel rule. The reading column is 704 px wide. The statement demo has up to 880 px. Keep 20 px side gutters on narrow marketing pages.
- Separate sections with space and fine rules. Use square controls or 2 px corners, a visible focus outline and one clear primary action.

## Page patterns

| Surface | Treatment |
| --- | --- |
| Home | Interactive wordmark, landscape, short introduction, all-time npm downloads alongside seven-day charts, working statement demo, then expandable technical material. |
| About, Benchmark, Tools, Get started, Agent kit, Balance calculator, Contact | Ruled navigation, a short pixel heading, a sentence of context and the relevant action or tool. |
| Documentation | Keep Fumadocs search, sidebar and table of contents. Use the pixel face only for the article title. |
| Sign-in and sign-up | Account header, quiet horizon and a 400 px form. Keep the password toggle, inline validation and alternate account link. |
| Workspace | A 288 px history rail becomes a drawer at 900 px. Use a two-tone pixel heading and paired file and sample actions in the empty view. Keep the large wordmark and landscape off this screen. Preserve the composer, samples, file limits and verification parameters. |
| Document review | Give the source, arithmetic and verdict priority. Keep controls reachable when a table scrolls. Show the reason for any refused output. The striped agent mark ripples during processing and gently pulses on the latest settled response. Older results and reduced-motion views stay still. |
| API settings | Use the account header, a direct Workspace link, a 704 px reading column and clear sections for usage, keys and connection checks. |
| Missing page | Provide a route home and documentation access. |
| Social card | Use the same static pixel paths on paper at 1200 × 630 px. The app launch background uses the light page color. |

## Implementation and review

Shared styles live in [paper.css](app/styles/paper.css). The [account header](components/paper/account-header.tsx), [wordmark](components/paper/paper-sky.tsx) and [ridgeline](components/paper/ridgeline.tsx) are reusable React components.

Check mobile at 320 and 390 px, the history drawer at 900 px and desktop at 1440 px. Verify keyboard focus, saved theme, reduced motion, long filenames and narrow tables. Test sample success and refusal with synthetic statements. Check protected screens with a test account or isolated component fixtures. Keep authentication in place.

# AI Loadout

![AI Loadout - equip Claude Code with the right plug-ins for the mission](assets/hero.webp)

**Gear up Claude Code for the work you actually do.**

Out of the box your AI is a generalist, and you are the one left wiring up tools, repeating the same prompts, and grinding through work a specialist should own.

AI Loadout is the armoury. A growing set of advanced marketing, sales, and automation plug-ins for [Claude Code](https://www.anthropic.com/claude-code) by Julian Dickie, each one built for real work, not demos. Copywriting, email sequences, social content, AI creative, Google Workspace, SEO, ads, and commerce, all driven by natural-language conversation.

Pick the mission. Equip the plug-ins it needs. Ship like you brought a team of specialists.

## What's here

This is a marketplace catalog repo. The actual plugins live in their own repos and are referenced via `marketplace.json`. Adding this one marketplace gives you all of them.

![The AI Loadout kit](assets/kit.webp)

| Plugin | Description |
|---|---|
| [ac-builder](https://github.com/juliandickie/ac-builder) | Build ActiveCampaign email sequences from markdown via MJML. Rendering, validation, V1 campaign creation, V3 click-action wiring, theme-driven multi-brand workflows. |
| [linkedin-post-studio](https://github.com/juliandickie/linkedin-post-studio) | Profile-driven LinkedIn content - posts, carousels, hooks, polls, video scripts, newsletters, calendars, repurposing. |
| [creators-studio](https://github.com/juliandickie/creators-studio) | AI image, video, audio and transcript Creative Director powered by Gemini Nano Banana, Kling v3, VEO 3.1, ElevenLabs and Lyria. Also makes music and sound effects, transcribes, and watches any video file or link. |
| [scribe](https://github.com/juliandickie/scribe-plugin) | Google Workspace orchestration - Gmail, Calendar, Drive, Docs, Sheets, Slides, Contacts, Tasks, Forms, Chat. 14 cross-service workflow commands plus 10 service skills. |
| [spiffy](https://github.com/juliandickie/spiffy-plugin) | Talk to the Spiffy checkout platform - customer lookup, MRR, affiliate, and churn reports, customer notes, one-off promo codes. Works with any Spiffy account. |
| [clickup](https://github.com/juliandickie/clickup-plugin) | Talk to ClickUp - token-disciplined task access, gated single and bulk writes, and a large-job batch runner with deeper API coverage than the stock connector. Works with any ClickUp workspace. |
| [vimeo](https://github.com/juliandickie/vimeo-plugin) | Push Descript exports from Google Drive into your Vimeo library - multi-language captions and subtitles, title and description sync, new-video uploads with folder placement, and a gated source-file replace. Driven by a Google Sheet manifest read through the Scribe plugin. Token via config field, 1Password secret reference, or config file. |
| [descript](https://github.com/juliandickie/descript-plugin) | Full programmatic access to the Descript API - import media, Underlord AI agent edits, caption translation with creation-time language mapping (regional variants supported), free synchronous transcript export in six formats, live model catalog, publish compositions, inspect jobs, and run bulk video pipelines. Node CLI wrapped by skills and an optional MCP shim. Supply your own Descript API token. |
| [stripe](https://github.com/juliandickie/stripe-plugin) | Full multi-account Stripe API access - every endpoint the pinned stripe-node SDK exposes, standalone keys and Stripe Connect. Binary-enforced read, mutating, and destructive safety tier with live-mode arming, read-only multi-account fan-out, and the bundled Stripe CLI for webhooks. Replaces the single-account MCP connector. Supply your own Stripe keys. |
| [epub-for-agents](https://github.com/juliandickie/epub-for-agents) | Convert EPUBs to YAML-headed Markdown with per-chapter byte and line offsets so agents read books token-efficiently. Independent wrapper around prime-radiant-inc/books-for-bots. Requires the Rust toolchain (cargo). |
| [wp-index](https://github.com/juliandickie/wp-index) | Extract and index any WordPress site via its REST API - per-item Markdown, CSV, a JSON archive, and a Claude knowledge-base file. Standard-library Python, zero install, any post type via a flag. Supply your own site URL and optional Application Password. |
| [impeccable](https://github.com/pbakaus/impeccable) | Design fluency for frontend development - one skill with 23 commands (/impeccable polish, audit, critique, distill, animate, and more), a PRODUCT.md and DESIGN.md context flow, and curated anti-pattern knowledge from 60 deterministic detector rules. Third-party by Paul Bakaus; installing from the repo gives the skill form without hooks - the detector CLI, hooks, and browser extension live upstream at impeccable.style. |
| [no-ai-slop](https://github.com/juliandickie/no-ai-slop) | Remove 20+ patterns of AI slop from writing without flattening the writer's voice - binary contrasts, throat-clearing openers, colon reveals, importance puffery, weasel attribution, and more - or detect slop without rewriting. Fork of petergyang/no-ai-slop packaged as a Claude Code plugin, tracking upstream. |
| [power-design](https://github.com/juliandickie/power-design) | Decks and websites that do not look AI-made - Brand DNA (live URL extraction via Firecrawl or 72+ pre-built brand systems) combined with 20 research-backed slide rules and 20 web rules, each with numeric thresholds. Fork of ItsssssJack/power-design packaged as a Claude Code plugin, tracking upstream. |
| [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | UI/UX design intelligence - searchable offline database of 84 UI styles, 192 colour palettes, 74 font pairings, 25 chart types, and UX guidelines across 22 stacks, plus companion skills for brand, design systems, slides, banner design, and UI styling. Third-party by Next Level Builder. |
| [google-ads-playbook](https://github.com/juliandickie/google-ads-playbook) | Audit and rebuild a Google Ads account with the $100M GADs playbook. Read-only scripts compute leakage, misallocation, feed scores, and the 7/14/30-day scaling gate; skills orchestrate; Google's official MCP answers live questions. |
| [modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) | Modern web platform guidance for coding agents from the Chrome and Edge teams - 132 use-case guides across CSS, forms, performance, UI behaviours, visual design, accessibility, passkeys and security, built-in AI and WebMCP, each with Baseline browser-support data and a fallback, plus a Chrome extensions skill. Third-party by Google Chrome. Retrieves guides through the modern-web-guidance npm CLI at runtime; set DISABLE_TELEMETRY=1 to opt out of Google usage telemetry. |
| [youtube](https://github.com/juliandickie/youtube-plugin) | Read YouTube through the official Data API for research and channel work. Comments with replies fully resolved, most-discussed sweeps across any channel including competitors, metadata, transcripts, and voice-of-customer export shaped for an Ultimate Message Map, routed per client. CLI plus MCP tools over one core, with a local quota ledger. |
| [reddit](https://github.com/juliandickie/reddit-plugin) | Read Reddit through the official Data API for research and voice-of-customer mining. Search, full comment trees, subreddit browsing, account history, and export shaped for an Ultimate Message Map. CLI only, so nothing loads into context until a command runs. Needs your own Reddit API credentials. |
| [heyzine](https://github.com/juliandickie/heyzine-plugin) | Publish PDFs as Heyzine flipbooks and carry them to lead magnet share kits, LearnDash course material, bookshelves and access lists. A heyzine CLI (REST, JSON, unattended) plus an MCP bridge to Heyzine's hosted server, one key resolver (config field, config file, 1Password reference, or OAuth), and the publish register kept inside Heyzine as tags and a private note. |
| [rocket-net](https://github.com/juliandickie/rocket-net-plugin) | Manage Rocket.net WordPress hosting - site lifecycle, staging and deploys, WP-CLI passthrough, backups, cache, domains and SSL, users, plugins and themes, reporting and WAF. Rocket.net's hosted MCP bundled for conversational work, plus a zero-dependency Python CLI covering all 198 API operations with async task polling for scripted and bulk work. 12 skills and 5 commands, --yes guard on every destructive op. |
| [short-io](https://github.com/juliandickie/short-io-plugin) | Short.io link management under your own API key. An MCP bridge to Short.io's hosted server (14 tools) with one key resolver (config field, SHORT_IO_API_KEY, config file, or 1Password reference), plus a short-io CLI for full enumeration to the true total, destination checks that expose silent fallbacks, deduped bulk create from CSV with a dry run, and delete with read-back. Named accounts in the config file keep each link in the right account, by session folder for the MCP tools and by domain owner for the CLI. |
| [slide-handouts](https://github.com/juliandickie/slide-handouts-plugin) | Turn slides into bigger, easier-to-read printable handouts with room for notes. Reads PowerPoint and Keynote handout PDFs and decks saved one slide per page, with 1 to 6 slides per page, solid or dotted lines, a dot grid, blank space or a typeable box beside or under each slide, and a saved usual layout. |
| [views-to-visits](https://github.com/juliandickie/views-to-visits) | Short videos that turn people who watch into people who book. Plans, writes and checks talking-to-camera videos for professionals and service businesses. Builds a brief once, matches each video to how ready the viewer is, scores the script on a drawing and writes the filming brief, with AHPRA checks for Australian health practitioners and Queensland checks for real estate agents. |
| [nextsmartship](https://github.com/juliandickie/nextsmartship-plugin) | Ship orders through NextSmartShip by asking Claude. Give it a CSV of addresses, see what each parcel will cost, approve the total and get the tracking numbers back. Checks for duplicates and price rises before anything ships, every change is a dry run until you say yes, and it reaches every NextSmartShip Open API endpoint. Works with several accounts. |
| [justcall](https://github.com/juliandickie/justcall-plugin) | Run your JustCall phone system by asking Claude. See who called or texted and is still waiting for a reply, save a call with its recording and transcript, report on what the team did this month, and load leads into a dialer campaign without anyone on your do-not-call lists. Every send, change or delete shows a preview until you say yes, and it reaches every JustCall API endpoint. Works with several accounts. |
| [caveman](https://github.com/JuliusBrussee/caveman) | Ultra-compressed communication mode for coding agents - cuts filler and shortens prose while keeping technical terms, code, commands and exact errors intact, to save output tokens. Installs SessionStart and prompt-tracking hooks. Third-party by Julius Brussee. Mixed licence - MIT for the repository, Business Source License 1.1 for the engine-linked directories (proxy, rewriter and similar), see the repo's LICENSING.md. |
| [ponytail](https://github.com/DietrichGebert/ponytail) | Lazy senior dev mode - pushes the agent to the simplest, shortest solution that works: YAGNI, standard library first, no unrequested abstractions, one line over fifty. Installs session hooks. Third-party by Dietrich Gebert. |
| [agent-skills](https://github.com/addyosmani/agent-skills) | Production-grade engineering skills for AI coding agents covering the full software development lifecycle - spec, plan, build, test, review and ship - with slash commands. Third-party by Addy Osmani. |
| [understand-anything](https://github.com/Egonex-AI/Understand-Anything) | Turn any codebase into an interactive knowledge graph you can explore, search and query - LLM-powered analysis with guided tours, an architecture dashboard and deep-dive explanations for onboarding. Third-party by Egonex. |
| [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode) | Multi-agent orchestration system for Claude Code Third-party plugin by Yeachan Heo. |
| [icons](https://github.com/FortAwesome/fontawesome-agent-tools) | Integrate Font Awesome's icons into your project. Third-party plugin by The Font Awesome Team. |
| [obsidian](https://github.com/kepano/obsidian-skills) | Create and edit Obsidian vault files including Markdown, Bases, and Canvas. Use when working with .md, .base, or .canvas files in an Obsidian vault. |
| [anti-slop](https://github.com/AgriciDaniel/anti-slop) | Detect and repair AI slop in prose, code, documentation, commits and agent output. Reports defects, never authorship. Runs deterministic scanners for vendor residue... |
| [typesafe](https://github.com/typesafe-ai/skills) | Agent skills for building with the TypeSafe System One API. Third-party plugin by TypeSafe AI. |
| [brag](https://github.com/latent-spaces/brag) | Turn the current project into a short, polished, shareable launch video using HyperFrames. Third-party plugin by Shunit Haviv Hakimi. |
| [cloudflare](https://github.com/cloudflare/skills) | Build, test, and deploy applications on Cloudflare with platform guidance Skills and the Cloudflare MCP server. Third-party plugin by Cloudflare. |

## Install

In Claude Code, add the marketplace:

```
/plugin marketplace add juliandickie/ai-loadout
```

Then install any plugin from it:

```
/plugin install <plugin-name>@loadout
```

For example:

```
/plugin install scribe@loadout
```

```
/plugin install spiffy@loadout
```

Each plugin has its own setup (some need OAuth or an API key). Follow the install prompts or the plugin's own README.

![Gear up and ship the mission](assets/command.webp)

## Author

Julian Dickie - [github.com/juliandickie](https://github.com/juliandickie)

## License

This catalog (the marketplace.json and README) is MIT licensed. Each plugin has its own license; see the individual plugin repos.

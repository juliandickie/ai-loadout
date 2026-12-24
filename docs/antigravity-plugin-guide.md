# Antigravity plugin compliance guide for Claude Code

Point Claude Code at this file whenever you build or update a plugin repository that must work natively in both Claude Code and Google Antigravity from one repository.

## Authoritative live references

Fetch these raw Markdown docs or JSON schemas directly when checking newer Antigravity features:

- Build plugins (manifest schema, MCP, hooks, subagents, multi-tool repos): `https://antigravity.google/docs/build-plugins.md`
- Plugins overview and CLI commands: `https://antigravity.google/docs/plugins.md`
- Lifecycle hooks contract: `https://antigravity.google/docs/hooks.md`
- MCP server schema: `https://antigravity.google/docs/mcp.md`
- Skills contract: `https://antigravity.google/docs/skills.md`
- Rules contract: `https://antigravity.google/docs/rules.md`
- Subagents contract: `https://antigravity.google/docs/subagents.md`
- Full Antigravity docs index: `https://antigravity.google/llms.txt`
- Official native manifest JSON schema: `https://antigravity.google/schemas/v1/plugin.json`
- Portable Agent Plugins 1.1.0 schemas (optional cross-client spec): `https://agent-plugins.org/schemas/1.1.0/plugin.schema.json`, `https://agent-plugins.org/schemas/1.1.0/mcp.schema.json`, `https://agent-plugins.org/schemas/1.1.0/hooks.schema.json`

## Dual-harness repository layout

Keep both harnesses in the same repository. Both load `skills/` from the same folder, while their manifest, hook, and MCP files use separate paths.

```text
<repo-root>/
├── .claude-plugin/
│   └── plugin.json           # Claude Code manifest
├── .antigravity-plugin/
│   └── plugin.json           # Antigravity manifest (takes precedence over root plugin.json)
├── skills/                   # Shared by both Claude Code and Antigravity
│   └── <skill-name>/
│       ├── SKILL.md
│       ├── scripts/          # Executable 0755 helper scripts
│       └── references/       # On-demand reference docs
├── assets/
│   └── logo.svg              # 1:1 square icon (>= 128x128), ~10% margin, light/dark legible
├── hooks/
│   ├── hooks.json            # Claude Code hooks
│   └── lib/                  # Shared hook logic called by both harnesses
├── hooks.json                # Antigravity native hooks (must sit at plugin root)
├── .mcp.json                 # Claude Code MCP config
├── mcp_config.json           # Antigravity MCP config
├── rules/
│   └── AGENTS.md             # Optional always-on Antigravity rule
└── agents/                   # Caution: both harnesses scan this folder (see Subagents)
```

Adding `.antigravity-plugin/plugin.json` switches Antigravity into native plugin mode and turns off automatic Claude Code extension conversion (converting `commands/*.md` and staging `hooks/hooks.json`). Only add `.antigravity-plugin/plugin.json` once `skills/` and any required `mcp_config.json` or root `hooks.json` are in place.

## Manifest file (`.antigravity-plugin/plugin.json`)

The official schema sets `"additionalProperties": false`. Never add unknown top-level keys (such as `hooks`, `userConfig`, `types`, or `category` if using strict v1 schema validation).

```json
{
  "$schema": "https://antigravity.google/schemas/v1/plugin.json",
  "name": "my-plugin",
  "displayName": "My Plugin",
  "version": "1.0.0",
  "description": "Concise one or two sentence summary of what this plugin does and when to use it.",
  "logo": "assets/logo.svg",
  "suggestedPrompts": [
    "First starter prompt",
    "Second starter prompt",
    "Third starter prompt"
  ],
  "author": {
    "name": "Julian Dickie",
    "url": "https://github.com/juliandickie"
  },
  "homepage": "https://github.com/juliandickie/my-plugin",
  "repository": "https://github.com/juliandickie/my-plugin",
  "license": "MIT",
  "keywords": ["keyword-one", "keyword-two"]
}
```

Allowed top-level properties in `https://antigravity.google/schemas/v1/plugin.json`:

- `name` (string, required): lowercase kebab-case `^[a-z0-9]+(-[a-z0-9]+)*$`. Unique globally across all installed plugins.
- `displayName` (string): human-readable title. Do not prefix with `Antigravity`, `Gemini`, `Claude`, or `Cursor`.
- `description` (string): 1 to 2 sentences (120 to 160 characters recommended).
- `version` (string): semantic version (`MAJOR.MINOR.PATCH`). Required by strict validation and marketplace checks.
- `logo` (string): relative path inside the plugin ending in `.svg`, `.png`, `.jpg`, `.jpeg`, or `.webp`. Never use a URL or absolute path.
- `suggestedPrompts` (string[]): at most 3 non-empty starter prompts.
- `skills` (string or string[]): optional extra skill directories relative to plugin root. Omit when using `skills/`.
- `disabled` (boolean): defaults to `false`.
- `author` (string or `{ name, email?, url? }`): `url` must use `https://`.
- `homepage` (string): public `https://` URL.
- `repository` (string): public `https://` URL (note: strict v1 schema expects a string, not an object).
- `license` (string): SPDX license identifier such as `MIT`.
- `keywords` (string[]): lowercase search tags.
- `extensions` (object): optional vendor extension namespace.

## Skills (`skills/<skill-name>/SKILL.md`)

1. Move any legacy `commands/*.md` files into `skills/<skill-name>/SKILL.md`. Both Claude Code and Antigravity expose skills as `/<skill-name>` slash commands, while native Antigravity plugins ignore `commands/`.
2. Every `SKILL.md` must begin with YAML frontmatter containing `name` and `description`. Antigravity silently drops skills that omit frontmatter or whose `name` does not match the parent directory name.
3. Reference bundled scripts and docs relative to the skill directory (for example `scripts/run.py` or `references/checklist.md`).
4. Keep tool instructions portable, or add a small Antigravity tool mapping note when a skill names Claude-only tools (`Read` -> `read_file`, `Bash`/`Grep`/`Glob` -> `run_command`, `Edit` -> `edit_file`, `Write` -> `write_file`, `WebSearch` -> `search_web`).

```markdown
---
name: my-skill
description: >-
  Describe what the skill does and when to trigger it (1 to 1,024 chars).
---
```

## MCP servers (`mcp_config.json`)

Antigravity ignores `.mcp.json` and reads `<plugin-root>/mcp_config.json`. Server names are automatically namespaced as `<plugin-name>_<server-key>`.

Key differences from Claude Code's `.mcp.json`:

1. Allowed keys per server are `command`, `args`, `env`, `cwd`, `url` (or `serverUrl`), `headers`, `oauth`, `variables`, `disabled`, `timeoutSeconds`, `authProviderType`, `enabledTools`, `disabledTools`, and `tools`. Rename `timeout` to `timeoutSeconds`, and drop Claude-only keys (`type`, `trust`, `alwaysAllow`).
2. Remote servers must use Streamable HTTP (`url`), never legacy HTTP+SSE (`/sse`). Wrap legacy SSE endpoints via a stdio bridge such as `npx -y mcp-remote <url>`.
3. Use `${PLUGIN_ROOT}` and `${PLUGIN_DATA}` instead of `${CLAUDE_PLUGIN_ROOT}` inside `args`, `cwd`, and `env`. Do not add redundant `"PLUGIN_ROOT": "${PLUGIN_ROOT}"` entries because Antigravity exports both automatically.
4. Antigravity does not expand OS environment variables in `mcp_config.json`. Drop passthrough `"KEY": "${KEY}"` entries on stdio servers (they inherit the OS environment), and declare any prompted `${VAR}` placeholder inside that server's own `variables` array (never at the top level of `mcp_config.json`).

```json
{
  "mcpServers": {
    "api": {
      "url": "https://api.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${EXAMPLE_API_KEY}"
      },
      "variables": [
        {
          "name": "EXAMPLE_API_KEY",
          "title": "Example API Key",
          "description": "API token with read and write scopes.",
          "link": "https://app.example.com/settings/api"
        }
      ]
    },
    "local-cli": {
      "command": "node",
      "args": ["${PLUGIN_ROOT}/scripts/mcp-server.mjs", "--data", "${PLUGIN_DATA}"]
    }
  }
}
```

## Lifecycle hooks (`hooks.json`)

Native Antigravity plugins read `<plugin-root>/hooks.json` strictly from the plugin root (not `hooks/hooks.json`). Keep business logic in shared scripts under `hooks/` and wrap it with two thin configs: `hooks/hooks.json` for Claude Code and root `hooks.json` for Antigravity.

Native Antigravity `hooks.json` rules:

1. Top-level keys are named hook groups (for example `"my-hook"`), each containing event keys.
2. `SessionStart`, `PreInvocation`, `PostInvocation`, and `Stop` take a **flat array** of handler objects (no `matcher` wrapper).
3. `PreToolUse` and `PostToolUse` wrap handlers inside `{ "matcher": "<regex>", "hooks": [...] }`. Tool names are Antigravity names (`run_command`, `edit_file`, `write_file`, `read_file`, `call_mcp_tool`).
4. Working directory is `<plugin-root>`, so use relative script paths (`./hooks/script.sh`) rather than `${PLUGIN_ROOT}` inside `command`.
5. `stdin` and `stdout` use **strict camelCase protojson**. Unknown keys in `stdout` fail open and drop the result.
   - `SessionStart` / `PreInvocation`: return `{}` for no-op, or `{"injectSteps":[{"systemMessage":{"systemMessage":"..."}}]}`.
   - Gate `PreInvocation` on `invocationNum === 0` so turn-start checks do not fire after every tool call.
   - `PreToolUse`: return `{"decision":"allow"|"deny"|"ask"|"force_ask","reason":"..."}` and exit `0`. Non-zero exits, crashes, and timeouts fail open, so safety gates must exit `0` with `"decision":"deny"`.
   - `Stop`: return `{}` to allow stop, or `{"decision":"continue","reason":"..."}`.
6. On macOS machines using `nvm`, non-interactive `sh -c` may omit Node from `PATH`. Wrap Node hook scripts with a small shell launcher that checks `PATH`, Homebrew, and `~/.nvm/versions/node/*/bin/node`.

Alternative: Antigravity App `v2.39.0+` also supports the **Agent Plugins 1.1.0** portable `hooks.json` (`"$schema": "https://agent-plugins.org/schemas/1.1.0/hooks.schema.json"`) with `snake_case` JSON, `UserPromptSubmit`, and empty stdout for no-op. Note that declaring an `agent-plugins.org` `$schema` in `plugin.json` switches the entire plugin into Agent Plugins mode: MCP servers must move to `mcp.json` (with `com.google.antigravity/mcp_config.json` as an overlay only), `plugin.json`'s `skills` array is ignored, and `hooks.json` uses direct no-shell execution with a top-level `hooks` object and no `matcher`.

## Subagents (`agents/<agent-name>.md`)

Both Claude Code and Antigravity scan `agents/`. This is the one shared path where frontmatter formats conflict:

- Claude Code allows comma-separated strings (`tools: Read, Grep, Bash`) and Claude tool names.
- Antigravity fails YAML unmarshaling and **drops the agent** if `tools` is a comma-separated string. Antigravity requires a YAML array of Antigravity tool names (`read_file`, `edit_file`, `write_file`, `run_command`, `manage_task`, `search_web`, `send_message`), plus `subagent: true` and `mainAgent: false` (for background-only subagents).

To keep both harnesses working cleanly when a repo includes subagents, list explicit `.md` file paths in `.claude-plugin/plugin.json` `"agents"` (for example `"agents": ["./claude-agents/reviewer.md", "./claude-agents/tester.md"]`) and keep Antigravity-formatted agents in `agents/`. Claude Code's `"agents"` field accepts `.md` file paths only (not directories) and replaces the default `agents/` scan.

## Rules (`rules/`)

- `rules/AGENTS.md` (or `rules/GEMINI.md`): always active when the plugin is enabled, no frontmatter required.
- `rules/<rule-name>.md`: requires frontmatter with `trigger: always_on`, `model_decision` (needs `description`), `glob` (needs `globs` as a single comma-separated string like `"**/*.ts, **/*.tsx"`, never a YAML array), or `manual`.
- Keep each rule file under 24 KB. Do not ship an always-on `rules/AGENTS.md` if lifecycle hooks dynamically toggle that same ruleset.

## Validation checklist before pushing

Run Antigravity's real loader against the repository:

```bash
# Standalone Antigravity plugin (fails on any error or warning)
agy plugin validate --strict .

# Dual-harness Claude + Antigravity repo (fails on errors, allows expected Claude-file warnings)
agy plugin validate .
```

For CI in dual-harness repos, run `agy plugin validate --json .` and fail on any error or any warning whose `.file` is not a known other-tool file (`.mcp.json`, `hooks/hooks.json`, `commands`, `AGENTS.md`, or a shadowed root `plugin.json`).

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

[Runison](https://runison.syumai.app/) is a collaborative code playground for JavaScript, TypeScript, Python, Ruby, Perl and PHP. The room URL grants access to read, edit and execute code. Personal editor preferences stay in local storage.

## Development Commands

Use Node.js 24 or newer and pnpm 12 from the repository root.

- `pnpm install --frozen-lockfile` installs the application, sandbox and deployment packages.
- `pnpm dev` runs the gateway and five sandbox Workers at http://localhost:8787. Wrangler builds the web client with Vite and watches source changes.
- `pnpm check` checks both TypeScript configurations.
- `pnpm exec playwright install chromium` installs the browser used by the tests.
- `pnpm test` runs API, editor and collaboration tests once the local server is ready.
- `pnpm build` creates the client bundle and TypeScript compiler assets in `dist/`. Restart the local server after a standalone build if the asset names change.

## Architecture

- `web/` contains the React client, CodeMirror editor and Yjs integration. TypeScript rooms use a dedicated browser worker running TypeScript 7 Wasm for language services and compilation.
- `shared/languages.ts` defines room languages, samples, ID validation and runtime bindings. TypeScript runs the emitted JavaScript in the JavaScript sandbox.
- `src/worker.ts` routes room creation, metadata, WebSockets and execution with Hono. The gateway selects the runtime from stored room metadata.
- `src/room.ts` uses y-durableobjects v2 with SQLite and WebSocket hibernation. The legacy `ROOM_IDS` binding derives keys for existing links. Room state lives in `ROOMS`.
- `sandbox/` contains the five private sandbox-workers entry points. The root `wrangler.toml` configures local development. The cf CLI reads `deploy/cloudflare.config.ts` for gateway deployment.

See [README.md](README.md) for deployment commands and the room migration constraints.

## Code Style Guidelines

- **ES Modules**: All files use `import`/`export` with `.ts` extensions in relative imports
- **Naming**: camelCase for variables/functions, PascalCase for classes, kebab-case for files
- **TypeScript**: Explicit type annotations, strict null checks enabled
- **Error Handling**: async/await preferred, centralized Hono error handling
- **Architecture**: Single responsibility principle, clear separation of concerns

# AI-DLC and Spec-Driven Development

Kiro-style Spec Driven Development implementation on AI-DLC (AI Development Life Cycle)

## Project Context

### Paths
- Steering: `.kiro/steering/`
- Specs: `.kiro/specs/`

### Steering vs Specification

**Steering** (`.kiro/steering/`) - Guide AI with project-wide rules and context
**Specs** (`.kiro/specs/`) - Formalize development process for individual features

### Active Specifications
- Check `.kiro/specs/` for active specifications
- Use `/kiro:spec-status [feature-name]` to check progress

## Development Guidelines
- Think in English, generate responses in Japanese. All Markdown content written to project files (e.g., requirements.md, design.md, tasks.md, research.md, validation reports) MUST be written in the target language configured for this specification (see spec.json.language).

## Minimal Workflow
- Phase 0 (optional): `/kiro:steering`, `/kiro:steering-custom`
- Phase 1 (Specification):
  - `/kiro:spec-init "description"`
  - `/kiro:spec-requirements {feature}`
  - `/kiro:validate-gap {feature}` (optional: for existing codebase)
  - `/kiro:spec-design {feature} [-y]`
  - `/kiro:validate-design {feature}` (optional: design review)
  - `/kiro:spec-tasks {feature} [-y]`
- Phase 2 (Implementation): `/kiro:spec-impl {feature} [tasks]`
  - `/kiro:validate-impl {feature}` (optional: after implementation)
- Progress check: `/kiro:spec-status {feature}` (use anytime)

## Development Rules
- 3-phase approval workflow: Requirements → Design → Tasks → Implementation
- Human review required each phase; use `-y` only for intentional fast-track
- Keep steering current and verify alignment with `/kiro:spec-status`
- Follow the user's instructions precisely, and within that scope act autonomously: gather the necessary context and complete the requested work end-to-end in this run, asking questions only when essential information is missing or the instructions are critically ambiguous.

## Steering Configuration
- Load entire `.kiro/steering/` as project memory
- Default files: `product.md`, `tech.md`, `structure.md`
- Custom files are supported (managed via `/kiro:steering-custom`)

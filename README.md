# Kairos

Stateless intentional-time PWA (`21-Personal-Development`) serving as the interactive companion to the Chronos Time Engine (`chronos-api`).

## Services

| Service | Port / Route | Purpose |
| :--- | :--- | :--- |
| `kairos-web` | `8080` (internal), `kairos.${DOMAIN_NAME}` | Nginx static server hosting the React + Vite PWA shell and `/sw.js` |

## Prerequisites & Companion Repos

- **Network**: `aether-net` (external encrypted Docker Swarm overlay)
- **Dependencies**: `chronos` (`chronos-api` handles `/api/*` via Traefik), `cerberus` (`authentik@docker` forward-auth)
- **Companions**: `yggdrasil-lab/chronos` (backend API), `yggdrasil-lab/ui` (`@yggdrasil-lab/ui` components)

## Quick Deploy & Test

- **Deploy**: Merging to `main` triggers `.github/workflows/deploy.yml` to build and deploy stack `kairos` via `docker-compose.yml`.
- **Unit & Build Checks**: Run `npm run build` (`tsc --noEmit && vite build`) and `npm test` (`vitest run`), or use `python3 run_frontend_tests.py kairos`.
- **Visual Gate**: Run `forseti-visual-gatekeeper kairos` to verify iOS/Android Playwright snapshots.

## Documentation

- **Canonical Stack Doc**: [Kairos Stack.md](../../second-brain/Areas/90-Infrastructure/Kairos/Kairos%20Stack.md) (`Areas/90-Infrastructure/Kairos/Kairos Stack.md`)

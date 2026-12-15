# Service registration access boundary

<!-- state: current -->
## Current behavior

The host plugin exposes service-manager operations through the browser RPC channel `/dsh-services`; `src/index.mjs` registers it with `connection.rpc.handle`. It also registers the native `services_manager` agent tool through `registerAgentTool`. The native tool offers list/get/register against the same supervisor manager and does not use the CLI token or expose host credentials.

Native tool registration authorization is session-scoped: read-only sessions cannot register, workspace-write sessions require a one-call approval bound to the canonical target, and danger-full-access sessions may register directly. Authorization is rechecked after asynchronous approval. Registration uses an expected configuration revision; conflicts require rereading rather than blind retry. Returned definitions omit command, signature and environment values. The tool changes shared Host configuration only; it does not start/stop services or restart DSH. `autostart` only schedules future plugin-load recovery.

The packaged `dsh-services` CLI remains a separate access path. `src/cli.mjs` requires `DSH_SERVICES_TOKEN` or a token supplied on stdin, exchanges it for the host session cookie, and calls the RPC endpoint; this full-host authorization route is distinct from agent session permissions. Keep registration authorization separate from service-process ownership/signature validation.

Implementation anchors: `src/index.mjs` (RPC and native tool registration); `src/agent-tool.mjs` (tool schema, permission checks, safe DTO and no-process-control contract); `src/supervisor.mjs` (`agentDefinitions`/`agentRegister` and shared configuration CAS); `src/cli.mjs` (CLI token path).

<!-- state: history -->
## Evolution history

<!-- dated: 2026-11-16 -->
### Agent-session registration diagnosis

A completed read-only diagnosis of the 0.2.2 desktop installation found no registered agent-facing service-management tool and reproduced CLI rejection before network access when no token was supplied. It distinguished that authentication prerequisite from a separate port process-signature mismatch. This investigation proposed—but did not implement—a native agent tool guarded by session permissions. Retained as context for future access-channel work; current behavior above is grounded in the repository implementation.
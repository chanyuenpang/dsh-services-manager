# Right sidebar web services launcher

<!-- state: current -->
## Current behavior

The browser client registers an optional launcher through the `sidebarRightTabs` registry and renders it in `sidebar.right.pane.tab`; the existing service settings section remains registered independently. The launcher reuses the `/dsh-services` RPC and refreshes snapshots only while its tab is visible, with interval cleanup and visibility-change handling tied to the tab lifecycle. A first `cacheMiss` triggers a full snapshot before the empty state is decided.

The launcher displays only managed service records that are running, are not the DSH service itself, and have a safe HTTP(S) URL. URLs with credentials or matching the DSH page origin are rejected. Each row has two icon actions: open in the DSH browser tab or open via `window.open` with `noopener,noreferrer`. It includes loading, empty, failure/retry, and open-error states, and localized labels/tooltips and accessible button names. It does not expose service management controls.

Implementation anchor: `lib/client.js` (`launcherUrl`, `launcherServices`, `WebServices`, and `apply`).

## Verification

The completed 0.2.6 release is published as the GitHub Release [v0.2.6](https://github.com/chanyuenpang/dsh-services-manager/releases/tag/v0.2.6), targeting source commit `f904c389c6c6bd909555b299c3f47a9a5ee1a871`. Its prebuilt package was verified as a public unauthenticated download (89,706 bytes); downloaded SHA-256 `26cc9f2e2c57d7b7efc0d438bf053b0f76410db59fb1fe7ca37cc1a6ecc871bd` matched the already accepted artifact and GitHub asset digest. 141 tests passed before publication. This records release verification, not a guarantee about later installations.

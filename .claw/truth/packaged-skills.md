# Packaged skills registration

<!-- state: current -->
## Current behavior

The `services-manager` skill is shipped as a package-owned resource under `skills/services-manager/` and registered by the separate `dsh-services-manager-skills` Cordis entry. `src/skill-plugin.mjs` reads `SKILL.md` relative to its own module URL, validates its frontmatter, supplies the package directory as the resource base, and registers the skill through the injected native `skills` registry. Registration is wrapped in `ctx.effect`, so the registry's disposer is used for lifecycle teardown; the entry does not copy skill files into user homes or modify service state.

The package manifest exports `./skills` and includes `skills/` and `locale/skills/` in published files. `cordis.patch.yml` inserts the skill entry independently of the service-manager entry. Companion resources therefore resolve relative to the installed package. A nearer-scope local skill with the same name may take precedence over the Host registration; package registration alone does not guarantee it wins scope resolution. Do not assume or implement automatic writes to user skill directories as a conflict remedy.

Implementation and regression anchors: `src/skill-plugin.mjs`; `package.json` (`exports` and `files`); `cordis.patch.yml`; `test/skill-plugin.test.mjs` (metadata, package-relative resource paths, lifecycle disposer, and publish manifest coverage).

## Verification

The completed 0.2.5 release was verified in an isolated real Electron Desktop Host for package-sourced discovery/loading, resource resolution, and registration teardown on disable/uninstall. Formal post-restart verification confirmed both plugin entries active and the packaged skill loadable; the local same-name copy and its resources matched the installed package. The source plan also records the release unit-test and service-regression outcomes. These are release verification results, not a guarantee that a same-name package skill overrides a nearer local skill in every profile.

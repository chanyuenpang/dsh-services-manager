# Package distribution and catalog submission

<!-- state: current -->
## Current behavior

The package is publicly distributed as `dsh-services-manager@0.2.6` on npm, with `latest` pointing to `0.2.6`. `package.json` declares `publishConfig.access` as `public` and pins publishing to `https://registry.npmjs.org/`; `README.md` documents npm installation and the fixed-version form. The npm release verification recorded in the 0.2.6 release work checked public metadata and tarball integrity against the tested candidate. The GitHub v0.2.6 prebuilt release remains a separate supported distribution artifact and was not replaced by the npm publication.

The project already has a catalog entry in `awesome-dsh-plugin/awesome-dsh-plugin` (originally accepted in PR #14895). Its 0.2.6 refresh is proposed in [PR #16026](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/16026); the PR updates the existing YAML entry and fallback release link, rather than adding a duplicate entry. The catalog's automatic npm discovery uses the package's matching GitHub `repository` backlink; do not add an unsupported `npm:` catalog key. The PR is currently open, so a submitted update is not equivalent to a merged catalog entry.

Implementation/documentation anchors: `package.json` (`version`, `publishConfig`, `repository`); `README.md` (public installation and distribution policy). Public artifacts: [npm package](https://www.npmjs.com/package/dsh-services-manager), [GitHub v0.2.6 release](https://github.com/chanyuenpang/dsh-services-manager/releases/tag/v0.2.6), and [catalog update PR #16026](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/16026).

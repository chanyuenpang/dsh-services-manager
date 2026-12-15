/** Runs inside the real isolated Desktop Host, through native skill/management tools. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'

export async function installPackagedSkills(ctx, home, agent) {
  assert.ok(path.resolve(home).includes(path.sep + '.sandbox' + path.sep))
  const target = process.env.DSH_NATIVE_TEST_PACKAGE
  assert.ok(target && path.isAbsolute(target) && target.endsWith('.tgz'), 'explicit validated tarball required')
  const batch = await ctx.tools.execute({ agent, signal: AbortSignal.timeout(90000), calls: [{ type: 'tool-call', id: randomUUID(), name: 'plugin_manager', arguments: JSON.stringify({ action: 'install_bundle', target }) }] })
  const result = batch.results[0].result
  assert.equal(result.isError, false, JSON.stringify(result))
  const value = typeof result.value === 'string' ? JSON.parse(result.value) : result.value
  assert.equal(value.application, 'applied', JSON.stringify(value))
  assert.equal(value.version, '0.2.5')
}

export async function verifyPackagedSkillRemoval(ctx, home) {
  assert.ok(path.resolve(home).includes(path.sep + '.sandbox' + path.sep))
  const handle = await ctx.agentLoop.createAgent(ctx, {
    sessionId: 'desktop-skills-remove-' + randomUUID(),
    meta: { cwd: home, agentPreset: 'standard' },
    setup: async (scope, agent) => {
      await ctx.agentPresets.mount(scope, 'standard')
      agent.session.append('sandbox/mode', { mode: 'danger-full-access' })
    },
  })
  const agent = handle.agent
  const signal = AbortSignal.timeout(60000)
  const localPath = path.join(home, 'skills', 'keep-local', 'SKILL.md')
  const before = fs.readFileSync(localPath, 'utf8')
  try {
    const admission = await ctx.tools.resolve({ agent, modelSelection: { provider: 'fixture', model: 'no-llm' }, signal })
    try {
      const batch = await ctx.tools.execute({ agent, toolSet: admission, signal, calls: [{ type: 'tool-call', id: randomUUID(), name: 'plugin_manager', arguments: JSON.stringify({ action: 'remove_bundle', target: 'dsh-services-manager' }) }] })
      const result = batch.results[0].result
      assert.equal(result.isError, false, JSON.stringify(result))
      const value = typeof result.value === 'string' ? JSON.parse(result.value) : result.value
      assert.equal(value.application, 'applied', JSON.stringify(value))
    } finally { admission.dispose() }
    assert.equal(await ctx.skills.get('services-manager', { scope: agent, cwd: home, signal }), undefined)
    assert.equal(fs.existsSync(path.join(home, 'skills', 'services-manager')), false)
    assert.equal(fs.readFileSync(localPath, 'utf8'), before)
    assert.equal(fs.existsSync(path.join(home, 'profiles', 'service-native-test', 'node_modules', 'dsh-services-manager')), false)
    return { uninstallWithdrawsSkill: true, uninstallRemovesPackage: true, uninstallPreservesLocalSkill: true }
  } finally { await handle.dispose() }
}

export async function verifyPackagedSkill(ctx, home, agent) {
  assert.ok(path.resolve(home).includes(path.sep + '.sandbox' + path.sep))
  const signal = AbortSignal.timeout(60000)
  const cwd = path.join(home, 'artifact with spaces')
  const lookup = { cwd, scope: agent, signal }
  const skillDir = path.join(home, 'profiles', 'service-native-test', 'node_modules', 'dsh-services-manager', 'skills', 'services-manager')
  const expectedDir = fs.realpathSync(skillDir)
  const localPath = path.join(home, 'skills', 'keep-local', 'SKILL.md')
  const localBefore = fs.readFileSync(localPath, 'utf8')
  assert.match(localBefore, /SANDBOX_LOCAL_SKILL/)
  const call = async (name, args) => {
    const admission = await ctx.tools.resolve({ agent, modelSelection: { provider: 'fixture', model: 'no-llm' }, signal })
    try {
      const batch = await ctx.tools.execute({ agent, toolSet: admission, signal, calls: [{ type: 'tool-call', id: randomUUID(), name, arguments: JSON.stringify(args) }] })
      const result = batch.results[0].result
      assert.equal(result.isError, false, JSON.stringify(result))
      return typeof result.value === 'string' ? JSON.parse(result.value) : result.value
    } finally { admission.dispose() }
  }
  const check = async () => {
    const entries = (await ctx.skills.list(lookup)).filter(entry => entry.name === 'services-manager')
    assert.equal(entries.length, 1)
    const loaded = await call('skill', { name: 'services-manager' })
    assert.equal(loaded.provider, 'runtime', 'clean installation must load the package registration')
    assert.equal(fs.realpathSync(loaded.resourceBase.path), expectedDir)
    assert.match(loaded.content, /插件升级后的验收/)
    const full = await ctx.skills.get('services-manager', lookup)
    assert.equal(fs.realpathSync(full.path), path.join(expectedDir, 'SKILL.md'))
    for (const resource of ['scripts/resolve-cli.mjs', 'references/cli.md']) {
      assert.ok(fs.statSync(path.join(loaded.resourceBase.path, resource)).isFile())
    }
    const { resolveCli } = await import(pathToFileURL(path.join(loaded.resourceBase.path, 'scripts', 'resolve-cli.mjs')))
    const info = resolveCli({ env: { DSH_PROFILE_DIR: path.join(home, 'profiles', 'service-native-test') } })
    assert.equal(info.version, '0.2.5')
    assert.ok(fs.statSync(info.staticServer).isFile())
    assert.ok(fs.statSync(info.cli).isFile())
    return loaded
  }
  await check()
  for (const args of [
    { action: 'set_plugin', target: 'include:dsh-services-manager-skills' },
    { action: 'set_bundle', target: 'dsh-services-manager' },
  ]) {
    const off = await call('plugin_manager', { ...args, enabled: false })
    assert.equal(off.application, 'applied', JSON.stringify(off))
    assert.equal(await ctx.skills.get('services-manager', lookup), undefined, 'disabling must withdraw the package registration')
    assert.equal(fs.existsSync(path.join(home, 'skills', 'services-manager')), false)
    assert.equal(fs.readFileSync(localPath, 'utf8'), localBefore, 'never overwrite user skill files')
    const on = await call('plugin_manager', { ...args, enabled: true })
    assert.equal(on.application, 'applied', JSON.stringify(on))
    await check()
  }
  return { bundledSkillDiscovery: true, nativeSkillLoad: true, packagedResourcePaths: true, offlineResolver: true, noGlobalSkillCopy: true, localSkillUnchanged: true, skillDisableWithdraws: true, bundleDisableWithdraws: true, reenableLoadsSkill: true }
}

/** Sandbox-only Host test plugin. Drives actual DSH agents and the native executor, never an LLM. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
export const name = 'native-services-verifier'
export const inject = ['tools', 'agentLoop', 'agentPresets', 'sandboxPolicy', 'connection', 'webServer']
export function apply(ctx) {
  const home = process.env.DSH_NATIVE_TEST_HOME
  assert.ok(home && path.resolve(home) === path.resolve(process.env.DSH_HOME ?? ''), 'explicit isolated test home required')
  assert.ok(path.resolve(home).includes(path.sep + '.sandbox' + path.sep), 'sandbox only')
  let run
  ctx.effect(() => ctx.connection.rpc.handle('/native-gate', async (endpoint) => {
    if (endpoint !== 'run') return { ok: false, error: { code: 'UNKNOWN_ENDPOINT', message: 'run only', details: {} } }
    run ??= verify(ctx, home)
    try { return { ok: true, value: await run } }
    catch (error) { console.error('[native-gate] FAIL', error); return { ok: false, error: { code: 'NATIVE_GATE_FAILED', message: String(error.message), details: {} } } }
  }))
}
async function verify(ctx, home) {
  assert.equal(process.env.DSH_SERVICES_TOKEN, undefined, 'native tests must not get a Host token')
  const dirs = ['agent-a', 'agent-b', 'registered-project'].map((name) => path.join(home, name))
  dirs.forEach((dir) => fs.mkdirSync(dir, { recursive: true }))
  const handles = []
  const create = async (index, mode) => {
    const handle = await ctx.agentLoop.createAgent(ctx, {
      sessionId: 'native-gate-' + randomUUID(), meta: { cwd: dirs[index], agentPreset: 'standard' },
      setup: async (scope, agent) => {
        await ctx.agentPresets.mount(scope, 'standard')
        agent.session.append('sandbox/mode', { mode })
      },
    })
    handles.push(handle)
    return handle.agent
  }
  try {
    const a = await create(0, 'danger-full-access')
    const signal = AbortSignal.timeout(30000)
    // Toggle only this isolated profile's entry through its real native management tool.
    // A predates the new registration; B is created while the capability is absent.
    async function toggle(enabled) {
      const batch = await ctx.tools.execute({ agent: a, signal, calls: [{ type: 'tool-call', id: randomUUID(), name: 'plugin_manager', arguments: JSON.stringify({ action: 'set_plugin', target: 'include:dsh-services-manager', enabled }) }] })
      const result = batch.results[0].result
      assert.equal(result.isError, false, JSON.stringify(result))
      const value = typeof result.value === 'string' ? JSON.parse(result.value) : result.value
      assert.equal(value.application, 'applied', JSON.stringify(value))
    }
    await toggle(false)
    assert.equal(ctx.tools.schemas(a).some((tool) => tool.name === 'services_manager'), false)
    const b = await create(1, 'read-only')
    assert.equal(ctx.tools.schemas(b).some((tool) => tool.name === 'services_manager'), false)
    await toggle(true)
    assert.notEqual(a.id, b.id)
    async function call(agent, args) {
      const admission = await ctx.tools.resolve({ agent, modelSelection: { provider: 'fixture', model: 'no-llm' }, signal })
      try {
        assert.ok(ctx.tools.schemas(agent, admission).some((tool) => tool.name === 'services_manager'), 'tool visible in this session step')
        const batch = await ctx.tools.execute({ agent, toolSet: admission, signal, calls: [{ type: 'tool-call', id: randomUUID(), name: 'services_manager', arguments: JSON.stringify(args) }] })
        const result = batch.results[0].result
        assert.equal(result.isError, false, JSON.stringify(result))
        assert.deepEqual(JSON.parse(result.content[0].text), result.value, 'canonical output/render agree')
        return result.value
      } finally { admission.dispose() }
    }
    const initial = await call(a, { action: 'list' })
    assert.equal(initial.ok, true)
    const service = { id: 'native-gate-api', cwd: dirs[2], command: 'node "' + path.join(dirs[2], 'never-started.mjs') + '" --port 49381', port: 49381, match: { commandLinePattern: 'native-gate[/\\\\].*never-started[.]mjs.*49381' } }
    const registered = await call(a, { action: 'register', service, expectedRevision: initial.value.configRevision })
    assert.equal(registered.ok, true, JSON.stringify(registered))
    assert.equal(registered.value.started, false); assert.equal(registered.value.autostart, false)
    const read = await call(b, { action: 'get', id: service.id })
    assert.equal(read.ok, true); assert.equal(read.value.service.cwd, fs.realpathSync(dirs[2]))
    assert.equal(read.value.service.commandConfigured, true)
    const before = fs.readFileSync(path.join(home, '.dsh-services-manager', 'services.json'), 'utf8')
    const denied = await call(b, { action: 'register', service: { id: service.id, title: 'not allowed' }, expectedRevision: read.value.configRevision })
    assert.equal(denied.error.code, 'PERMISSION_DENIED')
    assert.equal(fs.readFileSync(path.join(home, '.dsh-services-manager', 'services.json'), 'utf8'), before)
    const repeated = await call(a, { action: 'register', service, expectedRevision: registered.value.configRevision })
    assert.equal(repeated.value.changed, false)
    // Existing sessions receive fresh admission rather than caching the first step's tool set.
    const again = await call(a, { action: 'list' })
    assert.equal(again.value.services.filter((entry) => entry.id === service.id).length, 1)
    assert.ok(initial.value.services.every((entry) => again.value.services.some((after) => after.id === entry.id)))
    assert.equal(fs.existsSync(path.join(dirs[2], 'never-started.mjs')), false)
    const report = { passed: true, sessions: 2, distinctCwds: true, crossProjectRegistration: true, nativeExecutor: true, noServicesToken: true, readOnlyRejected: true, started: false, stableIdOnce: true, repeatedStepDiscovery: true, existingSessionDiscovery: true, id: service.id }
    fs.writeFileSync(path.join(home, 'native-gate-result.json'), JSON.stringify(report, null, 2))
    console.log('[native-gate] PASS ' + JSON.stringify(report))
    return report
  } finally { for (const handle of handles.reverse()) await handle.dispose() }
}

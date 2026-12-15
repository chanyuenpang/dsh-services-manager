/** Invoke the sandbox-only native executor gate using only that sandbox's private launch log. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const log = path.resolve(process.argv[2] ?? '')
assert.ok(log.includes(path.sep + '.sandbox' + path.sep), 'explicit sandbox launch log required')
const target = fs.readFileSync(log, 'utf8').match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s\x1b]+/g)?.at(-1)
assert.ok(target, 'sandbox launch URL not yet available')
const origin = new URL(target).origin
const auth = await fetch(target, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
assert.equal(auth.status, 303)
const cookie = auth.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
await auth.body?.cancel()
const response = await fetch(origin + '/native-gate/run', {
  method: 'POST', headers: { 'content-type': 'application/json', cookie }, redirect: 'manual', signal: AbortSignal.timeout(60000),
  body: JSON.stringify({ type: 'client-request', rpcId: 'native-gate', method: 'run', payload: {} }),
})
assert.equal(response.status, 200)
const body = await response.json()
assert.equal(body.result.ok, true, JSON.stringify(body.result))
assert.equal(body.result.value.passed, true)
console.log(JSON.stringify(body.result.value))

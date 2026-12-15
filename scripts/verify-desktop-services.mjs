/** Boot the actual Electron Desktop Host against an isolated profile, test and shut it down. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
const home=path.resolve(process.argv[2]??'')
assert.ok(home.includes(path.sep+'.sandbox'+path.sep),'sandbox only')
const executable=process.env.DSH_TEST_EXECUTABLE
const runtime=process.env.DSH_TEST_RUNTIME
assert.ok(executable&&runtime,'explicit current desktop executable and ASAR runtime root required')
const profile=path.join(home,'profiles','service-native-test')
const log=path.join(home,'desktop-launch.log')
const fd=fs.openSync(log,'w')
const child=spawn(executable,['--expose-internals',path.join(runtime,'node_modules','@deepseek-ai','dsh-desktop-host','lib','index.js'),runtime,profile,'H:/Program Files/Deepseek/resources/runtime/primary-runtime','H:/Program Files/Deepseek/resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs','H:/Program Files/Deepseek/resources/runtime/bin'],{cwd:profile,env:{...process.env,ELECTRON_RUN_AS_NODE:'1',DSH_HOME:home,DSH_NATIVE_TEST_HOME:home,DSH_NATIVE_TEST_PORT:'49384'},stdio:['ignore',fd,fd,'ipc'],windowsHide:true})
fs.closeSync(fd)
let hostPort
const ready=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>reject(Error('Desktop Host exited before ready: '+code)));child.on('message',message=>{if(message.type==='ready')resolve(message);if(message.type==='fatal')reject(Error('Desktop Host bootstrap failed; inspect isolated log'))})})
try {
  const message=await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Desktop ready timeout')),45000).unref())])
  const url=new URL(message.url);hostPort=Number(url.port)
  const auth=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(5000)})
  assert.equal(auth.status,303)
  const cookie=auth.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');await auth.body?.cancel()
  const response=await fetch(url.origin+'/desktop-services-gate/run',{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({type:'client-request',rpcId:'desktop-services-gate',method:'run',payload:{}}),signal:AbortSignal.timeout(180000)})
  assert.equal(response.status,200)
  const body=await response.json()
  if(!body.result.ok) {
    for(const endpoint of ['snapshot','logs']) {
      const diagnostic=await fetch(url.origin+'/dsh-services/'+endpoint,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({type:'client-request',rpcId:'sandbox-diagnostic',method:endpoint,payload:{id:'desktop-native-artifact'}})})
      const data=await diagnostic.json()
      if(endpoint==='snapshot') console.log(JSON.stringify({sandboxDiagnostic:data.result.value?.services?.map(service=>({id:service.id,lastError:service.lastError,lastExit:service.lastExit}))}))
      else console.log(JSON.stringify({sandboxLogs:data.result}))
    }
  }
  assert.equal(body.result.ok,true,JSON.stringify(body.result));assert.equal(body.result.value.passed,true)
  const index=await fetch(url.origin+'/',{headers:{cookie},signal:AbortSignal.timeout(5000)})
  assert.equal(index.status,200)
  assert.match(await index.text(),/dsh-services-manager/,'client module must be in authenticated Desktop page')
  const removal=await fetch(url.origin+'/desktop-services-gate/remove',{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({type:'client-request',rpcId:'desktop-services-remove',method:'remove',payload:{}}),signal:AbortSignal.timeout(90000)})
  assert.equal(removal.status,200)
  const removed=await removal.json();assert.equal(removed.result.ok,true,JSON.stringify(removed.result))
  const report={...body.result.value,...removed.result.value,hostPid:child.pid,hostPort,clientModulePresent:true}
  fs.writeFileSync(path.join(home,'desktop-complete-result.json'),JSON.stringify(report,null,2))
  console.log(JSON.stringify(report))
} finally {
  if(child.connected) child.send({type:'shutdown'})
  const exit=await Promise.race([once(child,'exit').then(()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),15000).unref())])
  if(!exit) throw Error('Desktop sandbox did not exit after graceful shutdown; inspect exact PID '+child.pid)
  console.log(JSON.stringify({sandboxStopped:true,hostPid:child.pid,hostPort}))
}

/** Sandbox-only real native executor test; no LLM, user credentials or production state. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { installPackagedSkills, verifyPackagedSkill, verifyPackagedSkillRemoval } from './verify-desktop-skills-host.mjs'
export const name='desktop-services-gate'
export const inject=['tools','agentLoop','agentPresets','sandboxPolicy','connection','webServer','skills']
export function apply(ctx) {
  const home=process.env.DSH_NATIVE_TEST_HOME
  assert.ok(home && path.resolve(home)===path.resolve(process.env.DSH_HOME??'') && home.includes(path.sep+'.sandbox'+path.sep),'isolated home required')
  let run, removal
  ctx.effect(()=>ctx.connection.rpc.handle('/desktop-services-gate',async endpoint=>{
    if(!['run','remove'].includes(endpoint)) return {ok:false,error:{code:'UNKNOWN_ENDPOINT',message:'run/remove only',details:{}}}
    const pending=endpoint==='run' ? (run??=verify(ctx,home)) : (removal??=Promise.resolve(run).then(value=>{assert.ok(value?.passed,'run must pass before uninstall');return verifyPackagedSkillRemoval(ctx,home)}))
    try {return {ok:true,value:await pending}}
    catch(error) {console.error('[desktop-services-gate] FAIL',error);return {ok:false,error:{code:'GATE_FAILED',message:String(error.message),details:{}}}}
  }))
}
async function verify(ctx,home) {
  assert.equal(process.env.DSH_SERVICES_TOKEN,undefined)
  assert.ok(process.argv[1].includes('dsh-desktop-host'),'actual Desktop Host entry required')
  const artifact=path.join(home,'artifact with spaces');fs.mkdirSync(artifact,{recursive:true})
  fs.writeFileSync(path.join(artifact,'index.html'),'<h1>desktop native artifact</h1>')
  const handles=[]
  const create=async(mode,index)=>{
    const handle=await ctx.agentLoop.createAgent(ctx,{sessionId:'desktop-services-gate-'+randomUUID(),meta:{cwd:artifact,agentPreset:'standard'},setup:async(scope,agent)=>{await ctx.agentPresets.mount(scope,'standard');agent.session.append('sandbox/mode',{mode})}})
    handles.push(handle);return handle.agent
  }
  const signal=AbortSignal.timeout(180000)
  const call=async(agent,args)=>{
    const admission=await ctx.tools.resolve({agent,modelSelection:{provider:'fixture',model:'no-llm'},signal})
    try {
      const schema=ctx.tools.schemas(agent,admission).find(tool=>tool.name==='services_manager')
      assert.ok(schema,'native capability must exist')
      assert.ok(schema.parameters.properties.action.enum.includes('attach'),'loaded package must expose attach')
      const batch=await ctx.tools.execute({agent,toolSet:admission,signal,calls:[{type:'tool-call',id:randomUUID(),name:'services_manager',arguments:JSON.stringify(args)}]})
      const result=batch.results[0].result
      assert.equal(result.isError,false,JSON.stringify(result))
      assert.deepEqual(JSON.parse(result.content[0].text),result.value)
      return result.value
    } finally {admission.dispose()}
  }
  let a, service, revision
  try {
    a=await create('danger-full-access',0)
    await installPackagedSkills(ctx,home,a)
    const skillReport=await verifyPackagedSkill(ctx,home,a)
    const b=await create('read-only',1)
    const initial=await call(a,{action:'list'});assert.equal(initial.ok,true)
    const script=path.join(home,'profiles','service-native-test','node_modules','dsh-services-manager','src','static-server.mjs')
    const port=Number(process.env.DSH_NATIVE_TEST_PORT??49384)
    const escape=value=>Array.from(value).map(c=>'\\.^$*+?()[]{}|'.includes(c)?'\\'+c:c).join('')
    service={id:'desktop-native-artifact',cwd:artifact,port,command:'"'+process.execPath+'" "'+script+'" --root "'+artifact+'" --port '+port,match:{commandLinePattern:escape(script)+'"? +--root +"?'+escape(artifact)+'"? +--port +'+port+'(?: +|$)'},probe:{path:'/',expectStatus:200}}
    revision=initial.value.configRevision
    const attach=await call(a,{action:'attach',service,expectedRevision:revision})
    assert.equal(attach.ok,true,JSON.stringify(attach));revision=attach.value.configRevision
    assert.equal(attach.value.runtime.identityVerified,true);assert.equal(attach.value.runtime.healthy,true)
    const pid=attach.value.runtime.pid
    const repeated=await call(a,{action:'attach',service,expectedRevision:revision})
    assert.equal(repeated.ok,true,JSON.stringify(repeated));assert.equal(repeated.value.runtime.pid,pid)
    assert.equal(repeated.value.status,'already-running')
    const read=await call(b,{action:'status',id:service.id})
    assert.equal(read.value.status,'running');assert.equal(read.value.identityVerified,true)
    const denied=await call(b,{action:'stop',id:service.id,expectedRevision:revision})
    assert.equal(denied.error.code,'PERMISSION_DENIED')
    const page=await fetch('http://127.0.0.1:'+port+'/');assert.equal(page.status,200);assert.match(await page.text(),/desktop native artifact/)
    for(const action of ['restart','stop','start','stop']) {
      const result=await call(a,{action,id:service.id,expectedRevision:revision})
      assert.equal(result.ok,true,JSON.stringify(result));revision=result.value.configRevision
      assert.equal(result.value.runtime.status,action==='stop'?'stopped':'running')
    }
    const after=await call(a,{action:'list'})
    assert.ok(initial.value.services.every(entry=>after.value.services.some(next=>next.id===entry.id)))
    assert.equal(after.value.services.filter(entry=>entry.id===service.id).length,1)
    const report={...skillReport,passed:true,actualDesktopHost:true,nativeExecutor:true,noServicesToken:true,attach:true,status:true,restart:true,stop:true,start:true,staticArtifactHttp200:true,repeatedAttachSamePid:true,readOnlyDenied:true,port,cleanedUp:true}
    fs.writeFileSync(path.join(home,'desktop-services-result.json'),JSON.stringify(report,null,2))
    console.log('[desktop-services-gate] PASS '+JSON.stringify(report))
    return report
  } finally {
    if(a&&service) {try{const config=await call(a,{action:'get',id:service.id});if(config.ok) await call(a,{action:'stop',id:service.id,expectedRevision:config.value.configRevision})}catch{}}
    for(const handle of handles.reverse()) await handle.dispose()
  }
}

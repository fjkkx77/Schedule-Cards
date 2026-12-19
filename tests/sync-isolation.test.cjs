// 从正式页面取出调度和合并代码，内存控制每一步请求返回次序。
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8').replace(/\r/g,'');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j)};
const turn=()=>new Promise(setImmediate);
function setup(){
  const sent=[],seen=[],clicks={},dom={},urls=[],timers=[];
  let done;
  const s={window:{confirm:()=>true},SYNC_TIMEOUT:10000,sync:{on:true,code:'codeAAA1'},state:{events:[{id:'local'}]},sCode:{value:'codeBBB2'},
    setTimeout(fn,ms){timers.push(ms);return 0},clearTimeout(){},syncAgain:false,syncBusy:false,syncAgainTimer:null,
    syncTimer:null,changeSeq:0, pendingChange:false,gsBroken:false,gsDirty:false,gsFetch:()=>new Promise(r=>done=r),
    gsSafe:f=>f(),gsAdopt:()=>false,saveSync(){},paintFoot(){},syncKick(){},syncIdle(){},
    document:{getElementById(id){return dom[id]??={addEventListener(type,fn){clicks[id]=fn}}}},
    setSync:(...args)=>seen.push(args),pruneExpanded(){},save(){},render(){},syncShort:async()=>{},
    scSyncErr(){},syncTemplates:async()=>{},syncGroups:async()=>{},paintSync(){},
    timedFetch:async(url,o)=>{
      if(o.method==='POST'){
        sent.push(JSON.parse(o.body));
        return {status:200,json:()=>({ok:true,version:2,updatedAt:3,storedAsSent:true})};
      }
      urls.push(url);
      return {status:200,json:()=>({ok:true,version:1,updatedAt:1,doc:{events:[{id:'onlyInA'}]}})};
    }};
  vm.runInNewContext(cut('function mergeEvents(a, b){','function setSync(')+cut('var readSnapshots =','async function gsFetch(')+
    cut('document.getElementById("sOn").addEventListener','document.getElementById("sNow").addEventListener')+
    cut('var templateDirty=false;', '/* 同步请求一律限时'),s);
  return {s,clicks,seen,sent,urls,timers,finish:()=>done({items:[]})};
}
for(const action of ['sOn','sOff','ABA']) test('日程已到、分组还在路上时 '+action,async()=>{
  const {s,sent,seen,clicks,finish,timers}=setup();
  const run=s.syncNow();await turn();assert(s.readSnapshots['']);
  if(action==='ABA'){clicks.sOn();s.sCode.value='codeAAA1';clicks.sOn()}else clicks[action]();
  finish();await run;
  assert.deepEqual(sent,[]);assert.deepEqual(s.state.events,[{id:'local'}]);
  assert.deepEqual(Object.keys(s.readSnapshots),[]);
  assert(!seen.some(([st])=>st==='ok'||st==='error'));
  if(action!=='sOff')assert.equal(timers.at(-1),0);
});
test('关闭清空三个分区，重新开同码不认旧回包',async()=>{
  const {s,clicks}=setup();let resolve;
  s.timedFetch=()=>new Promise(r=>resolve=r);
  const read=s.readSpace('short');
  for(const name of ['','short','groups'])s.readSnapshots[name]={id:'codeAAA1'};
  clicks.sOff();assert.equal(Object.keys(s.readSnapshots).length,0);
  s.syncNow=()=>{};s.sCode.value='codeAAA1';clicks.sOn();
  resolve({status:200,json:()=>({ok:true,version:1,updatedAt:5,space:'short',doc:{events:[]}})});
  await assert.rejects(read,e=>e.kicked===true);
});
test('离开页面后换码，原上传结果不可确认新空间',async()=>{
  const {s,clicks,seen}=setup();let resolve;
  s.pendingChange=true;s.sync.version=1;s.syncNow=()=>{};
  s.timedFetch=()=>new Promise(r=>resolve=r);
  s.flushSync();clicks.sOn();resolve({status:200,json:()=>({ok:true,version:2,updatedAt:100,storedAsSent:true})});
  await turn();assert.equal(s.sync.version,0);assert(!seen.some(([st])=>st==='ok'));
});
test('同一空间原样写入的确认使用发送时的副本',async()=>{
  const {s,urls}=setup();const rows=[{id:'saved'}];
  const upload=s.pushDoc(rows,1);rows[0].id='changed';await upload;
  assert.equal(JSON.parse(s.readSnapshots[''].text)[0].id,'saved');
  await s.readSpace('');assert.match(urls[0],/known=2-3/);
});
test('收到冲突后换码，不得向新空间重试旧数据',async()=>{
  const {s,clicks,sent,finish}=setup();let release;
  const get=s.timedFetch;s.timedFetch=(url,opts)=>{
    if(!opts.method)return get(url,opts);
    sent.push(JSON.parse(opts.body));return sent.length===1?new Promise(r=>release=r):Promise.reject(Error('多余请求'));
  };
  const run=s.syncNow();await turn();finish();await turn();clicks.sOn();
  release({status:409,json:()=>({version:2,doc:{events:[{id:'late'}]}})});
  await run;assert.equal(sent.length,1);assert(!s.state.events.some(e=>e.id==='late'));
});

for (const part of ['short','groups','templates']) test(part+' 迟到的读取不得合并到换码后', async()=>{
  const {s,clicks,sent}=setup();
  let done;
  s.gs={items:[]};s.sc={items:[]};s.syncNow=()=>{};
  s.gsAdopt=s.scSave=()=>{throw Error('旧响应越界')};
  s.readSpace=s.gsFetch=()=>new Promise(r=>done=r);
  vm.runInNewContext(cut('async function syncGroups(pre){','\n}')+'\n}'+cut('async function syncTemplates(){','async function syncShort(){')+cut('async function syncShort(){','\n}')+'\n}',s);
  const run=part==='groups'?s.syncGroups(null):part==='templates'?s.syncTemplates():s.syncShort();
  clicks.sOn();
  done({items:[{id:'old'}],doc:{events:[{id:'old'}]},version:1});
  await assert.rejects(run,e=>e.kicked===true);
  assert.deepEqual(s.sc.items,[]);assert.deepEqual(sent,[]);
});


test('换码取消后，本机已有内容和原目标都保留',()=>{
  const {s,clicks,sent}=setup();s.window.confirm=()=>false;
  clicks.sOn();assert.equal(s.sync.code,'codeAAA1');
  assert.equal(s.sCode.value,s.sync.code);assert.deepEqual(sent,[]);
});
test('模板上传冲突后同时保留另一端新建和本机后续编辑，旧设备不能复活删除项',async()=>{
  const {s}=setup();
  const template=(id,updatedAt)=>({id,title:id,minutes:25,at:'',order:1,updatedAt});
  s.sc={templates:[template('a',2)],templateDeletes:[{id:'old',deletedAt:3,updatedAt:3}]};
  s.validTime=()=>false;s.scSave=()=>true;s.scDrawTemplates=()=>{};
  s.readSpace=async()=>({version:1,doc:{events:[template('old',1)]}});
  let writes=0;
  s.pushDoc=async(list,v,space)=>{
    assert.equal(space,'templates');writes++;
    if(writes===1){
      s.sc.templates=[template('a',4)];
      return {conflict:true,version:2,doc:{events:[template('b',3),template('old',1)]}};
    }
    assert.equal(v,2);assert.equal(list.find(x=>x.id==='a').updatedAt,4);
    assert.equal(list.find(x=>x.id==='old').deletedAt,3);assert.ok(list.some(x=>x.id==='b'));
    return {version:3};
  };
  vm.runInNewContext(cut('function validTemplateDelete(t){','function scSaveTemplate(warn){')+cut('async function syncTemplates(){','async function syncShort(){'),s);
  await s.syncTemplates();assert.equal(writes,2);assert.equal(s.sync.templateVersion,3);
  assert.equal(s.sc.templates.length,2);assert.equal(s.sc.templateDeletes.length,1);
});

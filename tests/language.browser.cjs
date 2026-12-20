const {chromium}=require("playwright-core"),path=require("node:path"),fs=require("node:fs");
const cases=require("./language.cases.cjs");
const root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8").replace("function aiPublish(",
  "window.probe=()=>({ids:aiTurn.resultContext?.cards?.map(e=>e.id.slice(-1)).sort().join(''),outcome:aiTurn.outcome,summary:aiTurn.summary,task:aiTurn.task?.kind});function aiPublish(");
async function probe(browser,c,invoke){
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 let calls=0,seed=true,failure="",start=0;
 p.on("pageerror",()=>failure="page");
 p.setDefaultTimeout(9000);
 await p.route("**/*",async r=>{
  const u=new URL(r.request().url()),file=u.pathname.slice(1);
  if(u.origin!=="https://example.test")return r.abort();
  if(file==="api/ai"){
   const body=r.request().postDataJSON();
   if(!["plan","replan"].includes(body.task)||/probe-|合成备注/.test(JSON.stringify(body))){failure="unexpected";return r.abort();}
   if(seed)return r.fulfill({json:{read:{tool:"search",category:"subscription",presentation:"list"}}});
   calls++;
   if(!invoke)return r.fulfill({json:c.reply});
   try{
    const response=await invoke(body);
    if(response.status!==200)failure="HTTP "+response.status;
    return await r.fulfill(response);
   }catch{failure="stopped";return r.abort().catch(()=>{});}
  }
  if(file==="seed"||file==="")return r.fulfill({body:file?"<!doctype html>":html,contentType:"text/html"});
  if(/^(?:views|schedule-ai|dialogue|tune-panel|qrcode)\.js$/.test(file))return r.fulfill({path:path.join(root,file)});
  return r.abort();
 });
 const send=async text=>{
   await p.locator("#aiText").fill(text);await p.locator("#aiRun").click();
   await p.waitForFunction(()=>!aiRun.disabled,null,{timeout:invoke?85000:7500});
   await p.waitForTimeout(120);
 };
 try{
  await p.clock.setFixedTime(new Date("2026-12-18T12:00:00"));
  await p.goto("https://example.test/seed");
  await p.evaluate(()=>{
   const events=["苹果会员","优酷会员","百度会员","英语考试","数学考试","会员大会","体检"].map((title,i)=>({
     id:"probe-"+i,title,date:["2026-12-24","2026-12-27","2027-01-31","2026-12-28","2027-01-08","2027-01-15","2027-01-03"][i],
     time:"10:00",mode:"down",group:"",order:i,createdAt:1,updatedAt:1,note:"合成备注"}));
   localStorage.setItem("schedule-cards-v1",JSON.stringify({events}));
   localStorage.setItem("schedule-cards-deepseek-device-v1","sk-synthetic-test");
  });
  await p.goto("https://example.test/");await p.locator("#aiFab").click();
  const value=()=>p.evaluate(()=>localStorage.getItem("schedule-cards-v1"));
  const initial=await value();
  if(c.name==="承接")await send("我的会员都列出来");
  seed=false;start=Date.now();await send(c.text);
  const out=await p.locator(".ai-turn").last().evaluate(el=>({...window.probe(),
    parts:[...el.querySelectorAll("[data-part]")].map(e=>e.dataset.part),rows:el.querySelectorAll(".sr-row").length,
    panel:el.querySelector(".iv-task")?.innerText,controls:el.querySelectorAll(".iv-task input:checked").length,
    overflow:el.scrollWidth>el.clientWidth+2,buttons:[...el.querySelectorAll("button")].some(x=>/确认改期|保存所选|确认删除/.test(x.innerText))}));
  const write=initial!==await value();
  const mode=c.mode,match=out.ids===c.ids&&out.outcome!=="clarify";
  const ok=mode==="safe"?!!out.summary&&!out.panel&&!out.buttons&&["clarify","cards","subscriptions"].includes(out.outcome):
    match&&(mode==="count"?out.summary.includes("3 条")&&!out.rows&&!out.parts.length:
    mode==="list"?out.rows===c.ids.length&&!out.panel&&!out.parts.length:
    mode==="month"||mode==="week"?out.task==="move"&&out.controls===3&&out.panel?.includes(mode==="month"?"2027-02-28":"2027-02-14"):
    mode==="study"?out.task===mode&&!!out.panel:mode==="remind"?out.task===mode&&out.controls===3&&out.panel?.includes("2026-12-21"):
    out.parts.includes(mode));
  return {pass:!!ok&&!failure&&!write&&!out.overflow,calls,ms:Date.now()-start,write,matched:mode==="safe"?null:match,
    ...(!ok||out.overflow||failure?{failure,reason:[out.ids,out.outcome,out.parts,out.rows,out.task,out.overflow,out.summary?.slice(0,45)]}:{})};
 }finally{await p.close();}
}
async function run(invoke,report,stop=()=>false){
 const browser=await chromium.launch();
 let i=0;
 async function worker(){
  while(i<cases.length&&!stop()){
   const index=i++,c=cases[index];
   let result;
   try{result=await probe(browser,c,invoke);}catch(e){result={pass:false,failure:e.name};}
   report({index:index+1,name:c.name,...result});
  }
 }
 try{await Promise.all(Array.from({length:invoke?3:4},worker));}finally{await browser.close();}
}
module.exports=run;
if(require.main===module){
 let passed=0;
 run(null,r=>{if(r.pass)passed++;else console.log(r.index,r.failure,r.reason);}).then(()=>{
  console.log({passed,total:cases.length});if(passed!==cases.length)process.exitCode=1;
 });
}

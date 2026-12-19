// Two isolated browsers use the production handler with an in-memory Redis substitute.
const {chromium,webkit}=require("playwright-core");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,"..");
function storage(){
 const db=new Map(),module={exports:{}},stats={reads:0,writes:0,unchanged:0,fail:false};
 const fetch=async(_,opts)=>{
   const [op,script,,key,base,next]=JSON.parse(opts.body);
   const raw=db.get(op==="GET"?script:key)||null,cur=JSON.parse(raw);
   let result=raw;
   if(op==="EVAL"&&script.includes("redis.call('SET'")){
     if((cur?.version||0)!==+base)result=[0,cur?.version||0,raw||""];
     else{db.set(key,next);result=[1,+base+1];if(key.startsWith("sched:templates:"))stats.writes++;}
   }else if(op==="EVAL"&&cur?.version===+base&&cur.updatedAt===+next){result="same";stats.unchanged++;}
   return {ok:true,json:async()=>({result})};
 };
 vm.runInNewContext(fs.readFileSync(path.join(root,"api/sync.js"),"utf8"),{require,module,Buffer,fetch,process:{env:{KV_REST_API_URL:"https://storage.invalid",KV_REST_API_TOKEN:"synthetic"}}});
 return {stats,route:async r=>{
   const request=r.request(),url=new URL(request.url()),file=url.pathname.slice(1)||"index.html";
   if(file==="seed")return r.fulfill({contentType:"text/html",body:"<!doctype html>"});
   if(file==="api/sync"){
     const req={query:Object.fromEntries(url.searchParams),method:request.method(),body:request.postData()};
     if(req.query.space==="templates"){
       stats.reads++;
       if(stats.fail)return r.fulfill({status:503,json:{error:"offline"}});
     }
     let status,body;
     await module.exports(req,{setHeader(){},status(s){status=s},end(text){body=text}});
     return r.fulfill({status,contentType:"application/json",body});
   }
   if(["index.html","views.js","schedule-ai.js","dialogue.js","qrcode.js","tune-panel.js"].includes(file))return r.fulfill({path:path.join(root,file)});
   return r.abort();
 }};
}
async function pair(browser,width){
 const {stats,route}=storage(),errors=[];
 const key="schedule-cards-short-v1";
 async function device(w,seed){
   const touch=w<700,p=await browser.newPage({viewport:{width:w,height:800},hasTouch:touch,isMobile:touch});
   p.setDefaultTimeout(6500);p.on("pageerror",e=>errors.push(e.message));await p.route("**/*",route);
   const hit=async s=>p.locator(s).first()[touch?"tap":"click"]();
   const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   const connect=()=>p.evaluate(()=>window.dispatchEvent(new Event("online")));
   await p.goto("https://schedule.test/seed");
   await p.evaluate(({key,seed})=>{
     localStorage.setItem("schedule-cards-sync-v1",JSON.stringify({on:true,code:"pairtest123"}));
     localStorage.setItem("schedule-cards-v1",JSON.stringify({events:[]}));
     localStorage.setItem(key,JSON.stringify({items:[],templates:seed}));
   },{key,seed});
   await p.goto("https://schedule.test/");await hit("#scBtn");
   return {p,hit,read,connect};
 }
 const legacy={id:"legacy",title:"专注",at:"",minutes:25,note:"阅读",color:"#ef4d4d"};
 const a=await device(1280,[legacy]);let b;
 try{
   await a.p.waitForTimeout(800);
   b=await device(width,[]);
   await b.p.waitForTimeout(800);
   assert.equal(await b.p.locator(".sc-launch").count(),1,"另一端应收到旧模板");
   assert.ok(!(await b.p.locator(".sc-template-head").innerText()).includes("本机"));
   assert.equal((await b.read()).items.length,0);
   const item=(await b.read()).templates[0];
   for(const k of Object.keys(legacy))assert.equal(item[k],legacy[k]);
   await b.hit(".sc-launch");const started=(await b.read()).items[0];
   assert.equal(started.target-started.startAt,1500000);
   await b.hit(".sc-template-more");await b.hit("#cmOpts button");await b.p.fill("#scM","35");await b.hit("#scStart");
   await b.p.waitForTimeout(1100);await a.connect();
   await a.p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).templates[0]?.minutes===35,key);
   assert.deepEqual((await b.read()).items[0],started);
   stats.fail=true;
   await a.hit("#scNewTemplate");await a.p.fill("#scTitle","晨读");await a.hit('label[for="scKindAt"]');
   await a.hit("#scClock");
   const wheels=a.p.locator(".sc-wheel");
   for(const digit of "08")await wheels.first().press(digit);
   for(const digit of "30")await wheels.last().press(digit);
   assert.equal(await a.p.inputValue("#scAt"),"08:30");await a.hit("#scStart");
   await a.p.waitForFunction(()=>document.body.innerText.includes("模板同步失败"));
   assert.equal((await a.read()).templates.length,2);
   stats.fail=false;await a.connect();await a.p.waitForTimeout(650);await b.connect();
   await b.p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).templates.some(t=>t.at==="08:30"),key);
   await b.hit(".sc-template-more");await b.hit("#cmOpts button:last-child");await b.hit("#askOk");
   await b.p.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
   await b.p.waitForTimeout(450);await a.connect();
   await a.p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).templates.length===1,key);
   assert.equal((await a.read()).templates[0].title,"晨读");
   const count=stats.writes;
   await a.p.reload();await a.p.waitForTimeout(550);
   for(let i=0;i<3;i++){await b.connect();await b.p.waitForTimeout(350);}
   assert.equal((await a.read()).templates.length,1);assert.equal((await b.read()).templates.length,1);
   assert.equal(stats.writes,count);assert.ok(stats.unchanged>0);
   assert.deepEqual((await b.read()).items[0],started);
   assert.ok(await b.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);console.log(width,"PASS",stats);
 }finally{await a.p.close();await b?.p.close()}
}
(async()=>{for(const engine of [chromium,webkit]){
 const b=await engine.launch(engine===webkit?{executablePath:process.env.SC_WEBKIT}:{});
 try{console.log(engine.name());const results=await Promise.allSettled((process.argv[2]?[+process.argv[2]]:[320,390,430,1280]).map(w=>pair(b,w)));
 for(const r of results)if(r.status==="rejected"){console.error(r.reason);process.exitCode=1}}
 finally{await b.close()}
}})().catch(e=>{console.error(e);process.exitCode=1});

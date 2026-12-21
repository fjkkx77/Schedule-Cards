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
async function stackTest(browser,width){
 const touch=width<700,p=await browser.newPage({viewport:{width,height:850},hasTouch:touch,isMobile:touch});
 const hit=s=>p.locator(s).first()[touch?"tap":"click"]();
 p.setDefaultTimeout(5000);
 try{
   await p.route("**/*",storage().route);
   await p.goto("https://schedule.test/seed");
   await p.evaluate(()=>{
     localStorage.setItem("schedule-cards-v1",JSON.stringify({events:["g","a","r"].map((title,i)=>({
       title,id:"item"+i,mode:"up",date:"2026-09-12",group:"学习",createdAt:1,updatedAt:2,color:"#ef4d4d"
     }))}));
     localStorage.setItem("schedule-cards-short-v1",JSON.stringify({items:[],templates:["g","a","r"].map((title,i)=>({
       title,id:"t"+i,minutes:300,at:"",note:"",color:["#ef4d4d","#efa040","#ef4d4d"][i]
     }))}));
   });
   await p.goto("https://schedule.test/");
   const home='#board .stack[data-group="学习"]';
   const open=await p.locator(home).evaluate(el=>el.classList.contains("is-open"));
   await hit("#board .group-head .g-main");
   assert.equal(await p.locator(home).evaluate(el=>el.classList.contains("is-open")),!open);
   await hit("#scBtn");
   const stack=p.locator("#scTemplates");
   const before=(await stack.boundingBox()).height;
   await hit("#scTemplateToggle .g-chev");await p.waitForTimeout(950);
   const after=(await stack.boundingBox()).height;
   const top=await stack.evaluate(el=>el.firstElementChild.offsetHeight);
   assert.equal(after,top+24);
   assert.ok(before>after);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await stack[touch?"tap":"click"]({position:{x:100,y:after-5}});
   await p.waitForTimeout(950);
   assert.equal((await stack.boundingBox()).height,before);
   assert.equal(await p.locator(".sc-launch").count(),3);
   await hit(".sc-launch");
   assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("schedule-cards-short-v1")).items.length),1);
   await p.locator(".sc-launch strong").first().evaluate(el=>el.textContent="超长模板名称".repeat(18));
   await hit("#scTemplateToggle");await p.waitForTimeout(950);
   assert.equal((await stack.boundingBox()).height,after);
   await hit("#scTemplateToggle");await p.waitForTimeout(950);
   const rows=await p.locator(".sc-template").evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()));
   assert.ok(rows[0].bottom<=rows[1].top&&rows[1].bottom<=rows[2].top);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   console.log("stack",width,before,after);
 }finally{await p.close()}
}
async function pair(browser,width){
 await stackTest(browser,width);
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
   for(const create of [true,false]){
     if(create)await b.hit("#scNewTemplate");
     else {await b.hit(".sc-template-more");await b.hit("#cmOpts button");}
     await b.p.fill("#scTitle","取消模板修改");await b.hit("#scCancel");
     assert.ok(await b.p.isHidden("#dcMask") && await b.p.isHidden("#scMask"),"取消模板直接关闭");
     assert.deepEqual((await b.read()).templates,[item]);
   }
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
   const toggle="#scTemplateToggle",stack="#scTemplates";
   assert.equal(await b.p.locator(toggle).count(),1,"常用模板应该能折叠");
   const height=async()=> (await b.p.locator(stack).boundingBox()).height;
   const expanded=await height();
   await b.hit(toggle);await b.p.waitForTimeout(850);
   assert.equal(await b.p.getAttribute(toggle,"aria-expanded"),"false");
   const folded=await height();assert.ok(folded<expanded);
   await b.p.reload();await b.p.waitForTimeout(650);
   assert.equal(await b.p.getAttribute(toggle,"aria-expanded"),"false");
   assert.equal(await height(),folded);
   await b.hit(stack);await b.p.waitForTimeout(850);
   assert.equal(await b.p.getAttribute(toggle,"aria-expanded"),"true");
   assert.equal(await height(),expanded);
   assert.deepEqual((await b.read()).items,[started]);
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

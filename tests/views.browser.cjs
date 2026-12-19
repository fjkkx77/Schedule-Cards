// Synthetic records only. No external requests. SC_OLD tests the previous site.
const {chromium,webkit}=require('playwright-core'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.SC_OLD||path.resolve(__dirname,'..');
async function verify(b,width,engine){
 const touch=width<700;
 const p=await b.newPage({viewport:{width,height:width===320?660:850},isMobile:touch,hasTouch:touch,colorScheme:width===430?'dark':'light'});
 const errors=[],calls=[];
 p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4500);
 let reply;
 await p.route("**/*",r=>{
   const f=new URL(r.request().url()).pathname.slice(1)||"index.html";
   if(f==="api/ai"){const body=r.request().postDataJSON();calls.push(body);
     if(body.previewStream&&reply.rows){
       const raw=JSON.stringify({rows:reply.rows,read:reply.read});
       const parts=[...raw].map(content=>"data: "+JSON.stringify({choices:[{delta:{content}}]}));
       parts.push('data: {"choices":[{"finish_reason":"stop"}]}','data: [DONE]');
       return r.fulfill({contentType:"text/event-stream",body:parts.join("\n\n")});
     }
     return r.fulfill({json:reply});}
   if(f==="seed")return r.fulfill({body:'<title>seed</title>',contentType:"text/html"});
   if(["index.html","views.js","tune-panel.js","qrcode.js","schedule-ai.js","dialogue.js"].includes(f))return r.fulfill({path:path.join(root,f)});
   return r.abort();
 });
 const hit=async el=>await (typeof el==="string"?p.locator(el):el)[touch?"tap":"click"]();
 const last=p.locator(".ai-turn").last(),button=name=>last.getByRole("button",{name,exact:true});
 const send=async(text,data)=>{
   reply=data;await p.locator("#aiText").fill(text);await hit("#aiRun");
   await p.waitForFunction(()=>!aiRun.disabled);await p.waitForTimeout(240);
 };
 const check=async()=>{
   assert.deepEqual(errors,[]);
   const edge=await p.locator('#aiTopic').evaluate(el=>el.getBoundingClientRect().right-innerWidth);
   assert.ok(edge<=0,'最近结果超出屏幕 '+edge);
   assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll(".ai-turn:last-child,.iv-root,.iv-part,#srList")].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>e.className)),[]);
 };
 const snap=async name=>{
   await check();
   if(engine==="chromium"&&process.env.SC_SHOTS)await p.screenshot({path:path.join(process.env.SC_SHOTS,width+"-"+name+".png")});
 };
 const read={tool:"search",presentation:"list",category:"subscription"};
 try{
   await p.clock.setFixedTime(new Date("2026-12-18T12:00:00"));
   await p.goto("https://example.test/seed");
   await p.evaluate(()=>{
     const events=["优酷会员","苹果会员","腾讯会员","网易会员","百度会员","芒果会员"].map((title,i)=>({
       id:"private-id"+i,title,date:["2026-12-19","2026-12-21","2027-01-03","2027-01-10","2027-01-17","2027-02-15"][i],
       time:"12:00",group:i===1?"名字很长的会员组":"订阅",order:i,createdAt:1,updatedAt:1,mode:"down",note:"私人备注"
     }));
     localStorage.setItem("schedule-cards-v1",JSON.stringify({events}));
     localStorage.setItem("schedule-cards-deepseek-device-v1","sk-synthetic-test");
   });
   await p.goto("https://example.test/");await hit("#aiFab");await p.waitForTimeout(320);
   if(process.env.SC_PLAIN){
     await send("会员",{read});
     await p.waitForTimeout(750);await snap(process.env.SC_OLD?"原列表":"新列表");
     return;
   }
   await send("对比本月和下月的会员",{read:{...read,windowText:"本月和下月"},rows:[["compare"],["list"]]});
   const rows=last.locator(".iv-list .sr-row");
   assert.equal(calls[0].previewStream,true);
   assert.equal(await rows.count(),5);assert.equal(await last.locator(".iv-bin").count(),2);
   assert.match(await last.innerText(),/50%/);await snap("月份对比");
   await hit(last.locator(".iv-bin").last());assert.equal(await rows.count(),3);
   assert.equal(calls.length,1);await snap("筛选后");
   await send("在最前面加日历",{edit:[["before","calendar","compare"]]});
   assert.deepEqual(calls.at(-1).currentRows,[["compare"],["list"]]);
   assert.equal(await rows.count(),3);
   assert.match(await last.locator(".iv-nav").first().innerText(),/2027 年 1 月/);
   await snap("日历");
   await hit(button("撤销布局"));assert.equal(await last.locator(".iv-calendar").count(),0);
   await hit(button("收藏工具"));
   await last.getByPlaceholder("常用工具名称").fill("月度分析");await hit(button("保存到常用工具"));
   assert.match(await last.innerText(),/已收藏/);
   await send("第一张几点",{read:{tool:"select",refs:[2],position:1,answer:"time"}});
   assert.match(await last.innerText(),/腾讯会员/);
   assert.doesNotMatch(JSON.stringify(calls),/私人备注|private-id|腾讯会员/);
   await p.evaluate(()=>{
     const data=JSON.parse(localStorage.getItem("schedule-cards-v1"));data.events.shift();
     localStorage.setItem("schedule-cards-v1",JSON.stringify(data));
   });
   await p.reload();await hit("#aiFab");await hit(p.getByRole("button",{name:"月度分析"}));
   assert.equal(await rows.count(),4);
   await send("增加工具",{edit:[["add","create"],["add","ring.group"],["add","line.month"],["add","heat.weekday"],["add","table.status"],["add","week"]]});
   await check();assert.equal(await last.locator(".iv-ring").count(),1);
   await last.getByPlaceholder("日程名称").fill("学习计划");
   await send("删除趋势图",{edit:[["remove","line.month"]]});
   assert.equal(await last.getByPlaceholder("日程名称").inputValue(),"学习计划");
   await send("无效布局",{edit:[["add","<img onerror=x>"]]});
   assert.match(await last.innerText(),/保留上一次布局/);
   await last.getByLabel("安排日期").fill("2027-01-12");await hit(button("核对草稿"));
   assert.match(await last.innerText(),/学习计划/);
   await send("查看全部会员",{read,rows:[["unsafe"]]});
   assert.equal(await last.locator(".sr-row").count(),5);
   assert.match(await last.innerText(),/切换为清单/);
   await hit(button("调整条件"));await hit(button("组合视图"));await check();
   assert.equal(await rows.count(),5);
   await hit(button("选择卡片"));await hit(last.locator(".ai-checklist input").first());
   await send("把数量和最近日程分开",{edit:[["before","total","next"]]});
   assert.equal(await last.locator(".ai-checklist input:checked").count(),1);
   await check();
   await send("按月统计并显示时间范围",{read,rows:[["range"],["actions"],["list"]]});
   await hit(button("30 天"));
   assert.equal(await rows.count(),4);
   await hit(button("选择并移组"));
   assert.equal(await last.locator(".ai-checklist input").count(),4);
   await send("按月显示折线图",{read});
   assert.equal(await last.locator("polyline").count(),1);
   await hit(button("编辑布局"));await check();
   await send("只要清单",{read,rows:[["list"]]});
   assert.equal(await last.locator(".iv-root").count(),0);
   await hit(button("调整条件"));await hit(button("组合视图"));
   await hit(button("按天查看"));assert.equal(await last.locator('[data-part="timeline"]').count(),1);
   await hit(button("清单查看"));assert.equal(await rows.count(),5);
   await send("再加一行摘要",{edit:[["before","summary","list"]]});
   await send("不清楚",{intent:"clarify",reason:"details"});
   const recovery=button("恢复上次界面");
   await recovery.scrollIntoViewIfNeeded();
   const excess=await recovery.evaluate(async el=>{
     el.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,pointerType:"touch"}));
     const peak=Math.max(1,...el.getAnimations().flatMap(anim=>anim.effect.getKeyframes().map(frame=>Number(frame.scale)||1)));
     const container=el.closest("#srList"),rect=el.getBoundingClientRect(),right=container.getBoundingClientRect().left+container.clientWidth;
     el.dispatchEvent(new PointerEvent("pointercancel",{bubbles:true,pointerType:"touch"}));
     return Math.max(0,rect.right+(peak-1)*rect.width/2-right);
   });
   assert.ok(excess<1,"恢复按钮动画越界 "+excess);
   await hit(button("恢复上次界面"));assert.equal(await last.locator('[data-part="summary"]').count(),1);
   await check();
   await hit("#aiNewChat");
   const drop=p.locator("#ivShelf").getByRole("button",{name:"移除"});
   assert.equal(await p.locator(".iv-shelf").count(),1);
   await hit(drop);await hit("#askCancel");await hit(drop);await hit("#askOk");
   assert.equal(await p.locator("#ivShelf button").count(),0);
   assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("schedule-cards-v1")).events.length),5);
   console.log(engine,width,"OK",calls.length);
 }catch(e){console.log(engine,width,errors,(await last.innerText({timeout:300}).catch(()=>"")).slice(0,330));throw e;}
 finally{await p.close();}
}
(async()=>{
 for(const engine of ["chromium","webkit"]){
   const b=await ({chromium,webkit})[engine].launch(engine==="webkit"&&process.env.SC_WEBKIT?{executablePath:process.env.SC_WEBKIT}:{});
   try{await Promise.all((process.argv[2]?[+process.argv[2]]:[320,390,430,1280]).map(w=>verify(b,w,engine)));}
   finally{await b.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});

const assert=require("node:assert/strict");
const {chromium,webkit}=require("playwright-core");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
async function test(browser,type,width){
 const touch=width<600, id=type+"-"+width;
 const p=await browser.newPage({viewport:{width,height:width===320?640:850},hasTouch:touch,isMobile:touch,colorScheme:width===430?"dark":"light"});
 p.setDefaultTimeout(9000);
 const errors=[],calls=[];let response;
 p.on("pageerror",e=>errors.push(e.message));
 await p.route("**/*",r=>{
   const name=new URL(r.request().url()).pathname.slice(1)||"index.html";
   if(name==="api/ai"){
     const body=r.request().postDataJSON();calls.push(body);
     return r.fulfill({json:typeof response==="function"?response(body):response});
   }
   if(name==="seed")return r.fulfill({body:"<title>seed</title>",contentType:"text/html"});
   if(name==="index.html"){
     const html=require("node:fs").readFileSync(path.join(root,name),"utf8");
     return r.fulfill({contentType:"text/html",body:html.replace('startSyncLoops();',
       'window.inspectSchedule=()=>({state,gs,gsDirty,scFind,liveEvents,aiFrames,STORE_KEY,GS_KEY});startSyncLoops();')});
   }
   if(["dialogue.js","schedule-ai.js","tune-panel.js","qrcode.js","views.js"].includes(name))return r.fulfill({path:path.join(root,name)});
   return r.abort();
 });
 const hit=selector=>(typeof selector==="string"?p.locator(selector):selector)[touch?"tap":"click"]();
 const wait=ms=>p.waitForTimeout(ms);
 const shot=async name=>{if(process.env.SC_SHOTS&&type==="chromium"){await wait(320);await p.screenshot({path:path.join(process.env.SC_SHOTS,id+"-"+name+".png")})}};
 const last=p.locator(".ai-turn").last(),btn=name=>last.getByRole("button",{name,exact:true});
 const send=async(q,r)=>{response=r;await p.locator("#aiText").fill(q);await hit("#aiRun");await p.waitForFunction(()=>!aiRun.disabled);await wait(120)};
 const quota=on=>p.evaluate(on=>{
   if(!window.write)window.write=Storage.prototype.setItem;
   Storage.prototype.setItem=on?function(k,v){
     if(["schedule-cards-v1","schedule-cards-short-v1"].includes(k))throw new DOMException("quota","QuotaExceededError");
     return window.write.call(this,k,v);
   }:window.write;
 },on);
 const current=()=>p.evaluate(()=>{const {state,gs,gsDirty,STORE_KEY,GS_KEY}=inspectSchedule();return JSON.stringify([state.events,gs.items,gsDirty,state.expanded,localStorage.getItem(STORE_KEY),localStorage.getItem(GS_KEY)])});
 const seed=async()=>{
   await p.goto("https://example.test/seed");
   await p.evaluate(()=>{
     localStorage.clear();
     const now=Date.now();
     localStorage.setItem("schedule-cards-short-v1",JSON.stringify({items:["Gemini","g","长标题".repeat(10)].map((title,i)=>({id:"s"+i,title,target:now+3600000*(i+1),startAt:now,createdAt:now,updatedAt:now,note:i?"重要 "+("测试abc".repeat(20)):""}))}));
     localStorage.setItem("schedule-cards-v1",JSON.stringify({events:["优酷会员","苹果会员","腾讯会员","理发"].map((title,i)=>({title,id:"a"+i,date:"2026-12-"+[19,23,30,27][i],time:"12:00",group:i===3?"学习":"订阅",mode:"down",order:i,updatedAt:i+1,createdAt:i+1}))}));
     localStorage.setItem("schedule-cards-deepseek-device-v1","sk-synthetic-tests");
   });
   await p.goto("https://example.test/");
 };
 try{
   await seed();
   const beforeCancel=await current();
   await hit("#addBtn");await p.fill("#fTitle","不保存的新日程");
   await p.keyboard.press("Escape");assert.ok(await p.isVisible("#dcSave"));await hit("#dcKeep");
   await hit("#fCancel");
   assert.ok(await p.isHidden("#mask") && await p.isHidden("#dcMask"),"明确取消新日程直接关闭");
   assert.equal(await current(),beforeCancel);
   await hit("#scBtn");await wait(300);
   const card=p.locator('[data-sc="s0"]');
   const stamp=await p.evaluate(()=>inspectSchedule().scFind("s0").target);
   if(touch&&type==="chromium"){
     const session=await p.context().newCDPSession(p),b=await card.boundingBox();
     for(let i=0;i<=10;i++)await session.send("Input.dispatchTouchEvent",{type:i?"touchMove":"touchStart",touchPoints:[{x:b.x+b.width*(.86-.073*i),y:b.y+32}]});
     await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
     await wait(550);await shot("左滑");
     assert.deepEqual(await p.locator("#scList .lsw-acts button").allTextContents(),["备注","删除"]);
     await hit(p.locator("#scList .lsw-acts button").filter({hasText:"备注"}));
     assert.equal(await p.evaluate(()=>document.activeElement.id),"scNote");
   }else await hit(card.locator('.sc-name'));
   const note="切到第二个账号\n明天再看";
   await p.locator("#scNote").fill(note);
   const outside=async()=>{
     const sheet=await p.locator("#scSheet").boundingBox();
     if(touch){assert.ok(sheet.y>2);await p.touchscreen.tap(width/2,sheet.y/2);}
     else await p.mouse.click(16,300);
   };
   const checkPrompt=async()=>{
     assert.ok(await p.isVisible("#dcSave"),"退出倒计时前应能保存");
     assert.equal(await p.innerText("#dcSave"),"保存倒计时");
     assert.ok(await p.locator("#scSheet").evaluate(el=>el.inert));
     assert.ok(await p.locator("#dcSheet").evaluate(el=>el.scrollWidth<=el.clientWidth));
   };
   await outside();await checkPrompt();await hit("#dcKeep");
   assert.equal(await p.inputValue("#scNote"),note);
   await p.keyboard.press("Escape");await checkPrompt();await p.keyboard.press("Escape");
   assert.equal(await p.inputValue("#scNote"),note);
   if(touch&&type==="chromium"){
     await p.locator("#scSheet").evaluate(el=>{document.activeElement.blur();el.scrollTop=0});
     const title=await p.locator("#scSheetTitle").boundingBox();
     const s=await p.context().newCDPSession(p);
     for(let i=0;i<=12;i++)await s.send("Input.dispatchTouchEvent",{type:i?"touchMove":"touchStart",touchPoints:[{x:width/2,y:title.y+10+18*i}]});
     await s.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
     await checkPrompt();await hit("#dcKeep");await wait(360);
   }
   await quota(true);await outside();await checkPrompt();await hit("#dcSave");assert.ok(await p.locator("#scMask").isVisible());
   assert.equal(await p.locator("#scNote").inputValue(),note);
   assert.ok(await p.isVisible("#scSaveError"));
   await quota(false);await outside();await hit("#dcSave");await wait(330);await p.reload();await wait(350);
   if(!await card.isVisible())await hit("#scBtn");
   await card.waitFor();assert.equal(await p.evaluate(()=>inspectSchedule().scFind("s0").target),stamp);
   assert.equal(await p.evaluate(()=>inspectSchedule().scFind("s0").note),note);
   assert.equal(await card.locator(".sc-note").textContent(),note);
   assert.ok(await card.locator(".sc-note").evaluate(el=>{
     const style=getComputedStyle(el);
     return el.childElementCount===0 && style.backgroundColor!=="rgba(0, 0, 0, 0)" &&
       parseFloat(style.fontSize)>=15 && el.getBoundingClientRect().width>0;
   }),"备注应有同色底，只有文字");
   assert.ok(await p.locator(".sc-note").evaluateAll(nodes=>nodes.every(el=>
     el.getBoundingClientRect().right<=el.closest(".sc-main").getBoundingClientRect().right+1)));
   assert.ok(await p.evaluate(()=>Array.from(document.querySelectorAll(".sc-top")).every(row=>{
     const [left,right]=[row.querySelector(".sc-title"),row.querySelector(".sc-sub")].map(el=>el.getBoundingClientRect());
     return left.right<=right.left+1||left.bottom<=right.top+1;
   })&&document.documentElement.scrollWidth<=innerWidth));
   await shot("备注");await hit(card.locator('.sc-name'));await p.locator("#scNote").fill("");await hit("#scCancel");
   assert.ok(await p.isHidden("#dcMask"),"明确取消编辑倒计时后不再询问");
   assert.ok(await p.isHidden("#scMask"));
   await hit("#addBtn");await p.fill("#scTitle","取消新建");await hit("#scCancel");
   assert.ok(await p.isHidden("#dcMask") && await p.isHidden("#scMask"));
   assert.equal(await p.locator("#scList [data-sc]").count(),3);
   assert.equal(await p.evaluate(()=>inspectSchedule().scFind("s0").note),note);
   await hit(card.locator('.sc-name'));await p.locator("#scNote").fill("");await hit("#scStart");
   assert.equal(await card.locator(".sc-note").count(),0);
   await hit(card.locator('.sc-name'));await outside();assert.ok(!await p.isVisible("#scMask"));
   await hit("#addBtn");await p.fill("#scTitle","临时草稿");await outside();await checkPrompt();
   await hit("#dcDrop");assert.equal(await p.locator("#scList [data-sc]").count(),3);
   const order=()=>p.locator("#scList [data-sc]").evaluateAll(nodes=>nodes.map(n=>n.dataset.sc));
   const drag=async(cancel=false)=>{
     const first=await p.locator("#scList [data-sc]").first().boundingBox(),second=await p.locator("#scList [data-sc]").nth(1).boundingBox();
     const x=first.x+first.width/2,y=first.y+first.height/2,end=second.y+second.height/2;
     if(touch){
       const s=await p.context().newCDPSession(p);
       const event=(type,touchPoints)=>s.send("Input.dispatchTouchEvent",{type,touchPoints});
       await event("touchStart",[{x,y}]);await wait(550);
       for(let i=1;i<=8;i++)await event("touchMove",[{x,y:y+(end-y)*i/8}]);
       await event(cancel?"touchCancel":"touchEnd",[]);
     }else{
       await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,end,{steps:9});
       if(cancel)await p.mouse.move(x+first.width,end);
       await p.mouse.up();
     }
     await wait(700);
   };
   if(!touch||type==="chromium"){
     await drag();assert.deepEqual(await order(),["s1","s0","s2"]);
     assert.ok(!await p.locator("#scMask").isVisible());
     await drag(true);assert.deepEqual(await order(),["s1","s0","s2"]);
     await p.reload();await wait(300);if(!await card.isVisible())await hit("#scBtn");
     assert.deepEqual(await order(),["s1","s0","s2"]);
     assert.equal(await p.evaluate(()=>inspectSchedule().scFind("s0").target),stamp);
     if(!touch){
       await card.click({button:"right"});await shot("右键");
       assert.deepEqual(await p.locator("#cmOpts > .cm-group").evaluateAll(groups=>
         groups.map(g=>Array.from(g.children,b=>b.dataset.act))),[["pin","note","edit"],["later","ack"]]);
       assert.equal(await p.locator("#cmOpts > .danger").count(),1);
       assert.equal(await p.locator("#cmOpts .cm-tools .cm-ic").evaluateAll(icons=>
         new Set(icons.map(icon=>getComputedStyle(icon).color)).size),3);
       const action=label=>p.locator("#cmOpts").getByText(label,{exact:true});
       await hit(action("备注"));assert.equal(await p.evaluate(()=>document.activeElement.id),"scNote");await hit("#scCancel");
       await card.click({button:"right"});await hit(action("删除"));await hit("#scCfCancel");
       assert.equal((await order()).length,3);
       await card.click({button:"right"});await hit(action("置顶"));assert.equal((await order())[0],"s0");
       await card.click({button:"right"});await hit(action("取消置顶"));
       const act=async label=>{await card.click({button:"right"});await hit(action(label))};
       await act("延后 10 分钟");assert.equal(await p.evaluate(()=>inspectSchedule().scFind("s0").target),stamp+600000);
       await act("提前完成");await hit("#scList .sc-fold");
       assert.equal(await card.getAttribute("data-lane"),"done");
       await act("再来一次");assert.equal(await card.getAttribute("data-lane"),"run");
       await act("删除");await hit("#scCfOk");
       assert.ok(!(await order()).includes("s0"));
     }else{
       const s=await p.context().newCDPSession(p);
       for(const label of ["置顶","取消置顶"]){
         const b=await card.boundingBox();
         for(let i=0;i<=10;i++)await s.send("Input.dispatchTouchEvent",{type:i?"touchMove":"touchStart",touchPoints:[{x:b.x+b.width*(.15+.067*i),y:b.y+32}]});
         await s.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await wait(550);await shot("右滑");
         const buttons=p.locator("#scList .lsw-acts button");
         assert.deepEqual(await buttons.allTextContents(),[label,"延后10分","提前完成"]);
         await hit(buttons.first());await wait(400);
         assert.equal(await p.evaluate(()=>!!inspectSchedule().scFind("s0").pinned),label==="置顶");
         assert.equal(await p.evaluate(()=>inspectSchedule().scFind("s0").target),stamp);
       }
       await hit(card.locator(".sc-name"));
       assert.ok(await p.locator("#scMask").isVisible());await hit("#scCancel");
     }
   }
   if(type==="chromium"&&(width===390||!touch)){
     await p.evaluate(()=>{
       const now=Date.now();
       localStorage.setItem("schedule-cards-short-v1",JSON.stringify({items:Array.from({length:24},(_,i)=>({
         title:"计时"+i,id:"long"+i,target:now+3600000*(i+1),startAt:now,createdAt:now,updatedAt:now,pinned:i===0
       }))}));
     });
     await p.reload();await wait(300);if(!await p.locator("[data-sc=long0]").isVisible())await hit("#scBtn");
     const session=await p.context().newCDPSession(p);
     const finger=(type,...touchPoints)=>session.send("Input.dispatchTouchEvent",{type,touchPoints});
     const row=p.locator("[data-sc=long1]"),box=await row.boundingBox(),digit=await row.locator(".sc-num b").first().boundingBox();
     const x=touch?digit.x+digit.width/2:box.x+box.width/2,y=touch?digit.y+digit.height/2:box.y+box.height/2;
     const before=await order();
     const start=async()=>{
       if(touch){await finger("touchStart",{id:0,x,y});await wait(1130);}
       else{await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y+18);}
       assert.ok(await row.evaluate(n=>n.classList.contains("drag-lift")));
     };
     const move=(px,py)=>touch?finger("touchMove",{id:0,x:px,y:py}):p.mouse.move(px,py,{steps:4});
     const end=async()=>{
       if(touch)await finger("touchEnd");else await p.mouse.up();
       await wait(680);
       assert.ok(!await p.locator("#scMask").isVisible());
     };
     await start();await move(x,y+150);await move(x,y-130);await wait(90);
     assert.notEqual(await row.evaluate(n=>getComputedStyle(n).clipPath),"none");
     await end();assert.deepEqual(await order(),before);
     await start();await move(1,y+140);await end();assert.deepEqual(await order(),before);
     await start();await move(width-1,y+140);await move(x,y+130);await move(x,838);await wait(600);
     assert.ok(await p.evaluate(()=>scrollY>50));assert.deepEqual(await order(),before);
     await move(x,560);
     if(touch){
       const pt={id:0,x,y:560},scroll=await p.evaluate(()=>scrollY);
       await finger("touchStart",pt,{id:1,x:x+195,y:450});
       await finger("touchMove",pt,{id:1,x:x+195,y:300});
       await wait(100);await finger("touchEnd",{id:1,x:x+195,y:300});
       assert.ok(await p.evaluate(()=>scrollY)>scroll);
       assert.ok(await row.evaluate(n=>n.classList.contains("drag-lift")));
     }
     await end();assert.ok((await order()).indexOf("long1")>3);assert.equal((await order())[0],"long0");
     console.log(id,"long OK");
   }
   console.log(id,"short OK");
   await seed();await p.clock.setFixedTime(new Date("2026-12-18T12:00:00"));await hit("#aiFab");await wait(300);
   await send("30天内到期的会员",{read:{tool:"search",category:"subscription",state:"due",windowText:"30天内",presentation:"list"}});
   const ids=()=>p.evaluate(()=>inspectSchedule().aiFrames.at(-1).ids);
   assert.deepEqual(await ids(),["a0","a1","a2"]);
   await shot("条件入口");await hit(btn("调整条件"));await hit(btn("7 天"));
   assert.deepEqual(await ids(),["a0","a1"]);
   await hit(btn("15 天"));assert.equal((await ids()).length,3);
   await last.getByLabel("自定义天数").fill("5");await hit(btn("应用天数"));
   await last.getByLabel("排序",{exact:true}).selectOption("desc");
   assert.deepEqual(await ids(),["a1","a0"]);await shot("修改条件");
   await last.getByPlaceholder("多个词用顿号分开").fill("苹果");await hit(btn("更新排除词"));
   assert.deepEqual(await ids(),["a0"]);assert.equal(calls.length,1);
   await hit(btn("收起条件"));await hit(btn("按天查看"));await hit(btn("选择卡片"));
   await hit(last.locator(".ai-checklist input").first());await hit(btn("移动所选（1）"));
   await hit(last.locator("[data-group=toggle]"));await hit(btn("学习"));await hit(btn("预览移动"));
   const before=await current();await quota(true);await hit(btn("确认移动"));assert.equal(await current(),before);
   await quota(false);await hit(btn("确认移动"));assert.equal(await p.evaluate(()=>inspectSchedule().state.events.find(e=>e.id==="a0").group),"学习");
   const draft={intent:"create",events:["买书","买菜"].map(title=>({title,source:"明天"+title,dateText:"明天"}))};
   await send("明天买书\n明天买菜",draft);
   const checkFailure=async button=>{
     const before=await current();await quota(true);await hit(btn(button));
     if(button==="删除日程"){await hit("#askOk");await wait(350);}
     assert.equal(await current(),before);
     assert.match(await last.innerText(),/未保存/);
     await quota(false);
   };
   await checkFailure("保存所选 2 条");await hit(btn("保存所选 2 条"));
   for(const [q,action,b,value] of [["把理发改到明天","date","确认修改日期","明天"],["删掉理发那张","delete","删除日程"]]){
     await send(q,{operation:{kind:"change",action,targetText:"理发",terms:["理发"],value}});
     await checkFailure(b);
   }
   await p.reload();assert.equal(await p.evaluate(()=>inspectSchedule().liveEvents().length),6);
   await hit("#aiFab");await wait(320);
   const dates=["晚间复盘","早会","无时刻","午餐","同事午餐","下午茶"];
   await p.evaluate(dates=>{
     const lib=inspectSchedule();
     lib.state.events=dates.map((title,i)=>({id:"t"+i,title,mode:"down",time:["20:00","08:00","","12:00","12:00","14:00"][i],
       date:i<3?"2026-12-20":"2026-12-21",order:i,updatedAt:1,createdAt:1}));
   },dates);
   const busy={read:{tool:"search",windowText:"未来7天",presentation:"busy"}};
   await send("未来7天哪天最忙",busy);
   assert.deepEqual(await ids(),["t2","t1","t0","t3","t4","t5"]);
   await send("把第二张改到明天",{operation:{kind:"change",action:"date",terms:["第二张"],targetText:"第二张",value:"明天"}});
   assert.match(await last.innerText(),/准备修改日期「早会」/);
   const entries=Array.from({length:17},(_,i)=>({title:"读第"+(i+1)+"章",dateText:"明天",source:"明天读第"+(i+1)+"章"}));
   await send(entries.map(row=>row.source).join("\n"),{intent:"create",events:entries});
   const original=last.locator("textarea").first();
   await original.fill("不要丢掉备注");await hit(last.locator(".ai-check input").first());
   const snapshot=await current();
   await hit(btn("核对下一批（余 1 条）"));assert.match(await last.innerText(),/读第17章/);
   await hit(p.getByRole("button",{name:"继续编辑这批草稿"}).first());
   assert.equal(await last.locator("textarea").first().inputValue(),"不要丢掉备注");
   assert.equal(await last.locator(".ai-check input").first().isChecked(),false);
   assert.equal(await current(),snapshot);
   response={text:"明天考试"};
   const buffer=await p.screenshot(),text=p.locator("#aiText");
   for(const mode of ["追加","替换","取消"]){
     await text.fill("已有输入");
     await p.locator("#aiFile").setInputFiles({name:"test.png",mimeType:"image/png",buffer});
     await hit(p.locator("#aiStatus").getByText(mode,{exact:true}));
     assert.equal(await text.inputValue(),mode==="追加"?"已有输入\n明天考试":mode==="替换"?"明天考试":"已有输入");
     if(mode!=="取消"){await hit(p.locator("#aiStatus").getByText("恢复原文"));assert.equal(await text.inputValue(),"已有输入");}
   }
   await p.evaluate(()=>{
     const lib=inspectSchedule();
     lib.state.events=Array.from({length:70},(_,i)=>({...lib.state.events[0],title:"活动"+i,id:"r"+i}));
   });
   response=b=>b.task==="match"?{matches:[1]}:{read:{tool:"search",answer:"date",terms:["搬家"]}};
   await text.fill("搬家哪天");await text.press("Shift+Enter");
   assert.equal(await text.inputValue(),"搬家哪天\n");
   await text.fill("搬家哪天");
   await text.dispatchEvent("keydown",{key:"Enter",isComposing:true});
   await text.dispatchEvent("compositionend");await text.press("Enter");
   assert.equal(await text.inputValue(),"搬家哪天");
   await text.press("Enter");assert.equal(await text.inputValue(),"");await hit(btn("仅本次允许"));await hit(btn("继续常规查找"));
   await hit(btn("继续比对"));await hit(btn("本轮剩余都允许"));
   await p.waitForFunction(()=>!aiRun.disabled);
   const titles=calls.filter(b=>b.task==="match").flatMap(b=>b.titles);
   assert.equal(titles.length,70);assert.equal(new Set(titles).size,70);assert.equal((await ids()).length,3);
   assert.deepEqual(errors,[]);console.log(id,"AI OK");
 }catch(e){console.error(id,errors,await last.innerText({timeout:400}).catch(()=>""),e.message);throw e;}
 finally{await p.close();}
}
(async()=>{
 for(const type of ["chromium","webkit"]){
  const b=await ({chromium,webkit})[type].launch(type==="webkit"&&process.env.SC_WEBKIT?{executablePath:process.env.SC_WEBKIT}:{});
  try{await Promise.all([320,390,430,1280].map(width=>test(b,type,width)));}finally{await b.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});

const {chromium,webkit}=require("playwright-core"),path=require("node:path"),assert=require("node:assert/strict");
async function test(browser,width,engine){
 const touch=width<600, p=await browser.newPage({viewport:{width,height:width===320?640:850},isMobile:touch,hasTouch:touch,colorScheme:width===430?"dark":"light"});
 const errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 p.setDefaultTimeout(3500);
 await p.route("**/*",r=>{
   const file=new URL(r.request().url()).pathname.slice(1)||"index.html";
   if(file==="seed")return r.fulfill({body:"<title>seed</title>",contentType:"text/html"});
   return ["index.html","views.js","schedule-ai.js","dialogue.js","qrcode.js","tune-panel.js"].includes(file)?r.fulfill({path:path.join(__dirname,"..",file)}):r.abort();
 });
 const hit=s=>p.locator(s).first()[touch?"tap":"click"]();
 const record=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("schedule-cards-short-v1")).items[0]);
 const shot=async name=>{if(process.env.SC_SHOTS&&engine==="chromium"&&[390,1280].includes(width)){
   await p.waitForTimeout(300);await p.screenshot({path:path.join(process.env.SC_SHOTS,width+"-"+name+".png")});
 }};
 await p.goto("https://example.test/seed");
 await p.evaluate(()=>{
   const now=Date.now();
   localStorage.setItem("schedule-cards-short-v1",JSON.stringify({items:["Gemini","下一个准备"].map((title,i)=>({title,id:"s"+i,target:now+(i+1)*3600000,startAt:now,createdAt:now,updatedAt:now,note:i?"正在使用":""}))}));
 });
 await p.goto("https://example.test/");
 await hit("#scBtn");
 const first='[data-sc="s0"] ', initial=await record();
 assert.deepEqual(await p.evaluate(()=>[!!document.querySelector("#scClear"),!!document.querySelector(".sc-add-note"),!!document.querySelector("#scClock"),document.querySelector("#scChips .on")?.dataset.min||""]),[true,true,true,""]);
 await hit(first+".sc-add-note");
 const input=".sc-inline textarea";
 await p.fill(input,"正在使用");await shot("备注");
 if(touch&&engine==="chromium"){
   const cdp=await p.context().newCDPSession(p);
   const box=await p.locator(".sc-sec").first().boundingBox();
   for(const [type,dy] of [["touchStart",0],["touchMove",40],["touchEnd",0]])
     await cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:box.x+10,y:box.y+dy}]});
   assert.equal(await p.inputValue(input),"正在使用");assert.equal((await record()).note,"");
 }
 await hit("#scView .sc-sec");await p.waitForTimeout(350);
 assert.equal((await record()).note,"正在使用");
 await hit(first+".sc-note");await p.fill(input,"");await hit(".sc-inline .sc-save");await hit("#dcKeep");
 await p.fill(input,"已使用1");await hit(".sc-inline .sc-save");
 assert.ok(await p.isHidden("#dcMask"),"明确保存已有备注不应再弹确认");
 assert.ok(await p.isHidden(".sc-inline"));
 assert.equal((await record()).note,"已使用1");assert.equal((await record()).target,initial.target);
 await p.reload();if(await p.isHidden("#scList"))await hit("#scBtn");
 assert.equal(await p.locator(first+".sc-note").innerText(),"已使用1");
 await hit(first+".sc-note");await p.fill(input,"修改后的备注");await hit("#scView .sc-sec");await p.waitForTimeout(350);await hit("#dcDrop");
 assert.equal((await record()).note,"已使用1");
 await hit(first+".sc-note");await p.fill(input,"新备注");await hit("#scView .sc-sec");await p.waitForTimeout(350);await hit("#dcSave");
 assert.equal((await record()).note,"新备注");
 await hit(first+".sc-note");await hit("#scView .sc-sec");await p.waitForTimeout(350);
 assert.ok(await p.isHidden("#dcMask"));
 await hit(first+".sc-note");await p.fill(input,"正在使用1");await hit(".sc-clear");
 assert.ok(await p.isHidden("#dcMask"),"卡片清除应立即生效");
 assert.ok(await p.isHidden(".sc-inline"));assert.equal((await record()).target,initial.target);
 assert.equal((await record()).note,undefined);
 await hit(first+".sc-add-note");await p.fill(input,"再次填写");await hit(".sc-save");
 assert.equal((await record()).note,"再次填写");
 await hit(first+".sc-name");await hit("#scClear");assert.equal((await record()).note,"再次填写");assert.equal(await p.inputValue("#scNote"),"");
 await hit("#scStart");assert.equal((await record()).target,initial.target);
 await p.reload();if(await p.isHidden("#scList"))await hit("#scBtn");
 assert.equal((await record()).note,undefined);
 await hit(first+".sc-name");
 await hit('label[for=scKindIn]');assert.ok(await p.isVisible("#scCustom"));
 await hit('label[for=scKindAt]');
 await hit("#scStart");assert.equal((await record()).target,initial.target);
 await hit(first+".sc-name");
 if(!touch){
   await hit("#scClock");await shot("到点");
   if(engine==="chromium"){
     const before=await p.inputValue("#scAt");
     await p.locator(".sc-wheel").first().hover();await p.mouse.wheel(0,100);
     await p.waitForTimeout(550);assert.notEqual(await p.inputValue("#scAt"),before);
   }
   await hit(".sc-wheel:first-child [aria-selected=true] + div");
   await p.locator(".sc-wheel").last().press("ArrowUp");
   await p.locator(".sc-wheel").first().press("0");await p.locator(".sc-wheel").first().press("8");
   await p.locator(".sc-wheel").last().press("5");await p.locator(".sc-wheel").last().press("9");
   assert.equal(await p.inputValue("#scAt"),"08:59");
   const hour=".sc-wheel:first-child ",minute=".sc-wheel:last-child ";
   await hit(hour+"[aria-selected=true]");
   assert.ok(await p.isVisible(hour+"input"),"点选中的小时应出现输入框");
   await p.keyboard.type("18");await hit(minute+"[aria-selected=true]");
   await p.keyboard.type("54");await p.keyboard.press("Enter");
   assert.equal(await p.inputValue("#scAt"),"18:54");
   await hit(hour+"[aria-selected=true]");await p.keyboard.type("23");await p.keyboard.press("Escape");
   assert.equal(await p.inputValue("#scAt"),"18:54");
   await hit(hour+"[aria-selected=true]");await p.keyboard.type("8");
   await hit(minute+"[aria-selected=true]");await p.keyboard.type("59");
 }else await p.fill("#scAt","08:59");
 await hit("#scStart");
 assert.equal(new Date((await record()).target).getHours(),8);
 assert.equal(new Date((await record()).target).getMinutes(),59);
 await hit("#addBtn");assert.ok(await p.isVisible("#scCustom"));if(!touch){
   await hit('label[for=scKindAt]');await hit("#scClock");
   for(const [col,bad,good] of [["first","24","18"],["last","60","54"]]){
     const selector=".sc-wheel:"+col+"-child ";
     await hit(selector+"[aria-selected=true]");
     const field=p.locator(selector+"input");
     assert.ok(await field.evaluate(el=>el.selectionStart===0&&el.selectionEnd===2));
     await p.keyboard.type(bad);assert.ok(await field.evaluate(el=>!el.validity.valid));
     await p.keyboard.type(good);assert.equal(await field.inputValue(),good);
   }
   assert.equal(await p.inputValue("#scAt"),"18:54");
   await hit('label[for=scKindIn]');
 }
 await p.fill("#scM","7");
 await hit("#scStart");await p.waitForSelector("#scMask",{state:"hidden"});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const added=await p.evaluate(()=>JSON.parse(localStorage.getItem("schedule-cards-short-v1")).items.at(-1));
 assert.equal(added.target-added.startAt,420000);
 const fiveHours=async()=>{
   const chips=p.locator("#scChips button");
   assert.deepEqual(await chips.allTextContents(),["15 分钟","30 分钟","1 小时","5 小时","自定义"]);
   if(!touch)assert.equal(await chips.evaluateAll(bs=>new Set(bs.map(b=>b.offsetTop)).size),1);
   assert.ok(await chips.evaluateAll(bs=>bs.every(b=>b.getBoundingClientRect().right<=innerWidth && b.scrollWidth<=b.clientWidth)));
   await hit('#scChips [data-min="300"]');
   assert.equal(await p.textContent("#scChips .on"),"5 小时");
   assert.ok(await p.isHidden("#scCustom"));
   await hit("#scStart");await p.waitForSelector("#scMask",{state:"hidden"});
 };
 await hit(first+".sc-name");await hit("label[for=scKindIn]");
 await fiveHours();
 const edited=await record();
 assert.ok(Math.abs(edited.target-edited.startAt-18000000)<100);
 await hit("#addBtn");await fiveHours();
 const created=await p.evaluate(()=>JSON.parse(localStorage.getItem("schedule-cards-short-v1")).items.at(-1));
 assert.notEqual(created.id,added.id);
 assert.ok(Math.abs(created.target-created.startAt-18000000)<100);
 assert.deepEqual(errors,[]);console.log("OK",engine,width);await p.close();
}
(async()=>{for(const [name,engine] of Object.entries({chromium,webkit})){
 const b=await engine.launch(name==="webkit"&&process.env.SC_WEBKIT?{executablePath:process.env.SC_WEBKIT}:{});
 try{await Promise.all((process.argv[2]?[+process.argv[2]]:[320,390,430,1280]).map(w=>test(b,w,name)))}finally{await b.close()}
}})().catch(e=>{console.error(e);process.exitCode=1});

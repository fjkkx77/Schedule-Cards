// Run with Node and Playwright Core. All traffic is intercepted. No saved browser data.
const {chromium,webkit}=require("playwright-core");
const fs=require("node:fs"), path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(__dirname,"..");
const shots=process.env.SC_SHOTS;
const old=process.argv.includes("--baseline");
const data=["优酷会员","苹果会员","腾讯会员","网盘订阅","大学英语四级考试","健康度90","健康度93","理发","理发烫发","家庭宽带",...Array.from({length:54},(_,i)=>"工作日志"+i)];
const events=data.map((title,i)=>({title,id:"private-"+i,mode:"down",date:"2027-04-"+String(20-i%18).padStart(2,"0"),order:i,group:"",note:"私密字段",createdAt:i+1,updatedAt:i+1,archivedAt:[2,6].includes(i)?Date.now():0}));
async function check(browser,type,width){
  const mobile=width<600, height=mobile?(width===320?620:850):850;
  const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,colorScheme:width===430?"dark":"light"});
  page.setDefaultTimeout(4500);
  const errors=[],calls=[];
  page.on("pageerror",e=>errors.push(e.message));
  let next;
  await page.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==="/api/ai"){
      const body=route.request().postDataJSON();
      calls.push(body);
      let json=next;
      if(body.task==="match")json={matches:body.titles.map((t,i)=>t===(body.text.includes("四级")?"大学英语四级考试":body.text.includes("网费")?"家庭宽带":"")?i+1:0).filter(Boolean)};
      if(body.task==="names")json={searchNames:[]};
      if(body.task==="review")json={tool:"stop"};
      if(typeof next==="function")json=await next(body);
      return route.fulfill({json});
    }
    const name=url.pathname.slice(1)||"index.html";
    if(name==="index.html"){
      const body=fs.readFileSync(path.join(root,name),"utf8").replace("gsSafe(gsLoad);                ","Object.defineProperties(window,{aiPending:{get:()=>aiPending},aiTurn:{get:()=>aiTurn},fvAiPlan:{get:()=>fvAiPlan}}); Object.assign(window,{liveEvents,aiResultEvents,today});gsSafe(gsLoad);");
      return route.fulfill({body,contentType:"text/html; charset=utf-8"});
    }
    if(["schedule-ai.js","dialogue.js","tune-panel.js","qrcode.js","views.js"].includes(name))
      return route.fulfill({path:path.join(root,name)});
    return route.abort();
  });
  await page.addInitScript(events=>{
    localStorage.setItem("schedule-cards-v1",JSON.stringify({events}));
    localStorage.setItem("schedule-cards-deepseek-device-v1","sk-synthetic-test");
    localStorage.setItem("schedule-cards-ai-candidate-consent-v1","1");
  },events);
  await page.goto("https://schedule.test/");
  const press=selector=>page.locator(selector)[mobile?"tap":"click"]();
  const shot=async name=>{
    await page.waitForTimeout(320);
    if(shots&&type==="chromium")await page.screenshot({path:path.join(shots,width+"-"+name+".png")});
    const layout=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,srList.scrollWidth,srList.clientWidth,aiRun.getBoundingClientRect().bottom,innerHeight]);
    assert.ok(layout[0]===width&&layout[1]<=width+1&&layout[2]<=layout[3]+1&&layout[4]<=layout[5]+1,JSON.stringify(layout));
  };
  try{
    await press("#aiFab");
    await page.waitForTimeout(350);
    await shot("start");
    const ask=async (s,read,raw=false)=>{
      next=raw?read:{read:read.answer?read:{presentation:"list",...read}};
      await page.locator("#aiText").fill(s);
      await press("#aiRun");
      await page.waitForFunction(()=>!aiPending||!!aiTurn?.consentPrompt);
      if(await page.locator(".ai-candidate-actions").count()){
        await page.getByRole("button",{name:"本轮剩余都允许"}).click();
        await page.waitForFunction(()=>!aiPending);
      }
      return page.evaluate(()=>({text:aiTurn.reply.textContent,ids:aiTurn.resultContext?[...aiResultEvents(aiTurn.resultContext.plan,today())].map(e=>e.id):[],status:aiTurn.status.textContent}));
    };
    if(old){
      await ask("健康度",{intent:"lookup"},true);
      calls.length=0;
      console.log("旧版归档",await ask("归档里没有吗",{intent:"query"},true),"联网理解次数",calls.length);
      console.log("旧版恢复历史",await ask("回到刚才那批",{tool:"resume",refs:[1]}));
      console.log("旧版候选",await ask("家里网费",{intent:"lookup"},true),calls.map(c=>[c.task,c.titles?.length]));
      return;
    }
    const checkIds=(r,ids)=>assert.deepEqual(r.ids,ids.map(i=>"private-"+i),JSON.stringify(r));
    checkIds(await ask("整理一下我的会员订阅",{tool:"search",category:"subscription"}),[3,1,0]);
    checkIds(await ask("苹果的先不管",{tool:"refine",refs:[1],excludeTerms:["苹果"]}),[3,0]);
    checkIds(await ask("收起来的那批呢",{tool:"refine",scope:"archived",refs:[2]}),[2]);
    checkIds(await ask("跟前面那两张一起按到期日排",{tool:"union",refs:[2,3],sort:"asc"}),[3,2,0]);
    await shot("results");
    assert.equal(await page.locator(".ai-distribution").last().textContent(),"主页 2 张 · 归档 1 张");
    const exam=await ask("还有几天考四级",{tool:"search",terms:["考四级"],aliases:["四级考试"],answer:"remaining"});
    checkIds(exam,[4]);
    assert.ok(exam.text.includes("四级考试"));
    checkIds(await ask("回到刚才那几个会员",{tool:"resume",refs:[4]}),[3,2,0]);
    checkIds(await ask("第二张星期几",{tool:"select",refs:[6],position:2,answer:"weekday"}),[2]);
    checkIds(await ask("回到合并的清单去筛选页看",{tool:"resume",refs:[4],view:"filter"}),[3,2,0]);
    assert.deepEqual(await page.evaluate(()=>aiResultEvents(fvAiPlan,today()).map(e=>e.id)),["private-3","private-2","private-0"]);
    await press("#aiFab");
    await page.locator("#aiText").waitFor({state:"visible"});
    await press("#aiNewChat");
    const count=calls.length;
    checkIds(await ask("健康度",{tool:"search",terms:["健康度"]}),[5]);
    checkIds(await ask("归档里没有吗",{tool:"refine",refs:[1],scope:"archived"}),[6]);
    assert.equal(calls.length,count+2);
    assert.equal(calls[count].topics.length,0);
    checkIds(await ask("家里网费什么时候交",{tool:"search",terms:["家里网费"],answer:"date"}),[9]);
    assert.ok(calls.filter(c=>c.task==="match").length>=2);
    for(const call of calls)assert.doesNotMatch(JSON.stringify(call),/私密字段|private-|2027-04-/);
    await press("#aiTopic");
    await shot("topics");
    await press("#aiPrevious button:last-child");
    assert.deepEqual(await page.evaluate(()=>aiResultEvents(aiTurn.resultContext.plan,today()).map(e=>e.id)),["private-5"]);
    await press("#aiNewChat");
    assert.ok(await page.locator("#aiThreads").isHidden());
    checkIds(await ask("理发",{tool:"search",terms:["理发"]}),[8,7]);
    checkIds(await ask("不要包含烫发的",{tool:"refine",refs:[1],excludeTerms:["烫发"]}),[7]);
    const bad=await ask("换回之前那一批",{tool:"resume",refs:[99]});
    assert.ok(bad.text.includes("告诉我")||bad.text.includes("确认"),bad.text);
    const draft=await ask("明天交报告",{intent:"create",events:[{title:"交报告",dateText:"明天",source:"明天交报告"}]},true);
    assert.match(draft.text,/保存/);
    await press("#aiNewChat");
    await ask("有别的结果吗",{tool:"search",terms:["别的结果"]},false);
    assert.ok((await page.locator(".ai-reply-text").last().innerText()).includes("没有找到"));
    await press("#aiNewChat");
    await press("#aiChangeKey");
    await press("#aiForgetKey");
    await press("#aiNewChat");
    const before=calls.length;
    checkIds(await ask("健康度",{}),[5,6].sort((a,b)=>b-a));
    checkIds(await ask("归档里没有吗",{}),[6]);
    assert.equal(calls.length,before);
    assert.equal(await page.evaluate(()=>liveEvents().length),events.length);
    assert.deepEqual(errors,[]);
    console.log(type,width,"OK",calls.length);
  } catch(e){console.error(type,width,errors,e.message,await page.locator("#aiTurns").innerText().catch(()=>""));throw e;}
  finally{await page.close();}
}
(async()=>{
  for(const type of old?["chromium"]:["chromium","webkit"]){
    const browser=await (type==="chromium"?chromium:webkit).launch(type==="webkit"&&process.env.SC_WEBKIT?{executablePath:process.env.SC_WEBKIT}:{});
    try{for(const widths of old?[[390]]:[[390,320,430],[1280,1707]])await Promise.all(widths.map(width=>check(browser,type,width)));}
    finally{await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});

// End-to-end task probes. External networking is denied unless a local live runner supplies a callback.
const {chromium,webkit}=require("playwright-core");
const path=require("node:path"), assert=require("node:assert/strict");
const root=path.resolve(__dirname,"..");
const read={tool:"search",presentation:"list",category:"subscription"};
const pair={...read,windowText:"本月和下月"};
const cases=[
  ["范围","本月和下月，会员到期哪个月压力大？",{read:pair,rows:[["compare"],["list"]]}],
  ["金额","把本月和下月的会员按续费金额比较，我想试算一下不续费能省多少",{read:pair,rows:[["compare"],["list"]]}],
  ["留白","我想找个下周没安排的日子复习，用一周视图让我挑，再让我填复习内容",{read:{tool:"search",windowText:"下周",presentation:"list"},rows:[["week"],["create"]]}],
  ["精简","查一下全部会员，按分组画一个环形图，再把会员列出来",{read,rows:[["ring.group"],["list"]]}],
  ["普通","列一下我的会员",{read}],
  ["比较","本月和下月的会员做个月份对比，图下面放清单",{read:pair,rows:[["compare"],["list"]]}],
  ["目标","帮我做个考试倒计时工具，最近考试放上面，下方放考试列表和安排复习的表单",{read:{tool:"search",terms:["考试"],presentation:"list"},rows:[["next"],["list"],["create"]]}],
  ["空集","请用日历和清单展示明天的日程",{read:{tool:"search",windowText:"明天",presentation:"list"},rows:[["calendar"],["list"]]}]
];
async function verify(browser,width,invoke,report=console.log,shots){
 const touch=width<700, results=[];
 for(const [name,text,plan] of cases){
  const p=await browser.newPage({viewport:{width,height:width===320?660:850},isMobile:touch,hasTouch:touch,colorScheme:width===430?"dark":"light",serviceWorkers:"block"});
  const errors=[],calls=[];
  let answer, failure="",steps=0;
  p.on("pageerror",e=>errors.push(e.name));p.setDefaultTimeout(4500);
  await p.route("**/*",async r=>{
   const url=new URL(r.request().url()),file=url.pathname.slice(1)||"index.html";
   if(url.origin!=="https://example.test")return r.abort();
   if(file==="api/ai"){
    const body=r.request().postDataJSON();calls.push(body.task);
    if(/600\.05|合成备注|probe-/.test(JSON.stringify(body))){errors.push("隐私");return r.abort();}
    if(!invoke)return r.fulfill({json:answer});
    try{
      if(!["plan","replan"].includes(body.task)||calls.length>5)throw Error("limit");
      const response=await invoke(body);
      if(response.status!==200)failure="接口 "+response.status;
      await r.fulfill(response);
    }catch{failure="额外请求或连接失败";await r.abort().catch(()=>{});}
    return;
   }
   if(file==="seed")return r.fulfill({contentType:"text/html",body:"<!doctype html>"});
   if(["index.html","views.js","tune-panel.js","qrcode.js","schedule-ai.js","dialogue.js"].includes(file))return r.fulfill({path:path.join(root,file)});
   return r.abort();
  });
  const hit=async el=>{steps++;await (typeof el==="string"?p.locator(el):el)[touch?"tap":"click"]();};
  const last=p.locator(".ai-turn").last(),part=id=>last.locator('[data-part="'+id+'"]'),rows=last.locator(".iv-list .sr-row");
  const send=async(q,data)=>{
   answer=data;await p.locator("#aiText").fill(q);await hit("#aiRun");
   await p.waitForFunction(()=>!aiRun.disabled,null,{timeout:invoke?62000:5000});await p.waitForTimeout(250);
   if(failure)throw Error(failure);
  };
  const snap=async label=>{
   assert.equal(await last.evaluate(el=>[el,...el.querySelectorAll(".iv-root,.iv-part,.iv-line")].some(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2)),false,"横向溢出");
   if(shots&&!label.startsWith("结果-")){await p.waitForTimeout(300);await p.screenshot({path:path.join(shots,width+"-"+label+".png")});}
  };
  let stage="页面";
  try{
   await p.clock.setFixedTime(new Date("2026-12-18T12:00:00"));
   await p.goto("https://example.test/seed");
   const baseline=await p.evaluate(()=>{
    const events=["优酷会员","苹果会员","腾讯会员","网易会员","百度会员","数学考试","英语考试"].map((title,i)=>({
      id:"probe-"+i,title,date:["2026-12-20","2026-12-23","2027-01-03","2027-01-10","2027-01-17","2026-12-24","2027-01-18"][i],time:"12:00",
      group:i<5?"订阅":"学习",order:i,createdAt:1,updatedAt:1,mode:"down",note:"合成备注"
    }));
    localStorage.setItem("schedule-cards-v1",JSON.stringify({events}));
    localStorage.setItem("schedule-cards-deepseek-device-v1","sk-synthetic-test");
    return JSON.stringify(events);
   });
   await p.goto("https://example.test/");await hit("#aiFab");await p.waitForTimeout(320);
   stage="请求";const start=Date.now();await send(text,plan);
   const latency=Date.now()-start;
   stage=name;
   if(name==="范围"||name==="金额"){
    assert.equal(await rows.count(),5);
    assert.match(await last.innerText(),/到期数量|到期项数/);
    assert.match(await last.innerText(),/金额/);
    if(name==="金额"){
     if(!await part("budget").count())await hit(last.getByRole("button",{name:"试算续费金额"}));
     const inputs=part("budget").locator('.iv-price input[inputmode="decimal"]');
     assert.equal(await inputs.count(),5);
     assert.match(await part("budget").innerText(),/未填/);
     for(const [i,val] of ["600.05","98","10","20","30"].entries())await inputs.nth(i).fill(val);
     await inputs.last().blur();
     assert.match(await part("budget").innerText(),/698\.05/);
     await hit(part("budget").getByRole("checkbox").first());
     assert.match(await part("budget").innerText(),/节省\s*¥600\.05/);
     await snap(name);
     await send("在最上方加一个日历，其他内容别动",{edit:[["before","calendar","compare"]]});
     assert.equal(await part("calendar").count(),1);
     assert.equal(await inputs.first().inputValue(),"600.05");
     assert.equal(await part("budget").getByRole("checkbox").first().isChecked(),true);
     await hit(part("compare").locator(".iv-bin").last());
     assert.equal(await inputs.count(),3);assert.doesNotMatch(await part("budget").innerText(),/600\.05/);
     await hit(part("compare").locator(".iv-bin").last());
     assert.equal(await inputs.count(),5);assert.equal(await inputs.first().inputValue(),"600.05");
     await inputs.first().fill("-12");await inputs.first().blur();
     assert.match(await part("budget").innerText(),/格式|有效金额/);
     assert.doesNotMatch(await part("budget").innerText(),/698\.05/);
     assert.ok(!await p.evaluate(()=>JSON.stringify(localStorage).includes("600.05")));
    }else {
     await snap(name);
     await hit(last.getByRole("button",{name:"试算续费金额"}));
     assert.equal(await part("budget").count(),1);
     await hit(last.getByRole("button",{name:"撤销布局"}));assert.equal(await part("budget").count(),0);
    }
   }else if(name==="留白"){
    assert.match(await last.innerText(),/不代表一定有空/);
    await hit(last.locator('.iv-day[aria-label^="2026-12-22"]'));
    assert.equal(await last.getByLabel("安排日期").inputValue(),"2026-12-22");
   }else if(name==="精简"){
    assert.equal(await part("ring.group").count(),1);
    await send("太复杂了，只留下清单",{edit:[["remove","ring.group"]]});
    assert.equal(await last.locator(".sr-row").count(),5);
    assert.equal(await last.locator("[data-part]:not(.iv-list)").count(),0);
   }else if(name==="普通"){
    assert.equal(await last.locator(".iv-root").count(),0);
    assert.equal(await last.locator(".sr-row").count(),5);
   }else if(name==="比较"){
    assert.equal(await rows.count(),5);await hit(last.locator(".iv-bin").last());assert.equal(await rows.count(),3);
    assert.equal(calls.length,1);
    await send("这里排第一的那张是几点？",{read:{tool:"select",refs:[1],position:1,answer:"time"}});
    assert.match(await last.innerText(),/腾讯会员/);assert.match(await last.innerText(),/12:00/);
   }else if(name==="目标"){
    assert.match(await part("next").innerText(),/数学考试/);assert.equal(await rows.count(),2);
    await last.getByPlaceholder("日程名称").fill("错题回顾");
    await send("在最前面加上考试总数，原来的都留下",{edit:[["before","total","next"]]});
    assert.equal(await last.getByPlaceholder("日程名称").inputValue(),"错题回顾");
    assert.match(await part("total").innerText(),/2 项/);
   }else{
    assert.equal(await part("calendar").count(),1);assert.equal(await rows.count(),0);
    assert.match(await last.innerText(),/暂无匹配日程/);
   }
   stage="数据与显示";await snap("结果-"+name);
   assert.deepEqual(errors,[]);
   assert.equal(await p.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem("schedule-cards-v1")).events)),baseline);
   results.push({name,pass:true,steps,calls:calls.length,latency});
  }catch(e){
   results.push({name,pass:false,stage:failure||stage,calls:calls.length});
   if(!invoke)console.log(width,name,e.message.slice(0,190));
  }finally{await p.close();}
  report(results.at(-1));
 }
 return results;
}
module.exports={verify,cases};
if(require.main===module)(async()=>{
 let failures=0;
 for(const engine of ["chromium","webkit"]){
  const b=await ({chromium,webkit})[engine].launch(engine==="webkit"&&process.env.SC_WEBKIT?{executablePath:process.env.SC_WEBKIT}:{});
  try{
   const groups=await Promise.all((process.argv[2]?[+process.argv[2]]:[320,390,430,1280]).map(w=>verify(b,w,null,()=>{},engine==="chromium"?process.env.SC_SHOTS:null)));
   for(const g of groups){failures+=g.filter(r=>!r.pass).length;console.log(engine,g.map(r=>r.name+(r.pass?"✓":"×")).join(" "));}
  }finally{await b.close();}
 }
 if(failures)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});

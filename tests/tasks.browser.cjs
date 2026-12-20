const assert=require("node:assert/strict"),path=require("node:path");
const {chromium,webkit}=require("playwright-core");
async function check(browser,width,engine){
 const touch=width<700,p=await browser.newPage({viewport:{width,height:850},isMobile:touch,hasTouch:touch,colorScheme:width===430?"dark":"light",serviceWorkers:"block"});
 const errors=[],calls=[];
 p.on("pageerror",err=>errors.push(err.message));p.setDefaultTimeout(6000);
 const last=p.locator(".ai-turn").last(),hit=el=>el[touch?"tap":"click"](),btn=name=>last.getByRole("button",{name,exact:true});
 const value=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("schedule-cards-v1")).events);
 let reply;
 await p.route("**/*",r=>{
  const url=new URL(r.request().url()),file=url.pathname.slice(1)||"index.html";
  if(url.origin!=="https://example.test")return r.abort();
  if(file==="api/ai"){calls.push(r.request().postDataJSON());return r.fulfill({json:reply});}
  if(file==="seed")return r.fulfill({body:"<!doctype html>",contentType:"text/html"});
  return /^(index\.html|(?:schedule-ai|views|dialogue|qrcode|tune-panel)\.js)$/.test(file)?r.fulfill({path:path.resolve(__dirname,"..",file)}):r.abort();
 });
 const read={tool:"search",category:"subscription",presentation:"list"};
 async function send(q,data={read}){
   reply=data;await p.locator("#aiText").fill(q);await hit(p.locator("#aiRun"));
   await p.waitForFunction(()=>!aiRun.disabled);await p.waitForTimeout(280);
 }
 async function inspect(label){
   assert.deepEqual(errors,[]);
   assert.deepEqual(await last.evaluate(el=>[el,...el.querySelectorAll(".iv-task,.iv-rules,.iv-part")].filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2).map(x=>x.className)),[]);
   if(process.env.SC_TASK_SHOTS&&engine==="chromium")await p.screenshot({path:path.join(process.env.SC_TASK_SHOTS,width+"-"+label+".png")});
 }
 try{
  await p.clock.setFixedTime(new Date("2026-12-18T12:00:00"));
  await p.goto("https://example.test/seed");
  await p.evaluate(()=>{
    const events=["优酷会员花费","百度会员","会员大会","爱奇艺VIP","数学考试","英语考试"].map((title,i)=>({title,id:"task-"+i,date:["2026-12-25","2027-01-10","2027-01-12","2026-12-31","2027-01-08","2027-01-09"][i],mode:"down",group:"",time:"10:00",createdAt:i+1,updatedAt:i+1,order:i}));
    localStorage.setItem("schedule-cards-v1",JSON.stringify({events}));
    localStorage.setItem("schedule-cards-deepseek-device-v1","sk-synthetic-test");
  });
  await p.goto("https://example.test/");await hit(p.locator("#aiFab"));await p.waitForTimeout(330);
  const baseline=await value();
  for(const text of ["我每月会员支出不要超过200元","每个月的会员预算控制在两百元以内"]){
    await send(text,{read:{...read,windowText:"每月"}});
    assert.equal(await last.getByLabel("每月预算上限（元，可选）").inputValue({timeout:1300}),"200");
  }
  await send("帮我排个考试复习计划",{intent:"clarify"});
  assert.equal(await btn("核对 4 条草稿").count(),1);
  const count={...read,presentation:"count"};
  await send("不看花费，只查会员数量",{read:{...count,excludeTerms:["花费"]},rows:[["budget"],["list"]]});
  assert.match(await last.innerText(),/共有 2 条/);assert.equal(await last.locator(".iv-root,.sr-row").count(),0);
  await send("只告诉我本月和下月会员到期一共多少个，不要图表",{read:count});
  assert.equal(await last.locator(".iv-root,.sr-row").count(),0);
  await hit(last.locator(".iv-rules summary"));await last.getByLabel("订阅归属").selectOption("yes");
  await last.getByLabel("本机别名").fill("独立别名");await hit(btn("记在本机"));await p.waitForTimeout(200);
  assert.match(await last.innerText(),/共有 3 条/);
  await send("只看会员续费金额，不要清单也不要数量对比",{read,rows:[["budget"]]});
  assert.deepEqual(await last.locator("[data-part]").evaluateAll(xs=>xs.map(x=>x.dataset.part)),["budget"]);
  const prices=last.locator(".iv-price input[inputmode=decimal]");
  for(const [i,x] of ["87.65","0","10"].entries())await prices.nth(i).fill(x);
  await prices.last().blur();await hit(last.getByRole("checkbox").first());await inspect("试算");
  assert.equal(await last.locator(".iv-options").evaluateAll(rows=>rows.length===3&&rows.every(el=>el.firstElementChild.offsetTop===el.lastElementChild.offsetTop)),true);
  await hit(last.getByText("本机价格设置",{exact:true}));await hit(btn("记住已填价格"));
  const cap=last.getByLabel("每月预算上限（元，可选）");
  await cap.fill("9");assert.match(await last.innerText(),/超出预算 ¥1.00/);
  await cap.fill("20");assert.match(await last.innerText(),/预算剩余 ¥10.00/);
  const before=calls.length;
  await send("百度必须保留");
  assert.equal(await last.getByRole("checkbox",{name:/百度会员.*试算不续费/}).isDisabled(),true);
  await send("五十块以下的就先不用管了");
  assert.equal(await prices.count(),1);await hit(btn("查看全部"));
  assert.equal(await cap.inputValue(),"20");
  await send("只看超过50元的");
  assert.equal(await prices.count(),1);await hit(btn("查看全部"));assert.equal(await prices.count(),3);
  await send("除了刚才不续的，其他几个都提前三天告诉我");
  assert.equal(calls.length,before);assert.equal(await last.locator(".iv-task input[type=checkbox]").count(),2);
  await hit(btn("将当前天数设为本机默认"));
  await hit(btn("核对 2 条草稿"));assert.equal(await btn("保存所选 2 条").count(),1);assert.deepEqual(await value(),baseline);
  await send("第二个改成提前五天");
  assert.match(await last.innerText(),/2027-01-05/);assert.equal(calls.length,before);
  await send("排第二那个再往前挪两天，其他不动");
  assert.match(await last.innerText(),/2027-01-03/);
  await send("恢复上一步");assert.match(await last.innerText(),/2027-01-05/);
  await send("刚才那两个不要了");await hit(btn("恢复草稿"));
  assert.match(await last.innerText(),/2027-01-05/);assert.equal(calls.length,before);
  await send("给考试安排复习，避开周末，每门复习三次，每天最多两次，间隔一天，晚上八点半",{read:{tool:"search",terms:["考试"],presentation:"list"}});
  assert.equal(await last.getByLabel("安排时刻（可选）").inputValue(),"20:30");
  assert.equal(await last.getByLabel("跳过周六和周日").isChecked(),true);
  assert.equal(await last.getByLabel("每项复习次数").inputValue(),"3");
  assert.equal(await last.getByLabel("每天最多安排").inputValue(),"2");
  assert.equal(await btn("核对 6 条草稿").count(),1);
  await send("只给前两项会员提前三天加个提醒");
  assert.equal(await last.locator(".iv-task input:checked").count(),2);
  await send("把所有会员都往后推一个月");
  assert.equal(await last.getByLabel("时间单位").inputValue(),"month");
  assert.match(await last.innerText(),/2027-01-31/);await inspect("按月");
  assert.deepEqual(await value(),baseline);
  await send("给考试安排复习",{read:{tool:"search",terms:["考试"],presentation:"list"}});
  await inspect("复习");await hit(btn("核对 4 条草稿"));await hit(btn("保存所选 4 条"));
  assert.equal((await value()).length,10);
  await send("把本月和下月的会员都往后推30天",{read:{...read,windowText:"本月和下月"}});
  const edit=last.getByLabel("移动天数");assert.equal(await edit.inputValue(),"30");
  await edit.fill("15");await hit(last.locator(".iv-task input[type=checkbox]").first());
  await inspect("改期");
  await p.evaluate(()=>{const orig=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==="schedule-cards-v1")throw Error();orig.call(this,k,v);};window.restore=()=>Storage.prototype.setItem=orig;});
  await hit(btn("确认改期 2 条"));assert.match(await last.innerText(),/未保存/);
  await p.evaluate(()=>window.restore());await hit(btn("确认改期 2 条"));
  await p.reload();await hit(p.locator("#aiFab"));await p.waitForTimeout(350);
  const stored=await value();assert.equal(stored.length,10);
  assert.deepEqual([0,1,2,3].map(i=>stored.find(e=>e.id==="task-"+i).date),["2026-12-25","2027-01-25","2027-01-12","2027-01-15"]);
  await send("只看会员续费金额",{read,rows:[["budget"]]});
  assert.equal(await prices.first().inputValue(),"87.65");
  assert.doesNotMatch(JSON.stringify(calls),/独立别名|87\.65|task-0/);await inspect("已记住");
  await send("独立别名",{read:{tool:"search",terms:["独立别名"],presentation:"list"}});
  assert.match(await last.innerText(),/爱奇艺VIP/);
  await hit(btn("选择卡片"));await hit(last.locator(".ai-checklist input").first());
  await hit(btn("提前提醒"));assert.equal(await last.getByLabel("提前天数").inputValue(),"3");
  await p.evaluate(()=>localStorage.removeItem("schedule-cards-deepseek-device-v1"));
  await p.reload();await hit(p.locator("#aiFab"));await p.waitForTimeout(350);
  const checkpoint=calls.length;
  await send("不看花费，只查会员数量");assert.equal(calls.length,checkpoint);
  assert.match(await last.innerText(),/共有 3 条/);
  console.log(engine,width,"OK");
 }catch(e){console.log(engine,width,errors,(await last.innerText({timeout:300}).catch(()=>"")).slice(0,540));throw e;}
 finally{await p.close();}
}
(async()=>{
 for(const [id,engine] of Object.entries({chromium,webkit})){
  const b=await engine.launch(id==="webkit"&&process.env.SC_WEBKIT?{executablePath:process.env.SC_WEBKIT}:{});
  try{await Promise.all((process.argv[2]?[+process.argv[2]]:[320,390,430,1280]).map(w=>check(b,w,id)));}finally{await b.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});

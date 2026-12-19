const {chromium,webkit}=require("playwright-core"),assert=require("node:assert/strict"),path=require("node:path");
async function verify(b,engine,w){
 const touch=w<700,p=await b.newPage({viewport:{width:w,height:w===320?680:850},hasTouch:touch,isMobile:touch,colorScheme:w===430?"dark":"light"});
 const errors=[];
 p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(4000);
 const hit=async s=>(typeof s==="string"?p.locator(s):s).first()[touch?"tap":"click"]();
 const button=(name,root="body")=>p.locator(root).getByRole("button",{name,exact:true});
 const snap=async label=>{
   await p.waitForTimeout(350);assert.deepEqual(errors,[]);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(process.env.SC_SHOTS&&engine==="chromium"&&[390,1280].includes(w))
     await p.screenshot({path:path.join(process.env.SC_SHOTS,w+"-"+label+".png")});
 };
 const data=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("schedule-cards-v1")).events);
 const timers=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("schedule-cards-short-v1")));
 async function slide(el,sign){
   await el.scrollIntoViewIfNeeded();await p.waitForTimeout(210);
   const rect=await el.boundingBox(),x=rect.x+rect.width*(sign>0?.2:.8),y=rect.y+rect.height/2;
   if(engine==="chromium"){
    const c=await p.context().newCDPSession(p);
    for(let i=0;i<=8;i++)await c.send("Input.dispatchTouchEvent",{type:i?"touchMove":"touchStart",touchPoints:[{x:x+sign*16*i,y}]});
    await c.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await c.detach();
   }else await el.evaluate((node,{x,y,sign})=>{
     for(const [type,dx] of [["touchstart",0],["touchmove",20],["touchmove",128],["touchend",0]]){
      const e=new Event(type,{bubbles:true,cancelable:true});
      const point={clientX:x+sign*dx,clientY:y,identifier:1,target:node};
      Object.defineProperties(e,{touches:{value:type==="touchend"?[]:[point]},changedTouches:{value:[point]}});
      node.dispatchEvent(e);
     }
   },{x,y,sign});
   await p.waitForTimeout(330);
 }
 let api=0;
 await p.route("**/*",r=>{
   const f=new URL(r.request().url()).pathname.slice(1)||"index.html";
   if(f==="api/ai"){api++;return r.fulfill({json:{read:{tool:"search",terms:["复习"],presentation:"list"}}});}
   if(f==="seed")return r.fulfill({contentType:"text/html",body:"<!doctype html>"});
   if(["index.html","views.js","schedule-ai.js","dialogue.js","qrcode.js","tune-panel.js"].includes(f))
    return r.fulfill({path:path.join(__dirname,"..",f)});
   return r.abort();
 });
 let stage="初始";
 try{
   await p.goto("https://example.test/seed");
   await p.evaluate(()=>{
    const events=["英语复习","数学复习","健康记录","读书记录"].map((title,i)=>({
     title,id:"item"+i,mode:"up",date:"2026-09-12",group:"学习",createdAt:1,updatedAt:2,
     archivedAt:i>1?new Date(2026,13-i,12).getTime():undefined
    }));
    localStorage.setItem("schedule-cards-v1",JSON.stringify({events}));
    localStorage.setItem("schedule-cards-deepseek-device-v1","sk-synthetic-test");
   });
   await p.goto("https://example.test/");await hit("#arBtn");await p.waitForTimeout(400);
   if(process.env.SC_BASELINE){
    const before=[await p.locator("#arNewFolder").count(),await p.locator("#scNewTemplate").count()];
    await hit("#arDone");await p.waitForTimeout(500);await hit("#aiFab");await p.fill("#aiText","复习");await hit("#aiRun");
    const el=p.locator("#aiTurns .sr-row").first();await el.waitFor();
    if(touch)await slide(el,-1);else await el.click({button:"right"});
    before.push(await p.locator("#cmMask:not([hidden]),#aiTurns .is-open").count());
    console.log(engine,w,"baseline",before);assert.deepEqual(before,[1,1,1]);return;
   }
   stage="主页进入全部归档与文件夹直达";
   await hit("#arDone");await p.waitForTimeout(450);
   await p.evaluate(()=>{
     const key="schedule-cards-v1",d=JSON.parse(localStorage.getItem(key));
     d.archiveFolders=["Apple电池健康度","长期记录","ABCDEFGHIJKL"];
     d.events[2].archiveFolder=d.archiveFolders[0];
     localStorage.setItem(key,JSON.stringify(d));
   });
   await p.reload();await hit("#arBtn");await p.waitForTimeout(400);
   const title=()=>p.locator("#arHead .g-name").innerText();
   const quick=p.locator("#board .ar-shortcuts [data-folder]");
   const initial=await title();
   if(initial==="归档区")await hit(p.locator(".ar-directory button").first());
   assert.deepEqual([initial,await quick.count()],["全部归档",3]);
   const checkAll=async()=>{
     assert.equal(await title(),"全部归档");assert.equal(await p.locator("#arCount").innerText(),"2");
     assert.equal(await p.locator("#board .ar-sec").count(),2);
     assert.deepEqual(await quick.locator("span").allTextContents(),["Apple电池健康度","长期记录","ABCDEFGHIJKL"]);
     assert.deepEqual(await quick.locator("small").allTextContents().then(a=>a.map(parseFloat)),[1,0,0]);
     assert.ok(await quick.evaluateAll(nodes=>{
       const top=document.querySelector("#arHead").getBoundingClientRect().bottom;
       const end=document.querySelector(".ar-sec").getBoundingClientRect().top;
       return nodes.every(n=>{const r=n.getBoundingClientRect();return r.top>=top-1&&r.bottom<=end+1&&r.height>=44&&r.right<=innerWidth&&r.left>=0&&n.scrollWidth<=n.clientWidth+1;});
     }));
   };
   await checkAll();await snap("全部归档");
   const original=await data();
   await hit(quick.first());assert.equal(await title(),"Apple电池健康度");
   assert.equal(await p.locator("#board [data-id=item2]").count(),1);
   assert.equal(await p.locator("#board [data-id=item3]").count(),0);
   stage="同一文件夹从全部归档和目录进入后分别返回";
   const back=async(label,destination)=>{
     const before=await p.locator("#arBack").innerText();
     await hit("#arBack");
     assert.deepEqual([before,await title()],[label,destination]);
   };
   await snap("快捷进入文件夹");
   assert.ok(await p.locator("#arHead").evaluate(head=>{
     const box=s=>head.querySelector(s).getBoundingClientRect();
     const back=box("#arBack"),name=box(".g-name"),manage=box("#arManage");
     return back.height>=44&&back.right<=name.left&&name.right<=manage.left&&manage.right<=innerWidth;
   }));
   await back("‹ 全部归档","全部归档");await checkAll();
   await back("‹ 目录","归档区");
   await hit('[data-folder="Apple电池健康度"]');assert.equal(await title(),"Apple电池健康度");
   await back("‹ 目录","归档区");
   await hit(p.locator(".ar-directory button").first());await checkAll();
   await hit(quick.first());
   await hit("#arBtn");await p.waitForTimeout(450);await hit("#arBtn");await p.waitForTimeout(330);await checkAll();
   await hit(quick.nth(1));assert.equal(await title(),"长期记录");assert.equal(await p.locator("#arCount").innerText(),"0");
   stage="空文件夹返回全部归档、未分组返回目录";
   await back("‹ 全部归档","全部归档");await checkAll();
   await back("‹ 目录","归档区");await hit('[data-folder=""]');assert.equal(await title(),"未分组");
   assert.equal(await p.locator("#arCount").innerText(),"1");
   await back("‹ 目录","归档区");await hit("#arDone");await p.waitForTimeout(450);await hit("#arBtn");await p.waitForTimeout(350);await checkAll();
   assert.deepEqual(await data(),original);
   await hit("#arBtn");await p.waitForTimeout(450);
   await p.evaluate(()=>{
     const key="schedule-cards-v1",d=JSON.parse(localStorage.getItem(key));
     delete d.events[2].archiveFolder;delete d.archiveFolders;localStorage.setItem(key,JSON.stringify(d));
   });
   await p.reload();await hit("#arBtn");await p.waitForTimeout(350);
   assert.equal(await title(),"全部归档");assert.equal(await quick.count(),0);
   stage="新建归档文件夹";
   const first=(await data())[2];await hit("#arNewFolder");await p.fill("#gpInput","健康");await hit("#gpOk");
   await hit("#arBack");await snap("归档目录");await hit('[data-folder=""]');
   stage="移动归档";
   const old=p.locator('#board [data-id="item2"]').first();
   if(touch){await slide(old,1);await hit('#board [data-act="folder"]');}
   else{await old.click({button:"right"});await hit('#cmOpts [data-act="folder"]');}
   await hit(button("健康","#cmOpts"));
   const moved=(await data())[2];assert.equal(moved.archiveFolder,"健康");assert.equal(moved.group,"学习");assert.equal(moved.archivedAt,first.archivedAt);
   await hit("#arBack");await hit('[data-folder="健康"]');assert.equal(await p.locator(".ar-sec").count(),1);await snap("文件夹内");
   await p.reload();await p.waitForTimeout(400);if(!await p.locator("#arHead").isVisible())await hit("#arBtn");
   await hit('[data-folder="健康"]');await hit("#arManage");await hit(button("重命名","#cmOpts"));await p.fill("#gpInput","健康档案");await hit("#gpOk");
   assert.equal((await data())[2].archiveFolder,"健康档案");
   await back("‹ 全部归档","全部归档");
   await hit('[data-folder="健康档案"]');
   await hit("#arManage");await hit(button("移入归档日程","#cmOpts"));await hit(p.locator("#cmOpts button").filter({hasText:"读书记录"}));
   assert.equal(await p.locator(".ar-sec").count(),2);assert.equal((await data())[3].archiveFolder,"健康档案");
   await hit("#arManage");await hit(button("删除文件夹","#cmOpts"));await hit("#askOk");
   assert.equal((await data())[2].archiveFolder,undefined);assert.equal((await data())[2].archivedAt,first.archivedAt);
   await hit("#arDone");await p.waitForTimeout(500);
   stage="模板";
   await hit("#scBtn");await hit("#scNewTemplate");await p.fill("#scTitle","专注");await p.fill("#scNote","复习");await p.fill("#scM","25");await hit("#scStart");
   assert.equal((await timers()).items.length,0);
   await hit(".sc-launch");const one=(await timers()).items[0];assert.equal(one.target-one.startAt,1500000);assert.equal(one.note,"复习");
   await snap("倒计时模板");await p.reload();await p.waitForTimeout(400);
   if(!await p.locator("#scView").isVisible())await hit("#scBtn");
   await hit(".sc-template-more");await hit(button("编辑模板","#cmOpts"));await p.fill("#scM","35");await hit("#scStart");await hit(".sc-launch");
   const after=(await timers()).items;assert.equal(after.length,2);assert.deepEqual(after[0],one);assert.equal(after[1].target-after[1].startAt,2100000);
   await hit(".sc-template-more");await hit(button("删除模板","#cmOpts"));await hit("#askOk");assert.deepEqual((await timers()).items,after);
   stage="固定钟点与保存失败";
   await hit("#scNewTemplate");await p.fill("#scTitle","晨读");await hit('label[for="scKindAt"]');
   const hour=await p.evaluate(()=>{const h=(new Date().getHours()+23)%24;
    const at=document.getElementById("scAt");at.value=String(h).padStart(2,"0")+":00";at.dispatchEvent(new Event("input",{bubbles:true}));return h;});
   const failOnce=key=>p.evaluate(k=>{
    const save=Storage.prototype.setItem;
    Storage.prototype.setItem=function(name,v){if(name===k){Storage.prototype.setItem=save;throw Error("test storage");}return save.call(this,name,v);};
   },key);
   await failOnce("schedule-cards-short-v1");await hit("#scStart");
   assert.equal(await p.locator("#scSaveError").isVisible(),true);
   assert.equal((await timers()).templates.length,0);
   await hit("#scStart");await hit(".sc-launch");
   const at=(await timers()).items.at(-1);
   assert.equal(await p.evaluate(({hour,startAt,target})=>{
    const expected=new Date(startAt);expected.setHours(hour,0,0,0);if(+expected<=startAt)expected.setDate(expected.getDate()+1);
    return +expected===target;
   },{hour,...at}),true);
   await hit("#scDone");await p.waitForTimeout(500);
   stage="问答";
   await hit("#aiFab");await p.fill("#aiText","复习");await hit("#aiRun");
   const cards=p.locator("#aiTurns .sr-row");await cards.first().waitFor();await p.waitForTimeout(400);
   async function action(id,op,dir){
     stage="问答 "+op;
     const row=p.locator('[data-ai-card="'+id+'"]').last();
     if(touch){await slide(row,dir);if(op==="edit")await snap("问答右滑");if(op==="arc")await snap("问答左滑");await hit('#aiTurns .lsw-acts.is-open [data-act="'+op+'"]');}
     else{await row.click({button:"right"});if(op==="edit")await snap("问答右键");await hit('#cmOpts [data-act="'+op+'"]');}
   }
   await action("item0","pin",1);assert.ok((await data())[0].pinned);
   await action("item0","pin",1);assert.ok(!(await data())[0].pinned);
   await action("item0","edit",1);await p.fill("#fTitle","英语复习计划");await hit('#form [type="submit"]');
   assert.equal((await data())[0].title,"英语复习计划");assert.match(await cards.first().innerText(),/复习计划/);
   await failOnce("schedule-cards-v1");await action("item0","arc",-1);
   await hit("#askOk");assert.equal(await cards.count(),2);assert.ok(!(await data())[0].archivedAt);
   await action("item0","arc",-1);assert.equal(await cards.count(),1);assert.ok((await data())[0].archivedAt);
   await action("item1","del",-1);await hit("#cfCancel");assert.equal(await cards.count(),1);
   await action("item1","del",-1);await hit("#cfOk");assert.equal(await cards.count(),0);
   assert.ok((await data())[1].deletedAt);assert.equal(api,1);assert.deepEqual(errors,[]);
   await hit(button("去归档查",".ai-turn:last-child"));await p.waitForTimeout(320);
   await action("item0","restore",-1);assert.ok(!(await data())[0].archivedAt);assert.equal(await p.locator(".ai-turn:last-child .sr-row").count(),0);
   assert.equal(api,1);
   await p.reload();await p.waitForTimeout(260);assert.equal((await timers()).templates[0].at,String(hour).padStart(2,"0")+":00");
   assert.ok((await data())[1].deletedAt);assert.ok(!(await data())[0].archivedAt);
   console.log(engine,w,"OK");
 }catch(e){console.error(engine,w,stage,errors,e.message.slice(0,330));throw e;}
 finally{await p.close();}
}
(async()=>{
 for(const engine of ["chromium","webkit"]){
  const b=await ({chromium,webkit})[engine].launch(engine==="webkit"&&process.env.SC_WEBKIT?{executablePath:process.env.SC_WEBKIT}:{});
  try{
   const results=await Promise.allSettled((process.argv[2]?[+process.argv[2]]:[320,390,430,1280]).map(w=>verify(b,engine,w)));
   if(results.some(r=>r.status==="rejected"))process.exitCode=1;
  }finally{await b.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});

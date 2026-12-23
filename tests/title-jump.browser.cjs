// Exercise the actual menu and scroll destination with isolated local data.
const {chromium,webkit}=require("playwright-core");
const assert=require("node:assert/strict"),path=require("node:path");
async function check(browser,width,android){
  const mobile=width<700;
  const page=await browser.newPage({viewport:{width,height:760},hasTouch:mobile,isMobile:mobile});
  page.setDefaultTimeout(3500);
  try{
    await page.route("**/*",r=>{
      const file=new URL(r.request().url()).pathname.slice(1)||"index.html";
      return /^(index\.html|(views|schedule-ai|dialogue|qrcode|tune-panel)\.js)$/.test(file)
        ?r.fulfill({path:path.join(__dirname,"..",file)}):r.abort();
    });
    await page.addInitScript(()=>{
      const events=Array.from({length:20},(_,i)=>({
        title:"日程"+i,id:"e"+i,mode:"up",date:"2026-09-12",group:"组"+Math.floor(i/2),
        createdAt:i+1,updatedAt:30,color:"#ef4d4d"
      }));
      localStorage.setItem("schedule-cards-v1",JSON.stringify({events}));
    });
    await page.goto("https://schedule.test/");
    const session=android&&mobile?await page.context().newCDPSession(page):null;
    const menuOpen=()=>!!document.querySelector("#brandTitle[aria-expanded=true],#cbarTitle[aria-expanded=true]");
    for(const slide of [true,false]){
      const title=slide?"#brandTitle":"#cbarTitle";
      const center=async loc=>{
        const b=await loc.boundingBox();
        return {x:b.x+b.width/2,y:b.y+b.height/2};
      };
      const start=await center(page.locator(title));
      async function finger(type,pt=start){
        if(session)return session.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[pt]});
        if(!mobile){
          if(type==="touchEnd")return page.mouse.up();
          await page.mouse.move(pt.x,pt.y);
          if(type==="touchStart")await page.mouse.down();
          return;
        }
        await page.evaluate(({title,type,pt})=>{
          const target=document.querySelector(title);
          const t={identifier:1,target,clientX:pt.x,clientY:pt.y};
          target.dispatchEvent(Object.assign(new Event(type.toLowerCase(),{bubbles:true,cancelable:true}),{
            touches:type==="touchEnd"?[]:[t],changedTouches:[t]}));
        },{title,type,pt});
      }
      await finger("touchStart");
      await page.waitForFunction(menuOpen);
      if(session&&slide)await page.locator(title).dispatchEvent("contextmenu",{pointerType:"touch",button:2});
      assert(await page.evaluate(menuOpen),"长按触发系统菜单后分组菜单被关闭");
      await page.waitForTimeout(450);
      const row=page.locator(".tj-item").nth(slide?5:0);
      const name=await row.locator(".tj-name").textContent();
      if(slide)await finger("touchMove",await center(row));
      await finger("touchEnd");
      if(!slide){
        if(session)await page.locator("#tjAnchor").dispatchEvent("contextmenu",{pointerType:"touch"});
        await row[mobile?"tap":"click"]();
      }
      await page.waitForFunction(name=>{
        const top=[...document.querySelectorAll("#board .group-head .g-name")].find(el=>el.textContent===name).closest(".group-head").getBoundingClientRect().top;
        return !document.querySelector("#brandTitle[aria-expanded=true],#cbarTitle[aria-expanded=true]") && top>=0 && top<180;
      },name);
      await page.waitForTimeout(550);
      console.log(width,title,name,await page.evaluate(()=>scrollY));
    }
    if(!mobile){
      await page.locator("#brandTitle").click({button:"right"});
      await page.waitForFunction(menuOpen);
      await page.mouse.click(20,700,{button:"right"});
      assert(!await page.evaluate(menuOpen));
    }
  }finally{await page.close();}
}
(async()=>{
  for(const engine of [chromium,webkit].filter(e=>!process.argv[2]||e.name()===process.argv[2])){
    const browser=await engine.launch();
    try{
      console.log(engine.name());
      await Promise.all([390,320,430,1280].map(w=>check(browser,w,engine===chromium)));
    }finally{await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
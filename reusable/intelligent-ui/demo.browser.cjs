const {chromium,webkit}=require("playwright-core"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url"),path=require("node:path");
async function check(browser,width,engine){
 const touch=width<700,p=await browser.newPage({viewport:{width,height:844},isMobile:touch,hasTouch:touch});
 const hit=async el=>p.locator(el)[touch?"tap":"click"]();
 p.setDefaultTimeout(4500);
 const issues=[];
 p.on("pageerror",e=>issues.push(e.message));
 await p.route(/^https?:/,route=>{issues.push("network");return route.abort();});
 try{
  await p.goto(pathToFileURL(path.join(__dirname,"demo.html")).href);
  const fit=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await fit();
  assert.equal(await p.locator("label").count(),5);
  await hit("[data-component=groups] button:last-child");
  assert.equal(await p.locator("label").count(),2);
  await hit("#toggle");assert.equal(await p.locator("[data-component=groups]").count(),0);
  await hit("#undo");assert.equal(await p.locator("label").count(),2);
  await hit("label:first-of-type");await hit("#preview");await fit();
  assert.match(await p.locator("#review li").innerText(),/月相/);
  await hit("#cancel");assert.equal(await p.locator("input:disabled").count(),0);
  await hit("#preview");await hit("#save");await hit("#all");
  assert.equal(await p.locator("input:disabled").count(),1);
  await p.reload();assert.equal(await p.locator("input:disabled").count(),0);
  assert.deepEqual(issues,[]);console.log(engine,width,"OK");
 }catch(e){console.log(engine,width,issues);throw e;}
 finally{await p.close();}
}
(async()=>{
 for(const [name,engine] of Object.entries({chromium,webkit})){
  const b=await engine.launch(name==="webkit"&&process.env.SC_WEBKIT?{executablePath:process.env.SC_WEBKIT}:{});
  try{await Promise.all([320,390,430,1280].map(w=>check(b,w,name)));}finally{await b.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});

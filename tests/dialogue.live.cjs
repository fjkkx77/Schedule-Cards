// Local-only, opt-in real model evaluation. No keys in arguments, logs, browser storage or files.
const http=require("node:http"), {randomBytes}=require("node:crypto"), {EventEmitter}=require("node:events");
const api=require("../api/ai.js"),cases=require("./dialogue.cases.cjs");
const proxy=process.env.HTTPS_PROXY;
if(!proxy||!/^https?:$/.test(new URL(proxy).protocol))throw Error("代理不可用，未发起请求");
http.setGlobalProxyFromEnv({HTTPS_PROXY:proxy});
const nonce=randomBytes(24).toString("hex");
const language=process.argv.includes("--language");
const goals=!language&&process.argv.includes("--goals");
// Never forward the key to the browser under test. Only synthetic inputs reach the existing handler.
async function runGoals(key,res){
 const {chromium}=require("playwright-core"),{Writable}=require("node:stream");
 const {verify}=require("./goals.browser.cjs");
 const b=language?null:await chromium.launch();
 let count=0,done=0,pass=0,halt=false;
 const invoke=async body=>{
   if(res.destroyed||halt||count>=(language?120:24))throw Error("stopped");
   count++;
   const chunks=[];
   const out=new Writable({write(chunk,encoding,cb){chunks.push(Buffer.from(chunk));cb();}});
   out.setHeader=(k,v)=>{if(k.toLowerCase()==="content-type")out.type=v;};
   out.status=n=>{out.statusCode=n;return out;};
   out.json=data=>out.end(JSON.stringify(data));
   const close=()=>out.destroy();
   res.once("close",close);
   try{
     await api({method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+key},body},out);
   }finally{res.off("close",close);}
   const status=out.statusCode||502;
   if(status!==200)halt=true;
   return {status,body:Buffer.concat(chunks),contentType:out.type||"application/json"};
 };
 try{
   if(language){
     const run=require("./language.browser.cjs");
     let first=0,writes=0,skipped=0;
     const times=[];
     await run(invoke,r=>{
       if(r.failure==="stopped"){skipped++;return;}
       done++;if(r.pass){pass++;if(r.calls===1)first++;}
       if(r.write){writes++;halt=true;}
       if(r.ms)times.push(r.ms);
       if(!r.pass)console.log("FAIL",JSON.stringify(r));
       if(done%10===0)console.log({done,count,pass,first,writes});
       if(!res.destroyed)res.write(JSON.stringify({done,message:"已验 "+done+" 句，通过 "+pass+" 句，已用 "+count+" 次请求。"})+"\n");
     },()=>halt||res.destroyed||count>=120);
     times.sort((a,b)=>a-b);
     console.log("FINAL",JSON.stringify({count,done,skipped,untested:120-done,pass,first,writes,median:times[Math.floor(times.length/2)],p95:times[Math.floor(times.length*.95)]}));
     if(!res.destroyed)res.write(JSON.stringify({done,message:"本轮结束。共 "+count+" 次请求，"+done+" 句中通过 "+pass+" 句，未验 "+(120-done)+" 句。可关闭页面。"})+"\n");
     return;
   }
   await verify(b,390,invoke,result=>{
     done++;if(result.pass)pass++;
     console.log(JSON.stringify(result));
     const message=done+" / 8　通过 "+pass+"　已调用 "+count+" 次"+(halt?"　已停止后续调用":"");
     res.write(JSON.stringify({done,message})+"\n");
     if(halt||res.destroyed)throw Error("stopped");
   });
 }finally{key="";if(b)await b.close();}
}
let started=false,origin;
const page=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>日程助手 · 本机验收</title><style>body{background:#edf2f8;color:#192c43;font:16px/1.7 system-ui;padding:5vw}main{max-width:32rem;margin:6vh auto;background:white;border-radius:24px;box-shadow:0 10px 36px #16365c10;padding:clamp(18px,5vw,42px)}h1{font-size:1.5rem;margin:4px 0}small{font-weight:700;color:#275aae}input,button,progress{font:inherit;padding:10px;border-radius:12px;box-sizing:border-box;width:100%;margin:6px 0}input{border:1px solid #9dacbf}button{background:#245ac5;color:white;border:0}p{color:#4a5f74}progress{padding:0}</style>
<main><small>日程助手　/　本机验收</small><h1>100 条自然语言测试</h1><p>只使用合成问句。密钥仅在本机内存中用于通过现有代理请求 DeepSeek，按账户计费。不会读取你的日程或保存密钥。</p>
<form autocomplete="off"><label>DeepSeek API 密钥<input type="password" autocomplete="off" required pattern="sk-[a-zA-Z0-9_\\-]{8,120}"></label><button>开始 100 条测试</button></form><progress hidden max="100" value="0"></progress><p role="status">测试中请保持此页打开。关闭页面会中止余下请求。</p></main>
<script nonce="${nonce}">const form=document.querySelector("form"),input=document.querySelector("input"),statusText=document.querySelector("[role=status]"),bar=document.querySelector("progress");
form.onsubmit=async e=>{e.preventDefault();form.hidden=true;bar.hidden=false;statusText.textContent="正在核对第一条…";
try{const call=fetch("/run",{method:"POST",headers:{"X-Session":"${nonce}","Content-Type":"text/plain"},body:input.value.trim()});input.value="";
const r=await call;if(!r.ok)throw Error();const reader=r.body.pipeThrough(new TextDecoderStream()).getReader();let buf="";
while(true){const {value,done}=await reader.read();if(done)break;buf+=value;const lines=buf.split("\\n");buf=lines.pop();
for(const line of lines){const item=JSON.parse(line);bar.value=item.done;statusText.textContent=item.message;}}
}catch{statusText.textContent="测试连接中断，请返回对话查看进度。";}};</script></html>`;
const server=http.createServer(async(req,res)=>{
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Content-Security-Policy","default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; frame-ancestors 'none'; form-action 'none'");
  if("http://"+req.headers.host!==origin||started){res.writeHead(403).end();return;}
  if(req.method==="GET"&&req.url==="/"){
    const html=language?page.replace("100 条自然语言测试","日程理解与界面验收").replace("开始 100 条测试","开始测试（含重试最多 120 次）").replace('max="100"','max="120"'):goals?page.replace("100 条自然语言测试","8 项智能界面实测").replace("开始 100 条测试","开始测试（最多 24 次付费调用）").replace('max="100"','max="8"'):page;
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end(html);return;
  }
  if(req.url!=="/run"||req.method!=="POST"||req.headers.origin!==origin||req.headers["x-session"]!==nonce){res.writeHead(403).end();return;}
  let key="";
  for await(const chunk of req){key+=chunk;if(key.length>128)break;}
  if(started||!/^sk-[a-zA-Z0-9_-]{8,120}$/.test(key)){res.writeHead(400).end();return;}
  started=true;
  res.writeHead(200,{"Content-Type":"application/x-ndjson; charset=utf-8"});
  if(goals||language){
    try{await runGoals(key,res);}
    catch{res.write(JSON.stringify({done:0,message:"已停止，请检查调用状态与浏览器环境。"})+"\n");}
    finally{key="";res.end();server.close();}
    return;
  }
  let done=0,pass=0,index=0,stop=false,errors=0;
  const report=message=>res.write(JSON.stringify({done,message})+"\n");
  async function worker(){
    while(!stop&&!res.destroyed&&index<cases.length){
      const i=index++, {text,topics,name,accept}=cases[i];
      const out=new EventEmitter();
      out.setHeader=()=>{};out.status=code=>{out.code=code;return out};out.json=d=>{out.data=d};
      await api({method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+key},
        body:{task:"plan",text,topics,history:topics.map(t=>({text:t.text,outcome:"cards"})),context:topics.length?["query"]:[]}},out);
      done++;
      if(out.code!==200){
        console.log(i+1,"HTTP",out.code);
        errors++;
        if([401,402,429].includes(out.code)||errors>=5)stop=true;
      }else if(accept(out.data))pass++;
      else console.log("未通过",i+1,name,JSON.stringify(out.data).replace(/sk-[\w-]+/g,"[hidden]").slice(0,300));
      report("完成 "+done+" / 100　通过 "+pass);
    }
  }
  await workerFirst();
  async function workerFirst(){
    const rest=cases.splice(1);
    await worker();
    cases.push(...rest);
    if(errors)stop=true;
    if(!stop)await Promise.all([worker(),worker(),worker()]);
  }
  key="";
  console.log(JSON.stringify({done,pass,errors}));
  report((stop?"已中止，请查看对话。":"验收结束，可以关闭此页。")+"完成 "+done+" 条，通过 "+pass+" 条，接口错误 "+errors+" 条。");
  res.end();server.close();
});
server.listen(0,"127.0.0.1",()=>{origin="http://127.0.0.1:"+server.address().port;console.log(origin);});
setTimeout(()=>{if(!started)server.close();},30*60*1000).unref();

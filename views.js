/* Pure UI contract. The model chooses arrangement only. No markup, selectors,
   commands, numerical answers or card data are accepted in a layout. */
(function(root,factory){
  if(typeof module==="object"&&module.exports)module.exports=factory(require('./schedule-ai.js'));
  else root.ScheduleViews=factory(root.ScheduleAI);
})(globalThis,function(A){
  "use strict";
  const names={total:"日程数量",next:"最近日程",peak:"最忙日期",calendar:"日历",week:"按日期",timeline:"时间轴",
    list:"日程清单",range:"时间范围",compare:"月份对比",create:"安排日程",actions:"选择卡片",summary:"分布摘要",budget:"金额试算"};
  const axes={month:"月份",day:"日期",group:"分组",weekday:"星期",status:"状态",hour:"时段"};
  for(const [kind,title] of Object.entries({bars:"分布",line:"趋势",ring:"占比",heat:"热力",table:"统计"}))
    for(const [key,label] of Object.entries(axes))names[kind+"."+key]=label+title;
  const valid=id=>typeof id==="string"&&Object.hasOwn(names,id);
  function layout(rows){
    if(!Array.isArray(rows)||!rows.length||rows.length>12)return null;
    const seen=new Set();
    for(const row of rows){
      if(!Array.isArray(row)||!row.length||row.length>2)return null;
      for(const key of row){
        if(!valid(key)||seen.has(key)||seen.size>=12)return null;
        seen.add(key);
      }
    }
    if(seen.has("list")&&seen.has("timeline"))return null;
    return rows.map(row=>row.slice());
  }
  function edit(rows,ops){
    if(!layout(rows)||!Array.isArray(ops)||!ops.length||ops.length>10)return null;
    let result=layout(rows);
    for(const op of ops){
      if(!Array.isArray(op))return null;
      const [verb,id,target]=op;
      if(!valid(id)||!["remove","add","replace","before","after","beside"].includes(verb))return null;
      const exists=result.flat().includes(id);
      if(verb==="remove"||verb==="replace"){
        if(!exists||op.length!==(verb==="remove"?2:3)||verb==="replace"&&!valid(target))return null;
        result=result.map(r=>r.flatMap(k=>k!==id?[k]:verb==="remove"?[]:[target])).filter(r=>r.length);
      }else if(verb==="add"){
        if(exists||op.length!==2)return null;
        result.push([id]);
      }else{
        if(op.length!==3||!valid(target)||id===target)return null;
        result=result.map(r=>r.filter(k=>k!==id)).filter(r=>r.length);
        const i=result.findIndex(r=>r.includes(target));
        if(i<0)return null;
        if(verb==="beside")result[i].push(id);
        else result.splice(i+Number(verb==="after"),0,[id]);
      }
    }
    return layout(result);
  }
  function key(item,axis){
    const day=item.day;
    switch(axis){
      case "day":return day;
      case "month":return day.slice(0,7);
      case "weekday":return "周"+"一二三四五六日"[(new Date(day+"T00:00:00Z").getUTCDay()+6)%7];
      case "group":return item.group?"分组 · "+item.group:"未分组";
      case "hour":return item.time?item.time.slice(0,2)+":00":"未定时";
      case "status":return item.status;
    }
  }
  const shift=(date,n)=>new Date(Date.parse(date+"T00:00:00Z")+86400000*n).toISOString().slice(0,10);
  function months(month,offset){
    const d=new Date(month+"-01T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth()+offset);
    return d.toISOString().slice(0,7);
  }
  function buckets(items,axis,span){
    const bins=new Map();
    if(span&&["month","day"].includes(axis)){
      const month=axis==="month";
      let x=span[0].slice(0,month?7:10),end=span[1].slice(0,month?7:10);
      while(x<=end&&bins.size<=366){
        bins.set(x,0);
        if(x===end)break;
        x=month?months(x,1):shift(x,1);
      }
      if(bins.size>366)bins.clear();
    }
    if(axis==="weekday")for(const ch of "一二三四五六日")bins.set("周"+ch,0);
    for(const item of items){const id=key(item,axis);bins.set(id,(bins.get(id)||0)+1);}
    const rows=[...bins];
    if(axis!=="weekday")rows.sort((a,b)=>a[0].localeCompare(b[0]));
    return rows;
  }
  function filter(items,facets,except){
    const pairs=Object.entries(facets);
    return items.filter(item=>pairs.every(([axis,value])=>axis===except||key(item,axis)===value));
  }
  function pair(text,base){
    const match=/(上个?月|本月|这个月|下个?月)(?:和|与|跟|、|对比|相比|以及|到|至)(上个?月|本月|这个月|下个?月)/.exec(text);
    if(!match)return null;
    const keys=match.slice(1).map(s=>months(base.slice(0,7),s.startsWith("上")?-1:s.startsWith("下")?1:0)).sort();
    return {word:match[0],keys,dates:[keys[0]+"-01",shift(months(keys[1],1)+"-01",-1)]};
  }
  // Preview only complete allow-listed rows. Never execute a partial plan.
  function preview(raw){
    if(earlyRead(raw))raw=raw.replace(/^\s*\{\s*"read"\s*:\s*\{[^{}]{1,1800}\}\s*,/,"{");
    const start=/^\s*\{\s*"rows"\s*:\s*\[/.exec(raw);
    if(!start)return null;
    const result=[];
    let rest=raw.slice(start[0].length);
    while(result.length<12){
      const row=/^\s*(\[\s*"[a-z.]+"(?:\s*,\s*"[a-z.]+")?\s*\])\s*([,\]])/.exec(rest);
      if(!row)break;
      result.push(JSON.parse(row[1]));
      if(row[2]==="]")break;
      rest=rest.slice(row[0].length);
    }
    return layout(result);
  }
  async function readStream(body,progress,partial){
    let shown=false;
    const reader=body.getReader(),decoder=new TextDecoder();
    let buf="",raw="",count=0,finish="",done=false;
    function line(s){
      if(!s.startsWith("data:"))return;
      const data=s.slice(5).trim();
      if(data==="[DONE]"){done=true;return;}
      const part=JSON.parse(data).choices?.[0];
      const chunk=part?.delta?.content;
      if(typeof chunk==="string"){
        raw+=chunk;
        if(raw.length>65536)throw Error();
        if(raw.length<=2000){
          if(!shown&&partial){const q=earlyRead(raw);if(q){shown=true;partial(q);}}
          const rows=preview(raw);
          if(rows&&rows.length>count){count=rows.length;progress(rows);}
        }
      }
      if(part?.finish_reason)finish=part.finish_reason;
    }
    try{
      while(!done){
        const item=await reader.read();
        buf+=decoder.decode(item.value,{stream:!item.done});
        const lines=buf.split("\n");buf=lines.pop();
        for(const s of lines)line(s);
        if(item.done){line(buf);break;}
        if(buf.length>131072)throw Error();
      }
      if(!done||finish!=="stop")throw Error();
      const obj=JSON.parse(raw);
      if(!obj||typeof obj!=="object"||Array.isArray(obj))throw Error();
      return obj;
    }finally{await reader.cancel().catch(()=>{});}
  }
  // Money belongs to the local, temporary scenario. Never derive prices from titles or notes.
  function moneyValue(value){
    if(/^\d/.test(value))return cents(value);
    const m=/^([一二两三四五六七八九])百(?:零?([一二两三四五六七八九十]+))?$/.exec(value);
    if(m&&m[2]&&!value.includes("零")&&!m[2].includes("十"))return NaN;
    const n=m?A.integer(m[1])*100+(m[2]?A.integer(m[2]):0):A.integer(value);
    return Number.isFinite(n)?cents(String(n)):NaN;
  }
  const price="(\\d+(?:\\.\\d{1,2})?|[零一二两三四五六七八九十百]+)(?:块钱|块|元)";
  function ceiling(source){
    const t=A.unquote(source).replace(/\s/g,"");
    if(!/每个?月|月度|月预算|按月|逐月/.test(t)||/[-−.]\d|\d+\.\d{3}/.test(t)||/不设|不限制|不要限制|取消预算|不用控制/.test(t))return;
    const values=[...t.matchAll(new RegExp(price,"g"))];
    if(values.length!==1||!/不超过|别超过|不要超过|上限|预算|控制在|最多|封顶|以内/.test(t))return;
    const amount=moneyValue(values[0][1]);
    if(Number.isSafeInteger(amount))return amount;
  }
  // A fallback is safe only when every token belongs to one read-only
  // task. Unknown names, time windows, exclusions and references stay
  // with the normal planner. This path never generates events or writes.
  function canonicalRead(source){
    const s=source.replace(/[\s，,。？！!?]/g,"");
    const base={tool:"search",presentation:"list"};
    if(/会员|订阅/.test(s)&&ceiling(s)!==undefined&&!A.presentationRequest(source).hideMoney){
      const amount=new RegExp(price);
      const rest=s.replace(amount,"").replace(/每个月|每月|月度|按月|逐月|月预算|会员|订阅|续费|支出|费用|预算|开销|花费|金额|封顶|上限|控制在|控制|尽量|别超过|不要超过|不超过|最多|以内|帮我|我想|一下|请|我的|的|我|把|将|在/g,"");
      if(!rest)return {...base,category:"subscription"};
    }
    if(s.includes("考试")&&workflow(source)?.kind==="study"){
      const rest=s.replace(/帮我|给我|请|我想|我的|为|给|全部|所有|各个|考试|复习|制定|做个|安排|规划|计划|排一下|排个|一份|一个|一下|的/g,"");
      if(!rest)return {...base,terms:["考试"]};
    }
  }
  function threshold(query){
    const t=query.replace(/\s/g,"");
    const m=new RegExp("^(?:帮我)?(?:只看|只列出|筛选|看看|只保留)(?:价格|金额|续费金额)?(?:在)?(超过|大于|不少于|至少|低于|小于|不超过|至多)"+price+"(?:的|的会员|的订阅)?$").exec(t);
    if(m)return {op:m[1],cents:moneyValue(m[2])};
    const skip=new RegExp("^"+price+"(以下|以上)(?:的)?(?:就)?(?:先)?(?:不用管|不看|忽略|排除)了?$").exec(t);
    if(skip)return {op:skip[2]==="以下"?"超过":"低于",cents:moneyValue(skip[1])};
  }
  function cents(value){
    const text=String(value??"").trim();
    if(!text)return null;
    if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(text))return NaN;
    const [yuan,fraction=""]=text.split(".");
    return Number(yuan)*100+Number(fraction.padEnd(2,"0"));
  }
  function scenario(items,entries){
    const months=new Map(),seen=new Set();
    let missing=0,invalid=0,skip=0;
    for(const item of items){
      if(seen.has(item.id))throw Error("重复记录");
      seen.add(item.id);
      const key=item.day.slice(0,7);
      if(!months.has(key))months.set(key,{month:key,count:0,sum:0,saved:0,missing:0});
      const row=months.get(key),entry=entries.get(item.id);
      row.count++;
      const price=cents(entry?.value);
      if(!Number.isSafeInteger(price)){
        row.missing++;
        if(price===null)missing++;else invalid++;
        continue;
      }
      if(!Number.isSafeInteger(row.sum+price)||!Number.isSafeInteger(skip+price))throw Error("金额过大");
      row.sum+=price;
      if(entry.skip){row.saved+=price;skip+=price;}
    }
    const rows=[...months.values()].sort((a,b)=>a.month.localeCompare(b.month));
    const ready=!!rows.length&&!missing&&!invalid;
    const max=ready?rows.reduce((n,r)=>Math.max(n,r.sum-r.saved),0):null;
    return {rows,missing,invalid,ready,skip,leaders:ready?rows.filter(r=>r.sum-r.saved===max).map(r=>r.month):[]};
  }
  function hypothesis(source){
    return /试算|模拟|假设|假如|预演|如果.{0,32}(?:取消|不续|省|支出|花费|费用)/.test(source.replace(/「[^」]*」|“[^”]*”/g,""));
  }
  function goal(source,read){
    if(!read||!["search","refine","resume"].includes(read.tool)||read.answer||read.view==="filter")return "";
    if(A?.presentationRequest(source).hideMoney)return "";
    const question=String(source).replace(/「[^」]*」|“[^”]*”/g,"");
    if(read.category!=="subscription"&&!/会员|续费|订阅/.test(question))return "";
    if(/(?:不看|不要|不用|无需|不想|别|去掉|排除).{0,5}(金额|费用|价格|开销|续费|试算)/.test(question))return "";
    if(/金额|费用|价格|花销|开销|预算|支出|多少钱|省多少|花多少|最贵|多贵|花费|试算/.test(question))return "budget";
    return /压力|负担/.test(question)?"choice":"";
  }
  // Model choices may propose a task, never targets or calculated dates.
  function arrange(cards,others,options){
    const {kind,amount,today,rounds=1,limit=1,avoid=false,blocked=[],time=""}=options;
    const study=kind==="study",move=kind==="move";
    if(!["study","move","remind"].includes(kind)||!Number.isInteger(amount)||Math.abs(amount)>3650||
       (move?!amount:amount<0)||![rounds,limit].every(n=>Number.isInteger(n)&&n>=1&&n<=16))
      throw Error("请检查天数（最多 3650 天，改期不能为 0）和次数（1 至 16）。");
    const {unit="day",weekdays=false,gap=0}=options;
    if(!["day","week","month"].includes(unit)||Math.abs(amount)>({day:3650,week:521,month:120})[unit]||
       !Number.isInteger(gap)||gap<0||gap>365)throw Error("请核对间隔，最多移动 3650 天、521 周或 120 个月，复习间隔限 0 至 365 天。");
    const chosen=new Set(cards.map(e=>e.id));
    const pool=others.filter(e=>!move||!chosen.has(e.id));
    const busy=new Set(pool.map(e=>e.date));
    const occupied=new Map(),used=new Map(),excluded=new Set(blocked),results=[];
    const mark=e=>{
      if(!occupied.has(e.date))occupied.set(e.date,[]);
      occupied.get(e.date).push(e);
    };
    pool.forEach(mark);
    for(const ev of cards){
      let date=offsetDate(ev.date,move?amount:-amount,unit);
      for(let i=0;i<(study?rounds:1);i++){
        if(study&&date){
          if(date>=ev.date)date=shift(ev.date,-1);
          while(date>=today&&((weekdays&&[0,6].includes(new Date(date+'T00:00:00Z').getUTCDay()))||excluded.has(date)||(avoid&&busy.has(date))||(used.get(date)||0)>=limit))date=shift(date,-1);
        }
        const title=move?ev.title:(study?"复习 · ":"提醒 · ")+ev.title;
        const at=move?ev.time||"":time;
        const existing=occupied.get(date)||[];
        const duplicate=existing.some(x=>A.norm(x.title)===A.norm(title)&&(x.time||"")===at);
        const error=!move&&title.length>240?"名称过长，请先缩短原日程名称":!/^[1-9]\d{3}-/.test(date)?"日期超出范围":!move&&date<today?"没有可用的未来日期":!move&&date===today&&at&&at<=options.now?"该时刻已经过去":duplicate?"同名同日同时刻，可能重复":"";
        const conflict=existing.some(x=>at&&x.time===at)?"同一时刻已有安排":existing.length?"同日另有 "+existing.length+" 项":"";
        const row={id:ev.id,title,date,time:at,from:ev.date,error,conflict};
        results.push(row);
        if(!error){mark(row);used.set(date,(used.get(date)||0)+1);}
        if(study&&date>=today)date=shift(date,-1-gap);
      }
    }
    return results;
  }
  function offsetDate(date,n,unit="day"){
    if(unit==="day"||unit==="week")return shift(date,n*(unit==="week"?7:1));
    const month=months(date.slice(0,7),n);
    if(!/^[1-9]\d{3}-\d\d$/.test(month))return "";
    const last=shift(months(month,1)+"-01",-1);
    return month+"-"+(date.slice(-2)>last.slice(-2)?last.slice(-2):date.slice(-2));
  }
  const number="[零〇一二两三四五六七八九十0-9]+";
  const offset=new RegExp("(向后推|向前推|往后[挪移推]|往前[挪移推]|延后|推迟|顺延|延迟|推后|提前|后移|前移|后延|推延|往前|往后)\\s*(?:了|个)?\\s*("+number+")\\s*个?(星期|礼拜|自然月|月|周|天|日)","g");
  function workflow(source,meaning){
    const text=A.unquote(A.presentationRequest(source).data);
    const offsets=[...text.matchAll(offset)];
    const part=offsets[0];
    const study=/复习/.test(text)&&!/表单|工具|界面|倒计时/.test(text)&&/安排|规划|计划|排个|排一下|排出|排进/.test(text);
    const remind=/提醒|通知我|告诉我|叫我|喊我|提个醒|提个醒儿|提醒下|提示我/.test(text)&&/提前|安排|设置|创建|添加|生成|加个|帮我|给我/.test(text);
    // Only accept a model-supplied action when its evidence is an actual
    // unquoted instruction, never an inferred target ID, sign or amount.
    const proof=meaning?.quote;
    const action=typeof proof==="string"&&proof.length>=2&&text.includes(proof)&&
      /请|帮|给|把|为|安排|设|做|来|加|排|挪|改|推|提前|延/.test(proof)?meaning.action:"";
    const kind=study?"study":remind?"remind":
      part&&(/批量|这批|这些|那几|所有|全部|一起|都|所选|选中|统一|这几|那批|前.+项/.test(text)||action==="move")?"move":
      action==="study"&&/复习|备考|温习/.test(proof)?"study":
      action==="remind"&&/提醒|叫|喊|醒|通知|提示/.test(proof)?"remind":"";
    if(!kind||offsets.length>1||/不要|取消|不必|别(?!名)|不想|无需|不用|删除|归档|假如|假设|如果|要是|模拟|试算|会怎样|会怎么样|仅查询|先不|不需要|不改|不提醒|不安排|不打算|不想|不许/.test(text.replace(/周末不要(?:安排|复习|排|学)/g,"")))return null;
    const n=part?A.integer(part[2]):undefined;
    const unit=!part?"day":/周|星期|礼拜/.test(part[3])?"week":/月/.test(part[3])?"month":"day";
    if(part&&(!Number.isInteger(n)||n>3650||kind!=="move"&&part[1]!=="提前"))return null;
    const readNum=pattern=>{const m=new RegExp(pattern.replace("#","("+number+")")).exec(text);return m?A.integer(m[1]):undefined;};
    const first=readNum("前#(?:个|条|张|项|门)");
    const position=readNum("第#(?:个|条|张|项|门)");
    const weekdays=/避开周末|跳过周末|不排周末|只(?:在|排)?工作日|周末不(?:要)?(?:排|安排|复习|学)/.test(text);
    const rounds=readNum("(?:每(?:项|门|科)(?:复习|安排|各)?|各(?:复习)?|复习)#(?:次|轮|遍)");
    const limit=readNum("(?:每天|一天)(?:最多|至多|不超过)(?:安排|排)?#(?:次|项|门|场)");
    const gap=readNum("(?:间隔|隔开|空出)(?:至少)?#天");
    const except=/(?:除了?|排除|去掉)([^，,。；;]+?)(?:以外|之外|外|[，,。；;]|$)/.exec(text)?.[1]?.trim();
    const clocks=[...text.matchAll(/(?:凌晨|早晨|早上|上午|中午|下午|傍晚|晚上|晚间|夜间|夜里|晚)?[0-9零一二两三四五六七八九十]+(?:[:：][0-9]{1,2}|点(?:半|一刻|三刻|[0-9零一二三四五六七八九十]+分?)?)/g)];
    const time=clocks.length===1?A.time(clocks[0][0].replace("：",":")):"";
    const problem=/提前\s*(?:半|[0-9零一二两三四五六七八九十]+\s*个?\s*)(?:小时|分钟|工作日)/.test(text)||/提前\s*半个?月/.test(text)?
      "请按整天、周或自然月设置提前量，可以同时指定具体时刻。":
      clocks.length&&(!time||kind==="move")?"请为提醒或复习指定一个有效时刻。批量改期只移动日期，保留原时刻。":
      /除了?|排除|去掉/.test(text)&&!except?"请在结果里勾选需要处理的卡片，避免改到排除项。":"";
    return {kind,days:kind==="move"&&/前/.test(part[1])?-n:n,unit,phrase:part?.[0],index:part?.index,
      first,position,weekdays,rounds,limit,gap,except,time,problem,selected:/勾选|选中|所选/.test(text),
      prior:/刚才|上面(?:的|这|那|几|提到)|这批|上一批|剩下的|其他几个/.test(text)};
  }
  function querySource(source,job){
    if(!job)return source;
    const mask=span=>" ".repeat(span.length);
    if(job.phrase)source=source.slice(0,job.index)+mask(job.phrase)+source.slice(job.index+job.phrase.length);
    if(job.kind==="study"){
      const text=A.unquote(source);
      const constraints=/(?:避开|跳过)周末|周末不(?:要)?(?:排|安排|复习|学)|不排周末|只(?:在|排)?工作日|(?:间隔|隔开|空出)(?:至少)?[零一二两三四五六七八九十\d]+天/g;
      for(const m of text.matchAll(constraints))source=source.slice(0,m.index)+mask(m[0])+source.slice(m.index+m[0].length);
    }
    return source;
  }
  function targets(cards,job,selection,plan){
    if(job.problem)return [];
    let list=job.priorIds?cards.filter(e=>job.priorIds.has(e.id)):cards;
    if(job.selected){
      list=list.filter(e=>selection?.has(e.id));
      if(!list.length||list.length!==selection.size)return [];
    }
    if(job.except){
      for(const word of job.except.split(/、|和|及/).map(A.norm)){
        if(!word)return [];
        const keep=list.filter(e=>!A.norm(e.title).includes(word));
        if(keep.length===list.length&&!plan?.excludeTerms?.includes(word))return [];
        list=keep;
      }
    }
    if(job.first!==undefined){
      if(!(job.first>0&&job.first<=list.length)||job.position!==undefined)return [];
      list=list.slice(0,job.first);
    }
    if(job.position!==undefined){
      if(plan?.tool==="select")return list.length===1?list:[];
      list=list[job.position-1]?[list[job.position-1]]:[];
    }
    return list;
  }
  function earlyRead(raw){
    const first=/^\s*\{\s*"read"\s*:\s*(\{[^{}]{1,1800}\})\s*,/.exec(raw);
    if(!first)return;
    try{const q=JSON.parse(first[1]);if(q.tool==="search"&&!q.answer&&!q.view&&!q.aliases)return q;}catch{}
  }
  function decide(source,read,rows,pair,hints){
    const p=A.presentationRequest(source,hints);
    const task=p.hideMoney?'':goal(source,read);
    const count=p.count||(!task&&read.presentation==="count"&&(!rows||p.hideMoney||p.hideCharts));
    if(count||p.only.has("list")||p.only.has("text"))return {rows:null,count:count||p.only.has("text"),plain:true,task:""};
    const allowed=id=>!(p.hideList&&["list","timeline"].includes(id)||p.hideMoney&&id==="budget"||
      p.hideCharts&&(id.includes(".")||["compare","calendar","week"].includes(id)));
    let parts=(rows||[]).map(row=>row.filter(allowed)).filter(row=>row.length);
    if(p.only.has("money")&&task==="budget")parts=[["budget"]];
    const has=(...ids)=>parts.flat().some(id=>ids.includes(id));
    if((pair&&!parts.length||task)&&!p.hideCharts&&!has("compare","bars.month"))parts.unshift(["compare"]);
    if(task==="budget"&&!has("budget")){
      const i=parts.findIndex(r=>r.includes("compare")||r.includes("bars.month"));
      parts.splice(i+1,0,["budget"]);
    }
    if((task||pair&&!rows)&&!p.hideList&&!has("list","timeline"))parts.push(["list"]);
    if(parts.flat().length>12)parts=task==="budget"?[["budget"]]:p.hideCharts?[["total"]]:[["compare"]];
    if(parts.flat().join()==="list")parts=[];
    return {rows:layout(parts),count:p.hideList&&!parts.length,task,plain:p.hideCharts||p.hideList||p.hideMoney};
  }
  return {canonicalRead,querySource,threshold,ceiling,targets,offsetDate,workflow,earlyRead,arrange,decide,scenario,cents,goal,hypothesis,preview,readStream,layout,edit,buckets,filter,key,months,shift,pair,names,axes};
});

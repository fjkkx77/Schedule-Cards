/* Pure UI contract. The model chooses arrangement only. No markup, selectors,
   commands, numerical answers or card data are accepted in a layout. */
(function(root,factory){
  if(typeof module==="object"&&module.exports)module.exports=factory();
  else root.ScheduleViews=factory();
})(globalThis,function(){
  "use strict";
  const names={total:"日程数量",next:"最近日程",peak:"最忙日期",calendar:"日历",week:"按日期",timeline:"时间轴",
    list:"日程清单",range:"时间范围",compare:"月份对比",create:"安排日程",actions:"选择卡片",summary:"分布摘要"};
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
  async function readStream(body,progress){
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
  return {preview,readStream,layout,edit,buckets,filter,key,months,shift,pair,names,axes};
});

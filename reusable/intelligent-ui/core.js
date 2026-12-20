"use strict";
// Standalone host adapter derived from Schedule-Cards/views.js (c588c88).
// Trusted host code supplies the registry. Only rows and edit tuples may come from a model.
(function(root,create){
  if(typeof module==="object"&&module.exports)module.exports=create;
  else root.createIntelligentUI=create;
})(globalThis,function createIntelligentUI({components,exclusive=[],axes={},maxParts=12,maxEdits=10,history=12}){
  const registry=new Map(Object.entries(components)),dimensions=new Map(Object.entries(axes));
  if(!registry.size||[...registry.values(),...dimensions.values()].some(fn=>typeof fn!=="function")||
     ![history,maxEdits,maxParts].every(n=>Number.isSafeInteger(n)&&n>0))throw TypeError("需要有效的组件、维度和上限");
  const valid=id=>typeof id==="string"&&registry.has(id);
  const conflicts=exclusive.map(pair=>{
    if(!Array.isArray(pair)||pair.length!==2||!pair.every(valid))throw TypeError("请检查互斥组件");
    return pair.slice();
  });
  function layout(rows){
    if(!Array.isArray(rows)||!rows.length||rows.length>maxParts)return null;
    const seen=new Set();
    for(const row of rows){
      if(!Array.isArray(row)||!row.length||row.length>2)return null;
      for(const id of row){
        if(!valid(id)||seen.has(id)||seen.size>=maxParts)return null;
        seen.add(id);
      }
    }
    if(conflicts.some(pair=>pair.every(k=>seen.has(k))))return null;
    return rows.map(row=>row.slice());
  }
  function edit(rows,ops){
    let result=layout(rows);
    if(!result||!Array.isArray(ops)||!ops.length||ops.length>maxEdits)return null;
    for(const op of ops){
      if(!Array.isArray(op))return null;
      const [verb,id,target]=op;
      if(!valid(id)||!["remove","add","replace","before","after","beside"].includes(verb))return null;
      const exists=result.flat().includes(id);
      if(verb==="remove"||verb==="replace"){
        if(!exists||op.length!==(verb==="remove"?2:3)||verb==="replace"&&!valid(target))return null;
        result=result.map(row=>row.flatMap(k=>k!==id?[k]:verb==="remove"?[]:[target])).filter(row=>row.length);
      }else if(verb==="add"){
        if(exists||op.length!==2)return null;
        result.push([id]);
      }else{
        if(op.length!==3||!valid(target)||id===target)return null;
        result=result.map(row=>row.filter(k=>k!==id)).filter(row=>row.length);
        const i=result.findIndex(row=>row.includes(target));
        if(i<0)return null;
        if(verb==="beside")result[i].push(id);
        else result.splice(i+Number(verb==="after"),0,[id]);
      }
    }
    return layout(result);
  }
  const scalar=x=>typeof x==="string"&&x.length>0||Number.isSafeInteger(x);
  function open(initial,read){
    let rows=layout(initial),past=[],facets=new Map(),epoch=0,pending=false;
    if(!rows||typeof read!=="function")throw TypeError("请提供合法布局和记录读取函数");
    const axis=k=>{if(!dimensions.has(k))throw RangeError("未知维度");return dimensions.get(k);};
    function visible(){
      const records=read(),seen=new Set();
      if(!Array.isArray(records))throw TypeError("需要当前可见的有序记录数组");
      return records.filter(item=>{
        if(!item||!scalar(item.id)||seen.has(item.id))throw TypeError("记录身份缺失或重复");
        seen.add(item.id);
        return [...facets].every(([k,v])=>axis(k)(item)===v);
      });
    }
    function buckets(k,items=visible()){
      const get=axis(k),counts=new Map();
      for(const record of items){
        const value=get(record);
        if(!scalar(value))throw TypeError("维度值须为非空文本或整数");
        counts.set(value,(counts.get(value)||0)+1);
      }
      return [...counts];
    }
    function filter(k,value){
      axis(k);
      if(value==null)facets.delete(k);
      else if(scalar(value))facets.set(k,value);
      else throw TypeError("筛选值须为非空文本或整数");
      epoch++;
    }
    function change(ops){
      const next=edit(rows,ops);
      if(!next)return false;
      past.push(rows);if(past.length>history)past.shift();
      rows=next;epoch++;return true;
    }
    function undo(){
      if(!past.length)return false;
      rows=past.pop();epoch++;return true;
    }
    // No writes on proposal. The host must also check authorization and expected
    // versions atomically at commit. A failed save can be retried if still current.
    function propose(ids){
      if(!Array.isArray(ids)||!ids.length||ids.length!==new Set(ids).size)throw RangeError("请核对选择");
      const wanted=new Set(ids),revision=epoch;
      const snapshot=()=>visible().filter(x=>wanted.has(x.id)).map(({id,version})=>{
        if(!scalar(version))throw TypeError("确认操作需要版本");
        return Object.freeze({id,version});
      });
      const targets=Object.freeze(snapshot());
      if(targets.length!==ids.length)throw RangeError("选择超出当前范围");
      let closed=false;
      return Object.freeze({targets,cancel(){closed=true;},async confirm(save){
        if(closed||pending||revision!==epoch||JSON.stringify(targets)!==JSON.stringify(snapshot()))throw Error("范围已变化、已提交或正在保存");
        pending=true;
        try{
          if(await save(targets)!==true)throw Error("未收到保存确认");
          closed=true;epoch++;
        }finally{pending=false;}
      }});
    }
    // Render off-DOM, commit the entire tree only when every trusted renderer succeeds.
    function render(host){
      const doc=host.ownerDocument,tree=doc.createDocumentFragment();
      const items=Object.freeze(visible()),context=Object.freeze({items,facets:new Map(facets),buckets:k=>buckets(k,items)});
      for(const row of rows){
        const line=doc.createElement("div");line.className="iui-row";
        for(const key of row){
          const part=doc.createElement("section");part.dataset.component=key;
          registry.get(key)(part,context);line.append(part);
        }
        tree.append(line);
      }
      host.replaceChildren(tree);
    }
    return Object.freeze({rows:()=>layout(rows),visible,buckets:k=>buckets(k),filter,change,undo,propose,render});
  }
  return Object.freeze({layout,edit,open});
});

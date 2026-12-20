"use strict";
const get=id=>document.getElementById(id);
let data=["给阳台的绿植换盆","烘焙笔记","从月相认识时间","把晨跑变成习惯","认识冬季星空"].map((title,id)=>({
  id,title,topic:["生活","生活","科学","生活","科学"][id],version:1,done:false
}));
let proposal=null;
const selected=new Set();
const labels=(el,tag,text)=>{const node=document.createElement(tag);node.textContent=text;el.append(node);return node;};
const kit=createIntelligentUI({
  axes:{topic:x=>x.topic},
  components:{
    total(el,{items}){
      labels(el,"h2","当前范围");
      labels(el,"strong",items.length+" 篇");
      labels(el,"small","已读 "+items.filter(x=>x.done).length+" 篇");
    },
    groups(el,{buckets,facets}){
      labels(el,"h2","按主题筛选");
      for(const [topic,count] of buckets("topic")){
        const button=labels(el,"button",topic+" · "+count);
        const active=facets.get("topic")===topic;
        button.setAttribute("aria-pressed",String(active));
        button.onclick=()=>apply(active?null:topic);
      }
    },
    list(el,{items}){
      labels(el,"h2","选择文章");
      for(const item of items){
        const label=labels(el,"label","");
        const input=document.createElement("input");input.type="checkbox";input.disabled=item.done;
        input.checked=selected.has(item.id);label.append(input);
        input.onchange=()=>{closePreview();if(input.checked)selected.add(item.id);else selected.delete(item.id);};
        labels(label,"span",item.title);labels(label,"small",item.done?"已读":item.topic);
      }
    }
  }
});
const view=kit.open([["total","groups"],["list"]],()=>data);
function closePreview(){
  proposal?.cancel();proposal=null;get("review").hidden=true;get("status").textContent="";
}
function paint(){closePreview();view.render(get("view"));}
function apply(topic){selected.clear();view.filter("topic",topic);paint();}
get("all").onclick=()=>apply(null);
get("toggle").onclick=()=>{
  view.change(view.rows().flat().includes("groups")?[["remove","groups"]]:[["beside","groups","total"]]);paint();
};
get("undo").onclick=()=>{if(view.undo())paint();else get("status").textContent="当前已是最初布局。";};
get("cancel").onclick=closePreview;
get("preview").onclick=()=>{
  closePreview();
  if(!selected.size){get("status").textContent="请先勾选未读文章。";return;}
  proposal=view.propose([...selected]);
  const list=get("review").querySelector("ol");list.replaceChildren();
  for(const {id} of proposal.targets)labels(list,"li",data.find(x=>x.id===id).title);
  get("review").hidden=false;get("save").focus();
};
get("save").onclick=async()=>{
  if(!proposal||get("save").disabled)return;
  get("save").disabled=true;
  try{
    await proposal.confirm(targets=>{
      if(!targets.every(t=>data.some(x=>x.id===t.id&&!x.done&&x.version===t.version)))return false;
      const ids=new Set(targets.map(x=>x.id));
      data=data.map(x=>ids.has(x.id)?{...x,done:true,version:x.version+1}:x);
      return true;
    });
    selected.clear();paint();get("status").textContent="已在示例内更新，刷新可重置。";
  }catch(e){get("status").textContent=e.message;}
  finally{get("save").disabled=false;}
};
paint();

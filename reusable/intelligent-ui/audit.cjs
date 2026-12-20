// Run after changes, before publishing an updated kit, and after unpacking.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const root=path.resolve(__dirname,"../.."),folder="reusable/intelligent-ui/";
const files=["index.html","README.md","schedule-ai.js","dialogue.js","views.js","api/ai.js","tune-panel.js","qrcode.js",
  ...["ai-results.test","schedule-ai.test","dialogue.test","dialogue.browser","dialogue.cases","dialogue.live","results.browser","views.test","views.browser","goals.test","goals.browser","tasks.test","tasks.browser","language.test","language.browser","language.cases","intelligent-ui.test"].map(x=>"tests/"+x+".cjs"),
  ...["core.js","demo.html","demo.css","demo.js","demo.browser.cjs","README.md","DESIGN.md","audit.cjs"].map(x=>folder+x)];
function inspect(base=root){
  const fingerprints={};
  for(const name of files){
    const text=fs.readFileSync(path.join(base,name),"utf8").replace(/\r\n/g,"\n");
    fingerprints[name]=createHash("sha256").update(text).digest("hex");
  }
  return fingerprints;
}
function differences(saved,current){
  return [...new Set([...Object.keys(saved),...Object.keys(current)])].filter(k=>saved[k]!==current[k]);
}
if(require.main===module){
  const now=inspect();
  if(process.argv[2]==="--candidate"){
    console.log(JSON.stringify(now,null,2));
  }else{
    const saved=JSON.parse(fs.readFileSync(path.join(__dirname,"baseline.json"),"utf8"));
    const changed=differences(saved,now);
    if(changed.length){
      console.error("与验收基线不同，请核实影响范围、移植副本、文档和验证记录，再更新基线。",changed);
      process.exitCode=1;
    }else console.log("源文件与文档一致 · "+files.length+" 项。行为需另跑测试。");
  }
}
module.exports={files,inspect,differences};

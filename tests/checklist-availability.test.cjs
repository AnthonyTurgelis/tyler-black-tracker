const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const src=fs.readFileSync(require.resolve("../tracker.jsx"),"utf8");
const copies=require("../copy-utils.js");
const part=(a,b)=>{let i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i);return src.slice(i,j);};
const auth={isOwner:()=>true,userId:()=>"owner"}, key="tb-copy-inventory-v1";
const access=vm.runInNewContext("("+part("function checklistAccess(","function TylerBlackTracker(")+")");
test("owner totals and scanner require the right account, key and completed read",()=>{
 const loaded={ownerId:"owner",ready:true,key};
 const status=(ref,storage,owner=true)=>access("tb",auth,owner,key,ref,storage);
 assert.equal(status(loaded,{ready:true}),"complete");
 assert.equal(status(loaded,{ready:true},false),"loading");
 assert.equal(status(loaded,{loading:true}),"loading");
 assert.equal(status(loaded,{error:"offline"}),"error");
 assert.equal(status({...loaded,ownerId:"different"},{ready:true}),"loading");
 assert.equal(status({...loaded,key:"tempo-copy-inventory-v1"},{ready:true}),"loading");
 assert.equal(status({...loaded,ready:false},{ready:true}),"loading");
 assert.equal(access("tb",{isOwner:()=>false},false,key,loaded,{ready:true}),"public");
 assert.match(src,/useState\(\(\) => !!window\.trackerAuth\?\.isOwner\(\)\)/);
 assert.ok(src.indexOf("if (waitingForCopies &&") < src.indexOf("data-checklist-acquired"));
});
function reader(load){
 const ref={current:{epoch:0,ready:false}},states=[];
 const ctx={window:{trackerAuth:auth,MODE:"tb",trackerPrivateStore:{load},CopyInventory:copies},
  copyStateRef:ref,setCopyStorage:s=>states.push(s),setCopyInventory:()=>{},copyStorageKey:key,trackerMode:"tb",
  setTimeout:fn=>fn(),useCallback:f=>f};
 vm.runInNewContext(part("  const refreshCopyInventory =","  useEffect(function() {")+";this.refresh=refreshCopyInventory",ctx);
 return {ref,states,ctx};
}
test("retry a failed read and reject late responses instead of resetting totals",async()=>{
 let n=0;
 const h=reader(async()=>{if(!n++)throw Error("temporarily offline");return {ok:true,ownerId:"owner",revision:13,value:{copies:{}}};});
 assert.equal((await h.ctx.refresh()).ok,true);
 assert.equal(n,2);assert.equal(h.ref.current.revision,13);
 let resolveRead;
 const changed=reader(()=>new Promise(r=>{resolveRead=r;}));
 const pending=changed.ctx.refresh();
 changed.ref.current.epoch++;
 resolveRead({ok:true,ownerId:"owner",revision:1,value:{}});
 await pending;assert.equal(changed.ref.current.ready,false);
 const failed=reader(async()=>({ok:false,error:"offline"}));
 assert.equal((await failed.ctx.refresh()).ok,false);
 assert.equal(failed.states.at(-1).error,"offline");assert.equal(failed.ref.current.ready,false);
});
test("private-only variants count once, both flags stay present, and the scanner uses those flags",()=>{
 const cards=Array.from({length:1535},(_,i)=>({id:i+1})),statuses={},baselines={},records={};
 for(let i=1;i<=783;i++)statuses[i]=i<=317?"owned":"in_transit";
 for(let i of [...Array.from({length:63},(_,j)=>j+1),...Array.from({length:15},(_,j)=>784+j),798]){
   baselines[i]={quantity:i<=63?1:0,status:statuses[i]||"not_owned",details:{}};
   records["p"+Object.keys(records).length]={cardId:i,origin:"purchase",location:"in_transit",currentInventory:true};
 }
 const props={copySummaries:copies.summarizeCards({copies:records,baselines},cards,statuses,{})};
 const ctx={window:{CopyInventory:copies},statuses,props,cardDetails:{}};
 vm.runInNewContext(part("function collectionCardState(","// COLOR_PALETTE:")+part("  function scanState(","  function finishScan("),ctx);
 assert.equal(copies.countCards(cards.map(c=>ctx.collectionCardState(c.id,statuses,{},null))).acquired,783);
 assert.deepEqual(copies.countCards(cards.map(ctx.scanState)),{owned:317,inTransit:544,notOwned:737,total:1535,acquired:798});
 for(const card of cards.slice(783,798))assert.equal(ctx.scanStatus(card),"in_transit");
 assert.equal(ctx.scanState(cards[0]).inTransit,true);assert.equal(ctx.scanState(cards[0]).owned,true);
 assert.equal(ctx.scanState(cards[797]).total,2);
});
test("rechecking a previous paste never records purchases, prices or raw input in storage",()=>{
 let result;
 const ctx={parseEbayClipboard:()=>[{price:"1",rawSet:"title",recordType:"listing"}],matchToCards:()=>({score:100,card:{id:8}}),setRawInput(){},setImportMessage(){},setMode(){},finishScan:r=>result=r,pricingEnabled:true,localStorage:{setItem:()=>assert.fail("cache write")},loadPriceHistory:()=>assert.fail("write path")};
 vm.runInNewContext(part("  function runEbayScan(","  function runScanner()"),ctx);
 ctx.runEbayScan("paste",true);assert.equal(result.length,1);
 ctx.parseEbayClipboard=()=>[{recordType:"purchase"}];result=null;
 ctx.runEbayScan("receipt",true);assert.equal(result,null);
});
test("a repeated TB public listing cannot replace an owned or incoming copy",async()=>{
 const ctx={window:{MODE:"tb",ScanCurrency:{apply:p=>p}},parsed:[{parsed:{recordType:"listing"},match:{score:100,card:{id:1}}}],rawInput:"",scanCurrency:"CAD",scanState:()=>({acquired:true}),setImportMessage:()=>{},setCardStatus:()=>assert.fail("unexpected mutation")};
 vm.runInNewContext(part("  async function applyImport(","  function applyMatch("),ctx);
 assert.equal(await ctx.applyImport(0,"in_transit"),false);
 assert.equal(await ctx.applyImport(0,"owned"),false);
});

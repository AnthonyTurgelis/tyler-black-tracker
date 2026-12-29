const {test}=require("node:test");
const assert=require("node:assert/strict");
const photos=require("../scanner-photos.js");

const cards=[{id:1335,cardNumber:"US144"},{id:1337,cardNumber:"US150"}].map(c=>({
  ...c,product:"2024 Topps Update",cardSet:"Green Crackle Foilboard",copies:"499"
}));
const title="2024 Topps Update Tyler Black Green Crackle Foilboard /499";
function extract(lines,url){
  const data={blocks:[{paragraphs:[{lines:lines.map(line=>({
    words:line.split(" ").map(word=>({text:word.replace("~",""),confidence:word.startsWith("~")?68:97}))
  }))}]}]};
  return photos.extract(data,url);
}
async function scan(views,front=null){
  const keys=views.map((_,i)=>"PhotoKey"+i);
  const parsed={source:"eBay",recordType:"listing",kind:"asking",rawSet:title,
    product:"Topps Update",year:"2024",printRun:"499",matchOptions:[1335,1337],
    currencyText:keys.map(k=>"https://i.ebayimg.com/images/g/"+k+"/s-l1200.jpg").join("\n")};
  let row;
  await photos.scan({
    rows:[{parsed}],cards,
    lookup:async()=>{throw Error("unexpected network request")},
    load:async k=>({lines:views[keys.indexOf(k)]}),
    createWorker:async()=>({terminate(){}}),read:async(img,w,url)=>extract(img.lines,url),
    compare:()=>front,
    matchTitle(t){const card=cards.find(c=>t===title+" #"+c.cardNumber);return card?{score:100,card}:null;},
    onResult:(i,r)=>row=r
  });
  return row.match?.card?.cardNumber || null;
}
test("the OCR pipeline requires the name on the view supplying an identifier",async()=>{
  assert.equal(await scan([["US144"]]),null);
  assert.equal(await scan([["TYLER BLACK"],["US150"]]),null);
  assert.equal(await scan([["MILWAUKEE BREWERS","TYLER BLACK","~US150"]]),"US150");
  assert.equal(await scan([["US144 TYLER BLACK"]]),"US144");
});
test("an independently recognized front corroborates an anonymous code but cannot override contradictions",async()=>{
  assert.equal(await scan([[],["US144"]],0),"US144");
  assert.equal(await scan([[],["US150"]],0),null);
  for(const back of ["MIKE TROUT US144","US144 MIKE TROUT","TYLER WARREN US144"]){
    assert.equal(await scan([[],[back]],0),null,back);
  }
});
test("disqualifying words survive OCR token extraction and veto a match",async()=>{
  for(const term of ["PROOF","REPRINT","PRE-PRODUCTION","PRINTING PLATE","REPLICA","FACSIMILE","1/1"]){
    const back=["TYLER BLACK US150",term];
    assert.equal(await scan([back]),null,term);
    assert.equal(await scan([[],back],1),null,term);
  }
});

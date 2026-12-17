// Run from the repository root with node --test tests/tyler-scanner.test.cjs.
// Exercise the same parser, matcher and price totals the owner panel calls.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("tracker.jsx", "utf8");
const raw = JSON.parse(source.match(/^const RAW_DATA = (.*);/m)[1]);
const hidden = new Set(JSON.parse(source.match(/const TB_HIDDEN_DUPES = new Set\((\[.*?\])\);/)[1]));
const cards = require("../catalog-corrections.js").apply(
  raw.c.map(([product,cardNumber,cardSet,copies],i)=>({id:i+1,product:raw.p[product],cardNumber,cardSet,copies}))
    .concat(require("../catalog-2026.js"))
);
const window = {
  MODE:"tb", CardCatalog:require("../catalog-utils.js"), CollectionScanner:require("../scanner-utils.js"),
  TrackerMarket:require("../market-utils.js"), ScanCurrency:require("../scan-currency.js")
};
function part(start,end) {
  const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
  assert(a>=0 && b>a,start);
  return source.slice(a,b);
}
const ctx=vm.createContext({window,cards,HIDDEN_DUPES:hidden,scanPage:window.ScanCurrency.pageEvidence(""),scanCurrency:"UNKNOWN",multiSubject:false,scanRoster:{},URL});
vm.runInContext([
  part("function cardHasAutograph(card)","function CatalogScopeSelect"),
  part("function cardYear(card)","\n}")+"}",
  part("  function subjectNames(text)","  var updateCardDetail = props.updateCardDetail"),
  part("  function parsedCurrency(p)","  // Market observations"),
  part("  var EBAY_NOT_TB =","  function parseEbayLine("),
  part("  var VARIANT_NORMALIZE =","  var OTHER_TYLERS ="),
  part("  function matchTylerEbay(","  function matchToCards(")
].join("\n"),ctx);
const scan=ctx.parseEbayClipboard;
const result=title=>ctx.matchTylerEbay(ctx.parseEbayTitle(title),cards);
function exact(title,id){
  const r=result(title);
  assert.equal(r?.card?.id,id,title);
  assert.equal(r.score,100,title);
}
const prefix="2026 Topps Update Series - Tyler Black #US138";
const holo=prefix+" Holofoil";
const listing=(t,p="C $1.91",s="+C $1.13 shipping")=>[t,t,p,"Buy It Now",s].join("\n");
const rows=scan(listing(holo));
assert.equal(rows.length,1);
assert.equal(rows[0].totalPrice,"3.04");
exact(holo,2005);
exact(prefix+" Holo Foil",2005);
exact(prefix,2001);
exact(prefix+" Gold Rainbow Foil /50",2025);
exact("TYLER BLACK ORANGE RAINBOW FOIL /25 - 2026 Topps Update Series #US138 BREWERS",2031);
exact("2024 Topps Chrome Update #USC174 Tyler Black 1/1 Printing Plate Magenta",1155);
exact("2024 Topps Chrome Update #USC124 Tyler Black Printing Plate Cyan 1/1",1152);
exact("2024 Topps Chrome Update #USC174 Tyler Black SuperFractor 1/1",1180);
exact("2023 Donruss Tyler Black #136 Cyan Plate 1/1",536);
exact("2024 Leaf Trinity Tyler Black #187 Magenta Printing Plate 1/1",776);
exact("2025 Panini Donruss Tyler Black Signature Series Red Auto 09/49 Brewers",1412);
exact("Panini 2023 Chronicles Revolution Tyler Black #74 RC Brewers Sunburst /50",626);
exact("2022 Bowman Inception #PA-TBK Tyler Black Prospect Autographs Orange Foil #/25",448);
for (const title of [
  prefix+" 1/1",prefix+" Printing Plate 1/1",prefix+" Red /5",prefix+" Yellow Plate /10",
  prefix+" Cyan Magenta Printing Plate 1/1",prefix+" Printing Plate Gold 1/1",
  prefix+" Lot of 10",prefix+" Holofoil 100/25",
  "2024 Topps Chrome Update Tyler Black Printing Plate 1/1",
  "2021 Leaf Pro Set Tyler Black PS-TB1 PSA signed printing plate 1/1",
  "2024 Topps Chrome Update Tyler Black #USC174 1/1",
  "2026 Topps Update #US138 Tyler Warren Black Plate 1/1"
]) assert(!(result(title)?.score>=90),title);
const mixed=scan([listing(holo),prefix+" Orange Rainbow Foil /25Opens in a new window or tab","C $8.68","3 bids · Time left 1h","+C $2.88 shipping"].join("\n"));
assert.equal(mixed.length,2);
const totals=ctx.scanPriceTotals(mixed.map(parsed=>({parsed})));
assert(totals.includes("3.04 CAD")&&totals.includes("11.56 CAD"),totals);
assert.equal(scan([listing(holo),listing(holo,"C $3.99")].join("\n")).length,2);
assert.equal(scan([listing(holo),"https://www.ebay.ca/itm/123456789012",listing(holo),"https://www.ebay.ca/itm/123456789013"].join("\n")).length,2);
assert.equal(scan([listing(holo),"Recommended for you",listing(prefix)].join("\n")).length,1);
assert.equal(scan(listing(holo,"US $1.91","+C $1.13 shipping"))[0].totalPrice,"");
assert.equal(scan([holo+"|US $9.00|2026-12-01|A",holo+"|US $9.00|2026-12-01|B"].join("\n")).length,2);
assert.equal(scan(holo+"|US $9.00|2026-12-01|A")[0].recordType,"purchase");
assert.equal(cards.filter(c=>c.cardNumber==="PP-1").length,0);
for (const id of [1472,1473,1474,1475]) assert(!window.CardCatalog.isChecklistCard(cards[id-1]));
const standard=cards.filter(c=>c.id!==1&&!hidden.has(c.id)&&window.CardCatalog.isChecklistCard(c));
for (const c of standard) {
  const title=c.product+" Tyler Black #"+c.cardNumber+" "+c.cardSet+(c.copies?" /"+c.copies:"");
  exact(title,c.id);
}
console.log("Passed listing, price, review and receipt cases and "+standard.length+" built-in checklist round trips.");

// Seller wording, incomplete labels, and the distinction between card numbers and serials.
exact("2023 Panini Chronicles Tyler Black Revolution #74 /50 Sunburst",626);
exact("2021 Bowman Chrome Draft #BDC-200/99 Tyler Black Green Refractor",35);
exact("2024 Topps Chrome Tyler Black #USC174 Gold Refractor /50",1121);
exact("Tyler Black [Mini-Diamonds Gold Refractor/50] #USC124 [Rookie] 2024 Topps Chrome",1116);
exact("2024 Topps Chrome Update Tyler Black Rookie Debut 4/30/2024",1064);
exact("2024 Topps Update Rookie Debut Tyler Black",1300);
exact("2025 Topps Pristine Autographs Tyler Black Milwaukee Brewers",1423);
for(const title of [
 "2024 Topps Chrome Update Tyler Black #USC124 Cyan Plate 1/1 AUTO",
 "2024 Topps Update Tyler Black #US150 #US144",
 "2024 Topps Chrome Update #USC174 Rookie Debut Tyler Black",
 "2024 Topps Update Tyler Black Rookie & Rookie Debut",
 "2024 Topps Chrome Update #USC174 Tyler Black Gold /50",
 "2025 Topps Pristine #PA-TB Tyler Black Auto Pulsar",
 prefix+" Gold /50",prefix+" 2x",prefix+" Holofoil #100/25"
])assert(!(result(title)?.score>=90),title);
const numeric=scan(listing("2023 Panini Chronicles Tyler Black Revolution #74 /50 Sunburst"))[0];
assert.equal(numeric.serial,"");assert.equal(numeric.cardNo,"74");assert.equal(numeric.printRun,"50");
assert.equal(scan("Tyler Black Topps Update #US138 Holofoil 2026\nC $3.15\nFree shipping").length,1);
assert.equal(scan(listing(holo+" | RC | Brewers"))[0].recordType,"listing");
assert.equal(scan(holo+" Opens in a new window or tab\nC $0.75\nFree shipping")[0].kind,"asking");
assert.equal(scan([listing(holo),listing(holo)].join("\n")).length,2);
const withId=listing(holo)+"\nhttps://www.ebay.ca/itm/123456789012";
assert.equal(scan(withId+"\n"+withId).length,1);
const spaced=ctx.parseEbayTitle("2026 Topps Update Tyler Black BLACK #27 /75 #US138 Milwaukee Brewers!");
assert.equal(spaced.serial,"27");assert.equal(spaced.printRun,"75");assert.equal(spaced.cardNo,"US138");
for(const cardSet of ["Base","Cyan Printing Plate"]){
 const candidate={id:90591,product:"2024 Topps Update",cardNumber:"US902",cardSet,copies:cardSet==="Base"?"":"1",isCustom:true,verification:"unverified"};
 const title="2024 Topps Update Tyler Black #US902 "+cardSet+(candidate.copies?" 1/1":"");
 const p=ctx.parseEbayTitle(title);
 assert.equal(ctx.matchTylerEbay(p,[candidate]),null);
 assert.match(p.matchReview,/catalogue/);
}

// COMC marketplace and receipt paths must land on the same card without
// relying on checklist order, a shared base pin, or a partial name.
Object.assign(ctx, {COMC_OVERRIDES:{}, CARD_BY_ID:Object.fromEntries(cards.map(c=>[c.id,c]))});
vm.runInContext([
  part("  function comcKey(p)", "  function openAddForm("),
  part("  var PRODUCT_MAP =", "  var EBAY_NOT_TB ="),
  part("  function parseCOMCShopText(", "  // ---- SportLots"),
  part("  function matchToCards(p)", "  function parseCSV(text)"),
  part("  function detectMode(text)", "  /* --- TCDB")
].join("\n"), ctx);
const insert="2021 Leaf Flash - Flash Forward";
const snippet=insert+" #FF-TB1\r\nTyler Black\r\n2 from $4.10";
const shopRow=text=>ctx.parseCOMCShopText(text)[0];
const comcId=text=>ctx.matchToCards(shopRow(text))?.card?.id;
assert.equal(ctx.detectMode(snippet),"shop");
assert.equal(shopRow(snippet).price,"4.1");
assert.equal(comcId(snippet),101);
assert.equal(ctx.matchTylerComc(shopRow(snippet),cards.slice().reverse()).card.id,101);
assert.equal(ctx.matchTylerComc(shopRow(snippet),cards.filter(c=>c.id!==101)),null);
assert.equal(ctx.matchTylerComc(shopRow(snippet),[...cards,{...ctx.CARD_BY_ID[101],id:980001}]),null);
assert.equal(ctx.matchToCards(ctx.parseCOMCLine({"Set Name":insert,"Card No":"FF-TB1","Description":"Tyler Black"})).card.id,101);
const pin=ctx.comcKey(shopRow(snippet));
assert.notEqual(pin,ctx.pinKey(shopRow(snippet)));
ctx.COMC_OVERRIDES[pin]=100;
assert.equal(comcId(snippet),101);
delete ctx.COMC_OVERRIDES[pin];
for(const [color,id] of Object.entries({Silver:101,Red:100,Navy:95,Green:94,Orange:96,Pink:97,"Platinum Blue":98,Purple:99,Yellow:102})) {
  assert.equal(comcId(insert+" - "+color+" #FF-TB1"),id,color);
}
for(const title of [
  insert+" #FF-TB1\nTyler Black - Red",insert+" #FF-TB1\nTyler Black #/99",insert+" - Red #FF-TB1\nTyler Black #/99",
  insert+" - Red #FF-TB1 #/5\nTyler Black #/99",insert+" - Navy #FF-TB1\nTyler Black #/5",
  insert+" - Silver #FF-TB1\nTyler Black #/50",insert+" - Red Wave #FF-TB1",insert+" #FF-TB1.4",
  "2021 Leaf Flash - [Base] #FF-TB1","2021 Leaf Flash - Flash Forward - Pre-Production Proof #FF-TB1",
  "2024 Topps Heritage High Number - [Base] #578.4", "2024 Bowman Chrome Sapphire Edition - [Base] - Unknown #63"
]){
  const p=shopRow(title);
  assert.equal(ctx.matchToCards(p),null,title);
  assert.ok(p.matchReview,title);
}
const comcCases=[
 ["2021 Leaf Valiant - Fearless Phenoms #FP-TB1",275],
 ["2021 Leaf Trinity - Clear Autographs #CA-TB1",251],
 ["2024 Bowman Chrome - [Base] #63",657],
 ["2024 Bowman Chrome Sapphire Edition - [Base] #63",675],
 ["2024 Topps Heritage High Number - [Base] #578.1",1215],
 ["2024 Topps Heritage High Number - [Base] #578.2",1216],
 ["2024 Topps Heritage High Number - [Base] #578.3",1217],
 ["2024 Topps Transcendent Collection - Transcendent Icons Chrome #62.2",1275],
 ["2024 Topps Transcendent Collection - Transcendent Icons Chrome - Orange Refractor #62.2",1277],
 ["2024 Topps Update Series - [Base] - Golden Mirror #US150.2",1334],
 ["2026 Topps Update Series - [Base] - HTA Black Sandglitter #US138",2036],
 ["2024 Panini Donruss - [Base] - Red & Blue #120",757],
 ["2025 Bowman - Paper Rookies and Veterans Retail Autographs - Blue #PRV-TB",1394],
 ["2021 Panini Elite Extra Edition - [Base] - Prime Numbers B Signatures #33",310]
];
for (const [text,id] of comcCases) assert.equal(comcId(text),id,text);
assert.equal(new Set(comcCases.slice(4,7).map(([t])=>ctx.pinKey(shopRow(t)))).size,3);
for(const serial of ["2,026","2026"]){
 const copy=ctx.parseCOMCShopText(snippet+"\nTyler Black #/"+serial+"\n\n2026 Topps Update Series - [Base] - Gold #US138\nTyler Black #/"+serial+"\n$2.49");
 assert.equal(copy.length,2);
 assert.equal(copy[0].printRun,"");
 assert.equal(copy[1].printRun,"2026");
 assert.equal(copy[1].price,"2.49");
 assert.equal(ctx.matchToCards(copy[1]).card.id,2013);
}
console.log("Passed COMC listings, receipts, missing and conflicting colors, variation numbers and print runs.");

const test = require("node:test");
const matchedRow=(p,id=2005)=>({parsed:p,match:{score:100,card:ctx.CARD_BY_ID[id]}});
const groupRows=rows=>ctx.groupScanOffers(rows,{});
test("The lowest shipped price leads and each serial keeps its original row",()=>{
  const title=sn=>"2025 Panini Donruss Tyler Black Signature Series Red Auto "+sn+"/49 Brewers";
  const input=[
    listing(title("09"),"C $1.00","+C $8.00 shipping"),
    listing(title("13"),"C $4.00","+C $1.00 shipping"),
    listing(title("07")+" PSA 10","C $3.50","+C $2.00 shipping")
  ].join("\n");
  const rows=scan(input).map(p=>({parsed:p,match:ctx.matchToCards(p)}));
  const before=JSON.stringify(rows), groups=groupRows(rows);
  assert.equal(groups.length,1);
  const group=groups[0];
  assert.equal(group.count,3);
  assert.deepEqual(Array.from(group.offers,o=>o.index),[1,2,0]);
  assert.deepEqual(Array.from(group.offers,o=>o.item.parsed.serial),["13","07","09"]);
  assert.equal(group.lead.item,rows[1]);
  assert.equal(group.lead.quote.amount,5);
  assert.equal(ctx.scanPriceTotals([group.lead.item]),"Asking: 5.00 CAD");
  assert.equal(JSON.stringify(rows),before);
  const remaining=ctx.groupScanOffers(rows,{[title("13")]:true})[0];
  assert.equal(remaining.count,2);
  assert.equal(remaining.lead.item,rows[2]);
  assert.equal(remaining.lead.index,2);
  assert.equal(remaining.lead.quote.amount,5.50);
});
test("Only the same confirmed variant and currency share a group",()=>{
  const cad=scan(listing(holo))[0], usd=scan(listing(holo,"US $1.00","Free shipping"))[0];
  const rows=[matchedRow(cad),matchedRow(usd),matchedRow(cad,2001),
    {parsed:cad,match:null},{parsed:cad,match:null},
    {parsed:cad,match:{score:70,card:ctx.CARD_BY_ID[2005]}},
    {parsed:cad,match:{score:100,variantMismatch:true,card:ctx.CARD_BY_ID[2005]}},
    matchedRow({...cad,matchReview:"Check finish"})];
  assert.equal(groupRows(rows).length,rows.length);
  assert.equal(groupRows([matchedRow(cad,1152),matchedRow(cad,1155)]).length,2);
});
test("Receipts stay independent, sold results stay apart and bids keep their labels",()=>{
  const p=scan(listing(holo))[0], purchase=matchedRow({...p,recordType:"purchase"});
  const sold=matchedRow({...p,recordType:"sold",price:"0.25"});
  const bid=matchedRow({...p,kind:"current_bid",price:"0.75"});
  const groups=groupRows([matchedRow(p),purchase,purchase,sold,bid,sold]);
  assert.equal(groups.length,4);
  assert.equal(groups[0].count,2);
  assert.equal(groups[0].lead.kind,"current_bid");
  assert.equal(groups[0].lead.item,bid);
  assert.equal(groups[1].count,1);
  assert.equal(groups[2].count,1);
  assert.equal(groups[3].lead.kind,"sold");
  assert.equal(groups[3].count,2);
});
test("Unpriced copies cannot lead priced offers, ties keep comparable totals first",()=>{
  const p=scan(listing(holo,"C $3.04","Free shipping"))[0];
  const free=matchedRow(p), extra=matchedRow({...p,shipping:"",shippingNum:null});
  const missing=matchedRow({...p,price:"",rawPrice:""});
  const [g]=groupRows([missing,extra,free,free]);
  assert.equal(g.count,4);
  assert.deepEqual(Array.from(g.offers,o=>o.index),[2,3,1,0]);
  assert.equal(g.offers[3].quote.amount,null);
});
test("COMC availability counts do not generate more prices or copies",()=>{
  const comc=ctx.parseCOMCShopText(snippet+"\n"+insert+" #FF-TB1\nTyler Black\n$3.95");
  const rows=comc.map(p=>({parsed:p,match:ctx.matchToCards(p)}));
  const [g]=groupRows(rows);
  assert.equal(g.offers.length,2);
  assert.equal(g.count,3);
  assert.equal(g.lead.quote.amount,3.95);
  assert.equal(g.lead.item.match.card.id,101);
  assert.equal(groupRows([rows[0]])[0].count,2);
  assert.equal(shopRow(snippet.replace("2 from","130 from")).offerCount,130);
  assert.equal(shopRow(snippet.replace("2 from ","")).offerCount,1);
});
test("Identical Whatnot titles from different sellers retain both offers",()=>{
  vm.runInContext(part("  function parseWhatnotText(text)", "  // Variant normalization for COMC"),ctx);
  const title="2024 Topps Chrome Update Tyler Black #USC124 Refractor";
  const rows=ctx.parseWhatnotText(["Card image","firstseller",title,"US$9.99","Card image","secondseller",title,"US$4.99"].join("\n"));
  const groups=groupRows(rows.map(p=>({parsed:p,match:ctx.matchToCards(p)})));
  assert.equal(groups.length,1);
  assert.equal(groups[0].count,2);
  assert.equal(groups[0].lead.item.parsed.seller,"secondseller");
  assert.equal(groups[0].lead.quote.amount,4.99);
});

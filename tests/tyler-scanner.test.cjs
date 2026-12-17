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
const ctx=vm.createContext({window,cards,HIDDEN_DUPES:hidden,scanPage:{},scanCurrency:"UNKNOWN",multiSubject:false,scanRoster:{},URL});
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

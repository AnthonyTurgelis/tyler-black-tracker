// Run with node --test tests/tyler-ebay-clipboard.test.cjs
// Exercise the shipped scanner against the shipped catalogue, without a login or writes.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../tracker.jsx"), "utf8");
const browser = {
  MODE: "tb", CardCatalog: require("../catalog-utils"), CollectionScanner: require("../scanner-utils"),
  ScanCurrency: require("../scan-currency"), TrackerMarket: require("../market-utils")
};
for (const name of ["catalog-2026.js","catalog-corrections.js"]) {
  const script = fs.readFileSync(path.join(__dirname,"..",name), "utf8");
  new Function("window",script)(browser);
}
// tracker.jsx ships directly to Babel in the browser. Use just the JS functions here.
function part(start, end) {
  const i = source.indexOf(start), j = source.indexOf(end,i);
  assert.ok(i >= 0 && j > i, start);
  return source.slice(i,j);
}
const scanner = new Function("window",[
  'var multiSubject=false, scanCurrency="UNKNOWN", scanRoster={}, COMC_OVERRIDES={}, scanPage={};',
  part("const RAW_DATA =", "var TCDB_PLAYER"),
  part("function cardYear(card)", "// getCardQty"),
  part("let TB_ALL_CARDS", "// Every collection uses"),
  part("const TB_HIDDEN_DUPES", "let HIDDEN_DUPES"),
  "const HIDDEN_DUPES=TB_HIDDEN_DUPES;",
  "const cards=ALL_CARDS.filter(c=>!c.archived && !c.isTestCard && !c.checklistAliasOf && !HIDDEN_DUPES.has(c.id) && !c.unresolvedPlate);",
  part("function cardHasAutograph(card)", "function CatalogScopeSelect"),
  part("function subjectNames(text)", "var updateCardDetail = props.updateCardDetail"),
  part("function parsedCurrency(p)", "function recordPrice("),
  part("function pinKey(p)", "function openAddForm("),
  part("var EBAY_NOT_TB", "function parseEbayLine("),
  part("var PRODUCT_MAP", "function matchTylerComc("),
  part("var VARIANT_NORMALIZE", "var OTHER_TYLERS"),
  part("function matchTylerEbay(", "function parseCSV(text)"),
  part("function detectMode(text)", "/* --- TCDB COLLECTION PARSER"),
  part("function runEbayScan(", "function runComcScan("),
  "let rows; function finishScan(value){ rows=value; }",
  "function setMode(){} function setRawInput(){} function setImportMessage(){}",
  "return {cards, matchTitle:t=>matchTylerEbay(parseEbayTitle(t),cards), detectMode, parseEbayClipboard, groupScanOffers, ebayTextWithLinks, pinKey, replay(input){scanPage=window.ScanCurrency.pageEvidence(input); runEbayScan(input,true);return rows;}};"
].join("\n"))(browser);
const title = "2024 Topps Update Tyler Black #US150 Gold 12/2024";
const detail = "Pre-Owned\nC $6.25\nBuy It Now\n+C $1.25 delivery\nLocated in United States";
const label = "Opens in a new window or tab";
const exact = r => r.match && r.match.score>=90 && !r.match.variantMismatch ? r.match.card.id : null;

test("image counters, search headings and unrelated listings create no rows",()=>{
  const page = ["Results","200 results for tyler black",title+" Image 1 of 3","",title,detail,
    "2012 Missouri Wrestling Revival Tyler Black #10",detail,
    "2024 Topps Update Tyler Black #US144", "Pre-Owned","C $2.50","0 bids","Free delivery",
    "Recently viewed items",title,detail].join("\r\n");
  assert.equal(scanner.detectMode(page),"ebay");
  const rows = scanner.replay(page);
  assert.deepEqual(rows.map(exact),[1329,1299]);
  assert.deepEqual(rows.map(r=>[r.parsed.currency,r.parsed.totalPrice,r.parsed.kind]),
    [["CAD","7.50","asking"],["CAD","2.50","current_bid"]]);
  assert.equal(rows[0].parsed.serial,"12");
  assert.equal(rows[0].parsed.rawSet,title);
});
test("mixed clipboard formats keep separate offers and lead with cheapest delivered price",()=>{
  for (const caption of [title, title+" "+label, title+"\n"+label, title+" Image 1 of 2\n"+title,
    title+" Image 1 of 2\n"+title+label, title+"\nImage 1 of 2\n"+title]) {
    const rows = scanner.replay([caption,detail,title,detail.replace("6.25","4.00")].join("\n"));
    assert.deepEqual(rows.map(exact),[1329,1329]);
    const groups = scanner.groupScanOffers(rows,{});
    assert.equal(groups.length,1);
    assert.equal(groups[0].count,2);
    assert.equal(groups[0].lead.quote.amount,5.25);
    assert.equal(scanner.groupScanOffers(rows,{[title]:true}).length,0);
  }
  const purchase=scanner.parseEbayClipboard([title,"$4.00","12/12/2026","123-456-789","","USD","1"].join("|"));
  assert.equal(purchase[0].recordType,"purchase");
});
test("release aliases retain card number, parallel, auto and print run",()=>{
  const cases = [
    ["2024 Topps Chrome Update Debut Prism Refractor",1158],
    ["2024 Topps Chrome Update #USC174 Prism Refractor",1159],
    ["2024 Topps Update Debut Silver Crackle Foilboard",1382],
    ["2024 Topps Update 1989 Topps Baseball #89US-11",1301],
    ["2024 Topps Update 1989 Topps Baseball Blue #89US-11",1303],
    ["2024 Topps Chrome Update #89CU91 Green Mojo /99",1307],
    ["2024 Donruss Optic Rated Prospects Blue Velocity Prizm",731],
    ["2024 Donruss Optic Purple Prizm Signatures 2/49 Auto",717],
    ["2024 Panini Prospect Edition Red Ice Prizm #111",943],
    ["2024 Topps Update Ghost Foil #US144",1344],
    ["2026 Topps #US138 Sandglitter Foil",2004],
    ["2024 Topps Heritage High Number Chrome Border 21/75",1222],
    ["2024 Bowman Chrome Sapphire Yellow /75 #63",682],
    ["2021 Bowman Chrome Draft Sapphire #BDC-200",68],
    ["2022 Topps Pro Debut Carolina Mudcats #PD-180",488],
    ["2021 Leaf Metal Draft Silver Crystals #BA-TB1 Auto",200],
    ["2024 Topps Chrome Update Sapphire #USCS144",1192]
  ];
  const rows = scanner.replay(cases.map(([t])=>"Tyler Black / "+t+"\n"+detail).join("\n"));
  assert.deepEqual(rows.map(exact),cases.map(([,id])=>id));
});
test("ambiguous titles never receive a collection status",()=>{
  const cases = ["2024 Topps Chrome Update Blue RayWave Refractor /150",
    "2026 Topps Update Blue /150 #US138", "2024 Topps Update #US138 Rainbow Foil",
    "2024 Topps Chrome Update #USC124 Green Lava Refractor /99",
    "2024 Topps Chrome Update Debut #USC174", "2024 Topps Update #US144 Image Variation Rainbow Foil",
    "2021 Panini Prizm Draft Picks 1/1 PSA Authentic Auto", "2021 Leaf Flash FF-TB1 Flash Forward Auto",
    "2021 Leaf Metal Draft #BA-TB1 Silver Crystals Unsigned Proof 1/1",
    "2021 Leaf Metal Draft #BA-TB1 Silver Crystals Unsigned",
    "2024 Topps Update #US144 Gold /2024 Lot of 2"];
  const rows = scanner.replay(cases.map(t=>t+" Tyler Black\n"+detail).join("\n"));
  assert.equal(rows.length,cases.length);
  for(const r of rows) assert.equal(exact(r),null,r.raw);
  assert.deepEqual(rows[0].parsed.matchOptions,[1101,1102]);
  assert.deepEqual(rows[1].parsed.matchOptions,[2016,2017]);
  assert.match(rows[5].parsed.rawSet,/Image Variation/);
});
test("seller wording resolves the correct checklist number and parallel",()=>{
  const cases=[
    ["2022 Topps Heritage Minor League #136 Carolina Mudcats",481],
    ["2024 Bowman Chrome #BTP-35 Scouts Top 100 Refractor",649],
    ["2024 Bowman Chrome #BTP-35 Gold Refractor /50",651],
    ["2026 Topps Update Series #US138 Silver Crackle Foilboard",2012],
    ["2021 Bowman Baseball Draft #BD-200 1st Prospect",2],
    ["2022 Bowman Chrome Draft Invicta Refractor",435],
    ["2022 Bowman Chrome Draft Invicta Gold Refractor /50",438],
    ["2024 Pulse Baseball SSP #07/15",999],
    ["2021 Bowman Draft Chrome Asia Mojo Refractor #BDC-200",8],
    ["2024 Topps Update Baseball #89US-11 RC",1301],
    ["2024 Topps Update Baseball #89US-11 Blue",1303],
    ["2024 Panini National Treasures Holo Game Gear Dual Swatches 9/25",880],
    ["2024 Panini National Treasures Game Gear Triple Swatches Holo /25",885],
    ["Topps 2026 Update Golden Mirror SSP",2049],
    ["2026 Topps Update Japan Edition Cherry Blossom Foil 12/99",2011],
    ["2021 Bowman Draft Chrome 1st Bowman Auto Blue Wave /150",17],
    ["2024 Bowman's Best #TA-BMS /50",701],
    ["2024 Bowman's Best #TA-BMS Gold",701],
    ["2024 Bowman's Best #TA-BMS /75",700]
  ];
  const rows=scanner.replay(cases.map(([t])=>"Tyler Black "+t+" "+label+"\n"+detail).join("\n"));
  assert.equal(rows.length,cases.length);
  rows.forEach((r,i)=>assert.equal(exact(r),cases[i][1],r.raw));
  assert.equal(rows[7].parsed.serial,"07");
});
test("unidentified autographs, editions, conflicting finishes and numbers stay unassigned",()=>{
  const cases=["2021 Bowman Autograph", "2024 Topps Update Green Crackle Foilboard /499",
    "2024 Bowman's Best #TA-BMS", "2024 Bowman's Best #TA-BMS Red /50",
    "2024 Panini National Treasures Game Gear Swatches Holo /25",
    "2024 Panini National Treasures Game Gear Dual Swatches Holo Gold /25",
    "2021 Bowman Chrome Draft Blue Auto /150", "2022 Topps Heritage #136 Carolina Blue",
    "2024 Pulse #20/15", "2024 Bowman Chrome #BTP-35 Red Refractor /50",
    "2026 Topps Update #US138 Japan Cherry Blossom Foil /150"];
  const rows=scanner.replay(cases.map(t=>t+" Tyler Black\n"+detail).join("\n"));
  assert.equal(rows.length,cases.length);
  rows.forEach(r=>assert.equal(exact(r),null,r.raw));
  assert.deepEqual(rows[1].parsed.matchOptions,[1335,1337]);
  assert.deepEqual(rows[2].parsed.matchOptions,[700,701,702,703,704]);
});
test("separated captions, combined auction and BIN, delivery estimates and unrelated bids",()=>{
  const caption=title+" FREE SHIPPING";
  const rows=scanner.replay([caption,"",caption+label,"Pre-Owned","C $3.50","Buy It Now","Free shipping",
    title,"",title+label,"C $2.00","3 bids","C $7.00","Buy It Now","+C $1.20 delivery in 2-4 days",
    "Rookie trading card unrelated player"+label,"C $101.00","7 bids","Free shipping"].join("\r\n"));
  assert.deepEqual(rows.map(exact),[1329,1329]);
  assert.equal(rows[0].parsed.kind,"asking");
  assert.equal(rows[0].parsed.totalPrice,"3.50");
  assert.equal(rows[1].parsed.kind,"current_bid");
  assert.equal(rows[1].parsed.bids,"3");
  assert.equal(Number(rows[1].parsed.binPrice),7);
  assert.equal(rows[1].parsed.totalPrice,"3.20");
});
test("photo matches are automatic on recheck, with ID or corroborating offer evidence",()=>{
  const refs=browser.TB_LISTING_PHOTOS;
  const page=(fn)=>refs.map(r=>"Tyler Black "+r.key+" "+label+"\n"+fn(r)).join("\n");
  const price=r=>["Pre-Owned","US $"+(r.cents/100).toFixed(2),r.type==="bin"?"Buy It Now":"or Best Offer",
    "+US $"+(r.postage/100).toFixed(2)+" delivery","Located in United States"].join("\n");
  const ids=[1337,1102,701,2];
  const original=scanner.replay(page(price));
  assert.deepEqual(original.map(exact),ids);
  assert.ok(original.every(r=>r.match.photo && r.parsed.photoByOffer && !r.parsed.matchReview && !r.match.override));
  assert.equal(original[3].parsed.signedBase,true);
  const paper=scanner.replay("2021 Bowman Draft #BD-200 Tyler Black\n"+detail);
  assert.equal(scanner.groupScanOffers([original[3],paper[0]],{}).length,2);
  assert.doesNotMatch(source,/previewListingPhotos|photoOption|Use \{photoCount\}/);
  const withId=scanner.replay(page(r=>"https://www.ebay.com/itm/"+r.item+"\n"+detail));
  assert.deepEqual(withId.map(exact),ids);
  assert.ok(withId.every(r=>!r.parsed.photoByOffer));
  const product=scanner.replay(page(r=>detail+"\nhttps://www.ebay.com/p/123456789?iid="+r.item));
  assert.deepEqual(product.map(exact),ids);
  // Localized price and shipping independently imply the same conversion.
  const localized=page(r=>price(r).replace(/US \$(\d+\.\d+)/g,(_,p)=>"C $"+(Number(p)*1.37).toFixed(2)));
  assert.deepEqual(scanner.replay(localized).map(exact),ids);
  assert.deepEqual(scanner.replay(page(()=>detail)).map(exact),ids.map(()=>null));
  for(const bad of [page(r=>price(r)+"\nItem number: 123456789012"),
    page(r=>"Item number: "+r.item+"\n"+price(r)+"\nhttps://www.ebay.com/itm/123456789012"),
    page(r=>price(r).replace(/\+US \$[\d.]+/,"+US $9.95")),
    page(r=>price(r).replace("US $","C $")),page(price)+"\n"+page(price)]) {
    const rows=scanner.replay(bad);
    assert.ok(rows.length>=4);
    assert.ok(rows.every(r=>!exact(r)),bad);
  }
});
test("links retain the same manual assignment through repricing and isolate other sellers",()=>{
  const t="2024 Topps Update Green Crackle /499 Tyler Black RC";
  const plain=[t,"",t+label,detail].join("\n");
  const link={id:"123456789012",title:t}, other={id:"123456789013",title:t};
  const linked=scanner.ebayTextWithLinks(plain,[link,link]);
  const first=scanner.replay(linked);
  assert.equal(first.length,1);
  assert.equal(first[0].parsed.itemId,link.id);
  assert.equal(first[0].parsed.totalPrice,"7.50");
  const second=scanner.replay(linked.replace("6.25","9.99"))[0].parsed;
  assert.equal(scanner.pinKey(first[0].parsed),scanner.pinKey(second));
  assert.notEqual(scanner.pinKey(second),scanner.pinKey({...second,itemId:other.id}));
  assert.equal(scanner.ebayTextWithLinks(plain,[link,other]),plain);
  assert.equal(scanner.ebayTextWithLinks(plain,[{...link,title:"Other card"}]),plain);
  assert.equal(exact(first[0]),null);
});
test("mixed page labels retain auction details and the second amount's currency",()=>{
  for (const caption of [title,title+label]){
    const text=[caption,"C $2.95","0 bids","US $7.18","Buy it now","+C $1.55 shipping",
      "2022 Topps Heritage Minor League #136 Tyler Black", "C $4.25","Or best offer","Free shipping",
      "2020 Other Player Rookie","C $0.99","1 bid","+C $4.00 shipping"].join("\n");
    const rows=scanner.replay(text);
    assert.deepEqual(rows.map(exact),[1329,481]);
    assert.deepEqual(rows.map(r=>r.parsed.listingType),["auction","best_offer"]);
    assert.equal(rows[0].parsed.binCurrency,"USD");
    assert.equal(rows[0].parsed.binPrice,"7.18");
    assert.equal(rows[0].parsed.totalPrice,"4.50");
    assert.equal(rows[1].parsed.totalPrice,"4.25");
  }
});
test("new seller wording preserves Asia, swatch count, auto type and serial boundaries",()=>{
  const cases=[
    ["2021 Bowman Chrome Draft Asia Mojo #BDC-200",8],
    ["2021 Bowman Draft Mojo Refractor Asia #BDC-200",8],
    ["2021 Bowman Draft Chrome Asia #BDC-200 /150",null],
    ["2022 Topps Heritage Minors MiLB #136",481],
    ["2024 Panini National Treasures Game Gear Dual Swatches /25",880],
    ["2024 Panini National Treasures Game Gear Triple Swatches Silver 11/25",885],
    ["2021 Bowman Draft Blue Wave Auto 8 of 150",17],
    ["2024 Bowman's Best TA-BMS Orange /25",702],
    ["2026 Topps Update #US138 Gold Mirror SSP",2049],
    ["2024 Pulse Emerald 9/15",null],
    ["2024 Topps Update #89US-11 #US144",null],
    ["2021 Bowman Draft Chrome IP Auto Blue Wave /150",null],
    ["2021 Bowman Draft Chrome Blue Wave Auto /99 /150",null],
    ["2024 Bowman's Best #TA-BMS Unsigned /75",null],
    ["2024 Pulse Rookie 2/15 3/15",null]
  ];
  const rows=scanner.replay(cases.map(([t])=>t+" Tyler Black\n"+detail).join("\n"));
  assert.equal(rows.length,cases.length);
  rows.forEach((r,i)=>assert.equal(exact(r),cases[i][1],r.raw));
});
test("rich paste keeps four unique eBay photos after the item without displacing delivery",()=>{
  const id="123456789012", keys=["front~_1","back-2","three","four"];
  const photos=keys.map(key=>"https://i.ebayimg.com/images/g/"+key+"/s-l1200.jpg");
  const plain=[title+" Image 1 of 3","",title,label,...Array(14).fill("Note"),detail].join("\n");
  const linked=scanner.ebayTextWithLinks(plain,[{title,id,keys:[keys[0],...keys,"overflow","bad/path"]}]);
  assert.deepEqual(linked.split("\n").filter(l=>l.startsWith("http")),["https://www.ebay.com/itm/"+id,...photos]);
  const rows=scanner.replay(linked);
  assert.equal(rows.length,1);
  const p=rows[0].parsed;
  assert.equal(p.itemId,id);
  assert.equal(p.totalPrice,"7.50");
  assert.ok(p.currencyText.includes(photos.join("\n")));
  const single=scanner.ebayTextWithLinks(title+label+"\n"+detail,[{title,keys}]);
  const [row]=scanner.replay(single);
  assert.ok(row.parsed.currencyText.includes(photos[0]));
  assert.ok(!row.parsed.itemId);
  assert.equal(row.parsed.totalPrice,"7.50");
});
test("rich paste never pairs photos across different items sharing a caption",()=>{
  const plain=title+label+"\n"+detail;
  const a={title,id:"123456789012",keys:["abc"]}, b={title,id:"456789012345",keys:["xyz"]};
  for(const links of [[a,b],[a,{title,keys:b.keys}],[{...a,ambiguous:true}],[{...a,title:"Tyler Black Other Card"}]]){
    assert.equal(scanner.ebayTextWithLinks(plain,links),plain);
  }
  const repeated=plain+"\n"+plain;
  assert.equal(scanner.ebayTextWithLinks(repeated,[a]),repeated);
});
test("rich HTML extracts src, data-src and srcset only from the matching result",()=>{
  // Supply just the DOM fields used by the inert template reader. The test
  // runner needs no browser, remote requests or DOM package.
  const extract=new Function("document","window","text","var multiSubject=false;\n"+
    part("function ebayClipboardText(","function parseEbayClipboard(")+
    '\nreturn ebayClipboardText(text,"https://i.ebayimg.com");');
  const input=title+label+"\n"+detail;
  const photo=k=>"https://i.ebayimg.com/images/g/"+k+"/s-l220.webp?tracking=x";
  for (const kind of ["s-card","s-item"]) {
    const box={getAttribute:()=>kind};
    function element(tag,attrs={},textContent="",parentElement=box) {
      return {textContent,parentElement,getAttribute:k=>attrs[k]||null,
        matches:s=>s.split(",").some(part=>part===tag || part==="."+attrs.class),
        closest(s){
          if(s==="a[href]" && tag==="a")return this;
          if(parentElement===box && (s===".s-card,.s-item"||s.includes("s-item__image")))return box;
          return parentElement?.closest?.(s)||null;
        }};
    }
    const nodes=[element("span",{},title),
      element("img",{src:photo("first"),"data-src":photo("second"),srcset:photo("first")+" 1x, "+photo("third")+" 2x"}),
      element("img",{src:photo("icon"),class:kind+"__seller-avatar"}),
      element("img",{src:photo("other"),alt:"Mike Trout"}),
      element("img",{src:photo("fake").replace("ebayimg.com","ebayimg.com.invalid")})];
    const read=()=>extract({createElement:()=>({content:{querySelectorAll:()=>nodes}})},browser,input);
    const images=["first","second","third"].map(k=>"https://i.ebayimg.com/images/g/"+k+"/s-l1200.jpg");
    assert.deepEqual(read().split("\n").filter(v=>v.startsWith("https")),images);
    nodes.push(element("a",{href:"https://www.ebay.ca/itm/123456789012?tracking=x"},title));
    assert.deepEqual(read().split("\n").filter(v=>v.startsWith("https")),["https://www.ebay.com/itm/123456789012",...images]);
    nodes.push(element("a",{href:"https://www.ebay.com/itm/123456789013"},title));
    assert.equal(read(),input);
    // The browser may copy separate image and title anchors without the
    // surrounding result card. Only a common item number can reconnect them.
    const href="https://www.ebay.ca/itm/123456789012";
    const thumbnail=photo("backPhoto123").replace("/images/","/thumbs/images/");
    for (const wrapper of [box,null]) {
      const imageLink=element("a",{href},"",wrapper), titleLink=element("a",{href},title,wrapper);
      const image=element("img",{src:thumbnail},"",imageLink);
      const heading=element("span",{class:kind+"__title"},title,titleLink);
      nodes.splice(0,nodes.length,imageLink,image,titleLink,heading);
      const rows=scanner.replay(read());
      assert.equal(rows.length,1);
      assert.equal(rows[0].parsed.itemId,"123456789012");
      assert.match(rows[0].parsed.currencyText,/https:\/\/i\.ebayimg\.com\/images\/g\/backPhoto123\/s-l1200\.jpg/);
      assert.equal(rows[0].parsed.totalPrice,"7.50");
      nodes[1]=element("img",{src:thumbnail,alt:title},"",imageLink);
      titleLink.textContent=heading.textContent="2024 Topps Mike Trout #US150";
      assert.equal(read(),input);
    }
    const detached=element("a",{href:href+"3"},"",null);
    nodes.splice(0,nodes.length,detached,element("img",{src:thumbnail},"",detached),element("a",{href},title,null));
    assert.doesNotMatch(read(),/ebayimg/);
  }
});

const photos=require("../scanner-photos.js");
const newTitle="2024 Topps Update Orange Crackle Foilboard /299 Brewers Tyler Black Rookie";
const listing=id=>scanner.replay(scanner.ebayTextWithLinks(newTitle+"\n"+detail,
  [{title:newTitle,id,keys:["frontPhoto123","backPhoto123"]}]))[0];
const setup={
  cards:scanner.cards,matchTitle:scanner.matchTitle,load:async k=>({key:k}),
  createWorker:async()=>({terminate(){}}),
  read:async(img,w,url)=>img.key==="backPhoto123"?
    [{url,text:"TYLER BLACK",confidence:96},{url,text:"US144",confidence:84}]:[]
};
test("automatic photo pass resolves a new offer through the normal checklist and preserves price, seller and shipping",async()=>{
  const original=listing("123450000001");
  assert.equal(exact(original),null);
  const results=[];
  await photos.scan({...setup,rows:[original],onResult:(i,r)=>results.push(r)});
  assert.equal(exact(results[0]),1358);
  assert.equal(results[0].match.photo.item,"123450000001");
  assert.match(results[0].match.photo.url,/\/backPhoto123\//);
  for(const field of ["price","currency","shippingNum","totalPrice","listingType","seller","itemId"])
    assert.equal(results[0].parsed[field],original.parsed[field]);
  assert.equal(results[0].parsed.photoByOffer,true);
  assert.equal(results[0].parsed.matchReview,undefined);
  assert.equal(exact(original),null);
});
test("an isolated printed number or a name from another view is insufficient",async()=>{
  const row=listing("123450000007");
  for (const withName of [false,true]){
    const read=async(img,w,url)=>img.key==="backPhoto123" ?
      [{url,text:"US144",confidence:99}] : withName ? [{url,text:"TYLER BLACK",confidence:99}] : [];
    let result;
    await photos.scan({...setup,rows:[row],read,onResult:(i,r)=>result=r});
    assert.equal(exact(result),null);
    assert.equal(result.photoStatus,"Photo inconclusive");
  }
});
test("front comparison can resolve a pose but cannot contradict the printed number",async()=>{
  const row=listing("123450000002");
  const compare=(photo,a,b)=>a.cardNumber==="US150"?0:1;
  let result;
  await photos.scan({...setup,rows:[row],compare,onResult:(i,r)=>result=r});
  assert.equal(exact(result),null);
  assert.equal(result.photoStatus,"Photo inconclusive");
  await photos.scan({...setup,rows:[row],compare,read:async()=>[],onResult:(i,r)=>result=r});
  assert.equal(result.match.card.cardNumber,"US150");
  assert.match(result.match.photo.reason,/Front photo/);
});
test("unrelated item IDs, blocked gallery, unrecognizable photos, receipts and pinned offers fail safely",async()=>{
  const row=listing("123450000003"), noPhoto={...row,parsed:{...row.parsed,currencyText:newTitle}};
  const pinned={...row,match:{override:true}};
  assert.deepEqual(photos.pending([row,pinned],{[newTitle]:true}),[]);
  assert.deepEqual(photos.pending([row,pinned,{...row,parsed:{...row.parsed,kind:"purchase"}}]),[]);
  assert.deepEqual(photos.pending([pinned,{...row,match:{score:100}},row]),[2]);
  for (const lookup of [async()=>({id:"123450000005",keys:["backPhoto123"]}),async()=>{throw Error("Unavailable")}]){
    let result;
    await photos.scan({...setup,rows:[noPhoto],lookup,onResult:(i,r)=>result=r});
    assert.equal(exact(result),null);assert.equal(result.photoStatus,"Photo unavailable");
  }
  let matched;
  await photos.scan({...setup,rows:[noPhoto],lookup:async()=>({id:"123450000003",keys:["backPhoto123"]}),onResult:(i,r)=>matched=r});
  assert.equal(exact(matched),1358);
  assert.deepEqual(photos.keys("https://i.ebayimg.com.evil/images/g/backPhoto123/s-l300.jpg"),[]);
});
test("a stopped photo scan cannot apply a late result and releases its worker",async()=>{
  const controller=new AbortController();
  let released=0,updates=0;
  await photos.scan({...setup,rows:[listing("123450000004")],signal:controller.signal,
    createWorker:async()=>({terminate(){released++;}}),
    read:async()=>{controller.abort();return [{text:"US144",confidence:99}];},
    onResult:()=>updates++});
  assert.equal(updates,0);assert.equal(released,1);
});
test("the mounted scanner ignores photo results after a pick or replacement scan",()=>{
  const batch=[listing("123450000006")];
  const hook=part("  var [photoBatch,", "  var _ebi =");
  const mount=new Function("useEffect","useState","setParsed","window","parsed",
    "var multiSubject=false, mode='ebay', showInput=false, rawInput='test',ebayBlocked={},scanCurrency='CAD',cards=[];"+hook);
  let current=batch,cleanup,finish;
  const w={TBScannerPhotos:{pending:()=>[0],scan:async args=>{finish=args.onResult;}}};
  mount(fn=>cleanup=fn(),v=>[v,()=>{}],fn=>current=fn(current),w,batch);
  const picked={...batch[0],match:{override:true,score:100}};
  current=[picked];finish(0,{bad:true});assert.equal(current[0],picked);
  cleanup();current=batch;finish(0,{bad:true});assert.equal(current,batch);
});

test("a search by title alone needs an independent price, currency and postage match",async()=>{
  const row=scanner.replay(newTitle+"\n"+detail)[0];
  const exactQuote={price:6.25,postage:1.25,currency:"CAD"};
  for (const quote of [undefined,{...exactQuote,price:99},{...exactQuote,postage:1.29},{...exactQuote,currency:"USD"},exactQuote]) {
    let result;
    await photos.scan({...setup,rows:[row],lookup:async path=>{
      assert.ok(path.startsWith("q="));
      return {id:"123450000007",keys:["backPhoto123"],quote};
    },onResult:(i,r)=>result=r});
    assert.equal(exact(result),quote===exactQuote?1358:null);
  }
});

test("prices following a card number and a currency stay with the right offer",()=>{
  const rows=scanner.replay([
    "2024 Topps Update Tyler Black #US144 US $10.99","Buy It Now",
    "2024 Topps Update Tyler Black #US150 US $7.55","Buy It Now",
    title+" CAD 4.25",label,"Pre-Owned","or Best Offer","+C $1.20 shipping"
  ].join("\n"));
  assert.deepEqual(rows.map(exact),[1299,1300,1329]);
  assert.deepEqual(rows.map(({parsed:p})=>[p.price,p.currency,p.listingType]),[
    ["10.99","USD","bin"],["7.55","USD","bin"],["4.25","CAD","best_offer"]
  ]);
  assert.equal(rows[2].parsed.condition,"Pre-Owned");
  assert.equal(rows[2].parsed.totalPrice,"5.45");
});

test("inline postage is separate from the item price and printed serial",()=>{
  const caption="Tyler Black 2024 Topps Update #US150 Gold 12/2024";
  const [row]=scanner.replay(caption+" US $6.25 +US $1.25 delivery");
  const p=row.parsed;
  assert.equal(exact(row),1329);
  assert.deepEqual([p.rawSet,p.serial,p.printRun],[caption,"12","2024"]);
  assert.deepEqual([p.price,p.currency,p.shippingNum,p.shippingCurrency,p.totalPrice],
    ["6.25","USD",1.25,"USD","7.50"]);
});

test("duplicate compact offers retain every bid, BIN, currency and delivered price",()=>{
  const rows=scanner.replay([title+" C $4.25", "Buy It Now", "Free shipping",
    title+" C $4.25", "Buy It Now", "Free shipping",
    title+" C $2.50 3 bids Buy It Now US $7.00 +C $1.25 shipping"].join("\n"));
  assert.deepEqual(rows.map(exact),[1329,1329,1329]);
  const [group]=scanner.groupScanOffers(rows,{});
  assert.equal(group.count,3);
  assert.equal(group.lead.quote.amount,3.75);
  const p=group.lead.item.parsed;
  assert.deepEqual([p.kind,p.bids,p.currency,p.binPrice,p.binCurrency],
    ["current_bid","3","CAD","7","USD"]);
});

test("plain eBay titles go to the Tyler matcher without a page heading, price or photo",()=>{
  const lines=[
    ["2026 Topps Update Series - Tyler Black #US138 Silver Crackle Foilboard",2012],
    ["2024 Topps Update - Tyler Black #US144",1299],
    ["#US150 Tyler Black 2024 Topps Update Gold 12/2,024",1329],
    ["Tyler Black 2024 US-144 Green Crackle Foil /499",1335],
    ["2024 Topps Update Chrome Tyler Black # USC 174 Blue Ray Wave /150",1102],
    ["2024 Topps Chrome Update #USC-124 Tyler Black Refr. RC",1170],
    ["2021 Bowman Draft Tyler Black BDC 200 Refractor",45],
    ["2024 Bowman Chrome Tyler Black 63 Base",657],
    ["2024 Stadium Club Tyler Black #177 Member Only",1020],
    ["2024 Topps Update Tyler Black #US144 Jack-o-Lantern",1346],
    ["2024 Topps Chrome Update #USC174 Tyler Black Aqua Blue Lava /175",1068],
    ["2024 Topps Update #T89CU-91 Silver Pack Tyler Black Gold Mojo /50",1306],
    ["2022 Topps Pro Debut Tyler Black #PD-180 Gold Autographed 7/50",493],
    ["2022 Topps Pro Debut Tyler Black #PD-180 Gold 7/50",507]
  ];
  for (const [text] of lines) assert.equal(scanner.detectMode(text),"ebay",text);
  for (const joiner of ["\n","\n5.99\n","\nC $5.99\n"," US $5.99\nBuy It Now\n"]) {
    const batch=lines.map(([t])=>t+joiner).join("");
    assert.equal(scanner.detectMode(batch),"ebay");
    const rows=scanner.replay(batch);
    assert.deepEqual(rows.map(exact),lines.map(([,id])=>id));
    assert.ok(rows.every(r=>!r.match.photo && !r.match.override));
    if(joiner!=="\n")assert.ok(rows.every(r=>Number(r.parsed.price)===5.99));
  }
  assert.equal(scanner.detectMode("2021 Leaf Flash - Flash Forward #FF-TB1\nTyler Black\n2 from $4.10"),"shop");
  assert.equal(scanner.detectMode("#US150 Tyler Black\nLow Price: $1.25\nTotal Quantity: 3"),"sportlots");
});
test("shorter titles still need consistent release, number, signature, colour and run",()=>{
  for(const t of [
    "2024 Topps Update Tyler Black Green Crackle /499",
    "2024 Topps Chrome Update Tyler Black Blue RayWave /150",
    "2024 Topps Update Tyler Black #US 144 #US-150",
    "2024 Topps Archives Tyler Black #US144",
    "2024 Topps Update Tyler Black #US144 Silver Pack",
    "2024 Topps Chrome Update Tyler Black USC-174 Green Lava /99",
    "2024 Topps Update Tyler Black #T89CU-91 Gold Mojo /99",
    "2022 Topps Pro Debut Tyler Black PD-180 IP Autographed Gold /50",
    "2024 Topps Chrome Update Tyler Black #USC 174 2x",
    "2024 Topps Update Tyler Black #US144 Green Crackle Foil /299"
  ])assert.equal(exact(scanner.replay(t)[0]),null,t);
});

// Exercise the ordinary title matcher directly. This path cannot consult a
// seller ID, a saved assignment, an image, or a price.
for(const [format,write] of Object.entries({
  "no hash":c=>c.product+" Tyler Black "+c.cardNumber+" "+c.cardSet,
  "seller abbreviations":c=>"Tyler Black "+c.product+" #"+c.cardNumber+" "+c.cardSet
    .replace(/Autographs?\b/i,"Auto").replace(/Refractors?\b/ig,"Refr.").replace(/Foilboard/ig,"Foil"),
  "spaces in the number":c=>c.product+" # "+c.cardNumber.replace("-"," ").replace(/^(USC?S?)(\d+)$/,"$1 $2")+" "+c.cardSet+" Tyler Black",
  "finish before release":c=>"Tyler Black Milwaukee Brewers "+c.cardSet+" "+c.product+" #"+c.cardNumber
})){
  test("catalogue text matches without photos or pins, "+format,()=>{
    for(const card of scanner.cards.filter(c=>browser.CardCatalog.isChecklistCard(c))){
      const t=write(card)+(card.copies?" /"+card.copies:"");
      assert.equal(exact({match:scanner.matchTitle(t)}),card.id,t);
    }
  });
}

test("release-specific wording and pipe-separated titles survive a whole page",()=>{
  const cases=[
    ["Tyler Black | 2024 | Topps Update Series | #US144 | Rookie Card | Brewers",1299],
    ["2024 Topps: Update-1989/35th #89US-11 Tyler Black (RC)/Brewers/3B",1301],
    ["2022 Topps Pro Debut#PD-180Tyler Black",488],
    ["TYLER BLACK_2024 TOPPS HERITAGE HIGH NUMBER ROOKIE CARD_MILWAUKEE BREWERS_#578",1215],
    ["2021 Bowman Chrome 1st Sapphire Refractor BDC 200 Tyler Black Rookie Card",68],
    ["2024 Topps Update Tyler Black Black Ray Wave #USC174 03/10 Rookie Card",1096],
    ["Tyler Black 2024 Topps Chrome Update #USC124 X-Tractor",1182],
    ["2024 Panini Donruss Optic Blue Velocity Tyler Black #120",731],
    ["2021 Bowman Draft Tyler Black 1st Edition Blue /150",61],
    ["2024 Topps Update Tyler Black #US144 plus base",null],
    ["(2) 2021 Bowman Draft #BD-200 Tyler Black",null],
    ["2021 Bowman Draft # BDC200 Tyler Black #XYZ-999",null],
    ["2024 Topps Chrome Update Tyler Black #USC174 #SSC-19",null],
    ["2021 Tyler Black Bowman Chrome Draft Blue Wave Auto #/99 PSA 10/10",null]
  ];
  const input=cases.map(([t])=>t+"\n"+label+"\n"+detail).join("\n");
  const result=scanner.replay(input);
  assert.equal(result.length,cases.length);
  result.forEach((r,i)=>{
    assert.equal(exact(r),cases[i][1],r.raw);
    assert.equal(r.parsed.recordType,"listing");
    assert.equal(r.parsed.totalPrice,"7.50");
    assert.ok(!r.match?.photo && !r.match?.override);
  });
});
test("complete ordered wrappers keep separate photos for identical titles",()=>{
  const input=[title,label,detail,title,label,detail].join("\n");
  const refs=["frontPhoto111","frontPhoto222"].map((key,i)=>({title,wrapped:true,id:String(123450000000+i),keys:[key]}));
  const rows=scanner.replay(scanner.ebayTextWithLinks(input,refs));
  assert.equal(rows.length,2);
  rows.forEach((r,i)=>{
    assert.equal(r.parsed.itemId,refs[i].id);
    assert.deepEqual(photos.keys(r.parsed.currencyText),refs[i].keys);
    assert.equal(r.parsed.totalPrice,"7.50");
  });
  assert.equal(scanner.ebayTextWithLinks(input,refs.slice(1)),input);
});
test("an identified photo conflict overrides an apparent exact match only on that listing",()=>{
  const [id,key,caption,prior,verified]=require("../reviewed-photos.js").find(r=>r[3] && r[4]);
  const text=caption+"\n"+label+"\n"+detail;
  const link=(id,key)=>scanner.replay(scanner.ebayTextWithLinks(text,[{title:caption,id,keys:[key]}]))[0];
  const row=link(id,key);
  const check=(row,blocked={})=>photos.reviewedRows([row],scanner.cards,blocked)[0];
  assert.equal(exact(row),prior);
  assert.equal(exact(check(row)),verified);
  assert.equal(check(row).match.photo.item,id);
  assert.equal(check(row).parsed.totalPrice,row.parsed.totalPrice);
  for(const other of [link("123450000000",key),link(id,"otherKey1234"),
    {...row,match:{...row.match,override:true}},{...row,parsed:{...row.parsed,recordType:"purchase"}}])
    assert.equal(check(other),other);
  assert.equal(check(row,{[caption]:true}),row);
});
test("copied fronts work without gallery access, one opposite pose blocks a bad title",async()=>{
  const titles=["2024 Topps Chrome Update Tyler Black #USC74 X-Fractor","2024 Topps Update Tyler Black #US144"];
  const links=titles.map((title,i)=>({title,id:String(123450000000+i),keys:["newFrontPhoto"+i]}));
  const rows=scanner.replay(scanner.ebayTextWithLinks(titles.map(t=>t+"\n"+label+"\n"+detail).join("\n"),links));
  assert.equal(exact(rows[0]),null);
  assert.equal(exact(rows[1]),1299);
  let results=[],calls=0;
  await photos.scan({...setup,rows,lookup:async()=>{calls++;return {keys:[],status:"http-403"};},
    compare:(img,a,b)=>["USC174","US150"].includes(a.cardNumber)?0:1,
    onResult:(i,r)=>results[i]=r});
  assert.equal(calls,1);
  assert.equal(exact(results[0]),1183);
  assert.equal(exact(results[1]),null);
  assert.match(results[1].photoStatus,/conflicts/);
  assert.equal(results[0].parsed.totalPrice,rows[0].parsed.totalPrice);
  assert.deepEqual(photos.pending(results),[]);
});

test("seller terms use the release, card number and exact print run",()=>{
  const pairs=[
    ["2024 Leaf Trinity Mega Box #S-96 Tyler Black Steel Silver Lava Foil 195/290",811],
    ["2024 Leaf Trinity Mega Box #S-96 Tyler Black Steel Silver Lava Foil 195/299",null],
    ["2024 Tyler Black National Treasures RC Triple Patch /99",882],
    ["2023 Choice Biloxi Shuckers Tyler Black",511],
    ["2024 Topps Chrome Update Gold Radiating Rookies Tyler Black",1162],
    ["2024 Topps Heritage #578 Tyler Black Aqua Border White Error RC",1218],
    ["2021 Bowman Draft Chrome Tyler Black Auto #CDA-TB",11],
    ["2022 Topps Pro Debut #PD-180 Auto Tyler Black",490],
    ["2024 Topps Update Tyler Black Green /499",null]
  ];
  for(const [text,id] of pairs)assert.equal(exact({match:scanner.matchTitle(text)}),id,text);
  assert.equal(Number(scanner.cards.find(c=>c.id===811).copies),290);
});
test("identified added signatures keep their own group and never replace factory autos",()=>{
  const names=["2021 Bowman Draft #BD-200 Tyler Black Signed IP Auto","2021 Bowman Draft #BD-200 Tyler Black",
    "2022 Topps Heritage Minors #136 Tyler Black Signed IP Auto","2024 Topps Update #US144 Tyler Black Signed COA Auto",
    "2022 Topps Pro Debut #PD-180 Auto Tyler Black"];
  const rows=scanner.replay(names.map(t=>t+"\n"+label+"\n"+detail).join("\n"));
  assert.deepEqual(rows.map(exact),[2,2,481,1299,490]);
  assert.deepEqual(rows.map(r=>!!r.parsed.signedBase),[true,false,true,true,false]);
  assert.equal(scanner.groupScanOffers(rows,{}).length,5);
});
test("verified serial corrections require the exact image and leave price, overrides and title intact",()=>{
  const known=require("../reviewed-photos.js");
  for(const [item,answer,run,serial] of [
    ["237259468451",333,"121","001"],["900123741458",519,"412",""],
    ["206403549875",30,"499","485"],["226405617223",1302,"299","259"],
    ["395451130014",20,"99","01"],["335792483980",283,"75","18"]]){
    const [id,key,caption]=known.find(r=>r[0]===item);
    const row=scanner.replay(scanner.ebayTextWithLinks(caption+"\n"+label+"\n"+detail,[{title:caption,id,keys:[key]}]))[0];
    const review=(r,cards=scanner.cards)=>photos.reviewedRows([r],cards,{})[0];
    const after=review(row);
    assert.equal(exact(after),answer,caption);
    assert.equal(after.parsed.serial,serial,caption);
    assert.equal(String(after.parsed.printRun),run);
    assert.equal(after.parsed.totalPrice,"7.50");
    assert.equal(after.parsed.rawSet,caption);
    assert.ok(after.parsed.photoByOffer);
    const changed={...row,parsed:{...row.parsed,currencyText:row.parsed.currencyText.replace(key,"invalidNewFront")}};
    assert.equal(review(changed),changed);
    const altered=scanner.cards.map(c=>c.id===answer?{...c,cardNumber:"CHANGED"}:c);
    assert.equal(exact(review(row,altered)),null);
  }
});

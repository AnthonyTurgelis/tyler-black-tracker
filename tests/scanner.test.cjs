const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const scan = require('../scanner-utils.js');
const currency = require('../scan-currency.js');
const market = require('../market-utils.js');
const source = fs.readFileSync(require.resolve('../tracker.jsx'), 'utf8');

function legacyFunctions(names, values = {}) {
  const context = {window:{ScanCurrency:currency,TrackerMarket:market,CollectionScanner:scan},multiSubject:false,scanCurrency:'UNKNOWN',
    acceptsSubject:title=>/tyler black/i.test(title),subjectNames:title=>/tyler black/i.test(title)?['Tyler Black']:[],
    parseEbayTitle:title=>({rawSet:title,source:'eBay',product:'Bowman',year:'2021',cardNo:'10'}),EBAY_NOT_TB:[],EBAY_SPORT_EXCLUDE:[],...values};
  vm.createContext(context);
  for (const name of ["acceptsEbayTitle", ...names]) {
    const start = source.indexOf('  function '+name+'(');
    assert.ok(start>0, name+' exists');
    const end = source.indexOf('\n  }\n', start)+5;
    vm.runInContext(source.slice(start,end), context);
  }
  return context;
}

const roster = {rice:{name:'Kiki Rice'},sabally:{name:'Nyara Sabally'}};
const cards = [
  {id:1,year:2026,product:'Panini Prizm WNBA',cardNumber:'10',cardSet:'Base',player:'rice'},
  {id:2,year:2026,product:'Panini Prizm WNBA',cardNumber:'10',cardSet:'Gold /10',copies:'10',player:'rice'},
  {id:3,year:2026,product:'Panini Prizm WNBA',cardNumber:'10',cardSet:'Base',player:'sabally'}
];

test('multi-person scanner requires the correct full subject and rejects ambiguous identity', () => {
  let p=scan.parseTitle('2026 Panini Prizm WNBA #10 Kiki Rice',{cards,roster});
  assert.equal(scan.match(p,cards,roster).card.id,1);
  p=scan.parseTitle('2026 Panini Prizm WNBA #10 Satou Sabally',{cards,roster});
  assert.equal(scan.match(p,cards,roster),null);
  p=scan.parseTitle('2026 Panini Prizm WNBA #10 Nyara Sabally Kiki Rice',{cards,roster});
  assert.equal(scan.match(p,cards,roster),null);
  p=scan.parseTitle('2026 Panini Prizm WNBA #10 Kiki Rice Gold /10',{cards,roster});
  assert.equal(scan.match(p,cards,roster).card.id,2);
  assert.equal(scan.match({...p,printRun:'25'},cards,roster),null);
  assert.equal(scan.match({...p,cardNo:''},cards,roster),null);
});

test('racing matches include multi-sport cards without confusing Earnhardt generations', () => {
  const racing=[{id:8,year:2001,product:'Upper Deck',cardNumber:'1',cardSet:'Base',subject:'Dale Earnhardt'},{id:9,year:2001,product:'Upper Deck',cardNumber:'1',cardSet:'Base',subject:'Dale Earnhardt Jr.'}];
  const p=scan.parseTitle('2001 Upper Deck #1 Dale Earnhardt Jr.',{cards:racing});
  assert.equal(p.subject,'Dale Earnhardt Jr.'); assert.equal(scan.match(p,racing).card.id,9);
  assert.equal(scan.subjects('Dale Earnhardt Jr.',[racing[0]]).length,0);
});

test('generic listings preserve currency and purchase/market distinction for all subjects', () => {
  const text='Ship to: Canada\n2026 Panini Prizm WNBA #10 Kiki Rice Opens in a new window or tab\nUS $10.00\n2026 Panini Prizm WNBA #10 Nyara Sabally Opens in a new window or tab\nC $15.00';
  const result=scan.parseListings(text,{cards,roster});
  assert.equal(result.length,2);assert.equal(result[0].currency,'USD');assert.equal(result[1].currency,'CAD');
  assert.equal(result[0].recordType,'listing');assert.equal(scan.match(result[1],cards,roster).card.id,3);
  const receipt=scan.parseListings('2026 Panini Prizm WNBA #10 Kiki Rice|US $10.00|2026-11-18|order-1|https://ebay.com/itm/123456789012|USD|2',{cards,roster,source:'eBay'})[0];
  assert.equal(receipt.recordType,'purchase');assert.equal(receipt.currency,'USD');assert.equal(receipt.quantity,'2');
  assert.equal(receipt.price,'10');assert.equal(receipt.rawPrice,'US $10.00');
});

test('receipt recommendation cards and currencies never become purchase evidence', () => {
  const text='2026 Panini Prizm WNBA #10 Kiki Rice\nUS $10.00\nInspired by your recent views\n2026 Panini Prizm WNBA #10 Nyara Sabally\nC $90.00';
  const result=scan.parseListings(text,{cards,roster,source:'eBay',recordType:'purchase'});
  assert.equal(result.length,1);assert.equal(result[0].subject,'Kiki Rice');
  assert.equal(result[0].price,'10');assert.equal(result[0].currency,'USD');
  const f=legacyFunctions(['parseEbaySearchResults']);
  const legacy=f.parseEbaySearchResults('2021 Bowman #10 Tyler Black Opens in a new window or tab\nUS $10.00\nInspired by your recent views\n2021 Bowman #10 Tyler Black Opens in a new window or tab\nC $90.00');
  assert.equal(legacy.length,1);
});

test('receipt recommendations are skipped while the later order totals remain available', () => {
  const text='Your order details\n2026 Panini Prizm WNBA #10 Kiki Rice\nPrice: US $12.51\nPopular in your interests\n2026 Panini Prizm WNBA #10 Nyara Sabally\nC $16.12\nSponsored items to complement your purchase\n2026 Panini Prizm WNBA #10 Kiki Rice Gold /10\nC $82.71\nOrder total:\nSubtotal US $12.51\nShipping US $6.00\nSales tax US $1.12\nTotal in USD US $19.63\nTotal charged to C $29.00';
  const result=scan.parseListings(text,{cards,roster,source:'eBay',recordType:'purchase'});
  assert.equal(result.length,1);assert.equal(result[0].price,'12.51');assert.equal(result[0].currency,'USD');
  assert.match(result[0].currencyText,/Order total:/);assert.doesNotMatch(result[0].currencyText,/82\.71|16\.12/);
});

test('legacy eBay parses prefixed CAD/USD and keeps mixed shipping totals separate', () => {
  const f=legacyFunctions(['parseEbaySearchResults']);
  const result=f.parseEbaySearchResults('Ship to Canada\n2021 Bowman #10 Tyler Black Opens in a new window or tab\nUS $10.00\nC $5.00 shipping\n2021 Bowman #10 Tyler Black Opens in a new window or tab\nC $15.00\nC $2.00 shipping');
  assert.equal(result.length,2);assert.equal(currency.infer(result[0]).currency,'USD');
  assert.equal(result[0].shippingCurrency,'CAD');assert.equal(result[0].totalPrice,'');
  assert.equal(result[1].shippingCurrency,'CAD');assert.equal(result[1].totalPrice,'17.00');
});

test('legacy Whatnot parser keeps the US$ prefix and supports Canadian/Australian prices', () => {
  const f=legacyFunctions(['parseWhatnotText']);
  for(const [raw,code] of [['US$12.50','USD'],['CA$12.50','CAD'],['AU$12.50','AUD'],['£12.50','GBP']]) {
    const result=f.parseWhatnotText('SellerOne\n2021 Bowman Tyler Black #10\n'+raw);
    assert.equal(result.length,1,raw);assert.equal(currency.infer(result[0]).currency,code,raw);
    assert.equal(result[0].rawPrice,raw);
  }
});

test('legacy COMC and eBay CSV/pipe receipts preserve explicit raw currency evidence', () => {
  const f=legacyFunctions(['parseCOMCLine','parseEbayLine']);
  const comc=f.parseCOMCLine({'Set Name':'2021 Bowman','Card No':'10','Purchase Price':'$5.00','Description':'Tyler Black'});
  assert.equal(currency.infer(comc).currency,'USD');
  const ebay=f.parseEbayLine('2021 Bowman Tyler Black #10|C $12.50|2026-11-18|order-1');
  assert.equal(ebay.price,'12.5');assert.equal(currency.infer(ebay).currency,'CAD');
});

test('TCDB parser includes subject/cardNo and imports cannot remove confirmed ownership', () => {
  const f=legacyFunctions(['parseTcdbCollection'],{multiSubject:true,acceptsSubject:t=>scan.subjects(t,cards,roster).length===1,subjectNames:t=>scan.subjects(t,cards,roster)});
  const result=f.parseTcdbCollection('Collection Summary Want\n2026 Panini Prizm WNBA #10 Kiki Rice');
  assert.equal(result.items.length,1);assert.equal(result.items[0].cardNo,'10');assert.equal(result.items[0].subject,'Kiki Rice');
  assert.equal(scan.match(result.items[0],cards,roster).card.id,1);
  for (const requested of ['not_owned','in_transit','all','unknown']) assert.equal(scan.tcdbImportStatus('owned',requested),'owned');
  assert.equal(scan.tcdbImportStatus('in_transit','not_owned'),'in_transit');
  assert.equal(scan.tcdbImportStatus('not_owned','owned'),'owned');
  assert.equal(scan.tcdbImportStatus('not_owned','in_transit'),'in_transit');
});

test('130point current prices retain prefixes instead of dropping to zero', () => {
  const f=legacyFunctions(['parse130PointForSale'],{is130ptTylerBlack:t=>/tyler black/i.test(t)});
  const result=f.parse130PointForSale('2021 Bowman Tyler Black #10\nCurrent Price: US $12.50\nBIN Sale\nEnd Date: 2026-11-18');
  assert.equal(result.length,1);assert.equal(result[0].price,'12.5');assert.equal(currency.infer(result[0]).currency,'USD');
});

test('market history separates subjects and only reads an unambiguous legacy key', () => {
  const ph=require('../price-history-utils.js');
  const a={id:1,product:'2026 Panini Prizm WNBA',cardNumber:'10',cardSet:'Base',player:'rice'};
  const b={...a,id:2,player:'sabally'};
  const legacy=ph.legacyCardKey(a), evidence={price:10,currency:'USD',source:'eBay',date:'2026-11-18',titles:['Kiki Rice']};
  const history={[legacy]:[evidence],[ph.cardKey(a)]:[{...evidence,price:12}],[ph.cardKey(b)]:[{...evidence,price:20}]};
  const saved=JSON.stringify(history);
  assert.notEqual(ph.cardKey(a),ph.cardKey(b));
  assert.deepEqual(ph.entriesForCard(history,a,[a,b]).map(e=>e.price),[12]);
  assert.deepEqual(ph.entriesForCard(history,b,[a,b]).map(e=>e.price),[20]);
  assert.deepEqual(ph.entriesForCard(history,a,[a]).map(e=>e.price),[12,10]);
  assert.equal(JSON.stringify(history),saved,'reading legacy prices never migrates or rewrites stored evidence');
  const tyler={id:7,product:'2021 Bowman',cardNumber:'10',cardSet:'Base'};
  assert.equal(ph.cardKey(tyler),'2021|2021 Bowman|10|Base','all Tyler history keys retain their original form');
});

test('reassigning a scanned listing cannot move unrelated same-day observations', () => {
  const parsed={source:'eBay',itemId:'123',rawSet:'Kiki Rice Gold'};
  const entry={source:'eBay',currency:'USD',kind:'asking',itemId:'123',titles:['Kiki Rice Gold']};
  assert.equal(scan.sameListingEvidence(entry,parsed,'USD','asking'),true);
  assert.equal(scan.sameListingEvidence({...entry,itemId:'999'},parsed,'USD','asking'),false);
  assert.equal(scan.sameListingEvidence({...entry,currency:'CAD'},parsed,'USD','asking'),false);
  assert.equal(scan.sameListingEvidence({...entry,kind:'sold'},parsed,'USD','asking'),false);
  assert.equal(scan.sameListingEvidence({...entry,source:'COMC'},parsed,'USD','asking'),false);
  assert.equal(scan.sameListingEvidence(entry,{source:'eBay',rawSet:'Nyara Sabally Gold'},'USD','asking'),false);
});

test('SportLots format uses actual Low Price and never treats stock as owned quantity', () => {
  const text='SportLots\nShipping to Canada\n2026 Panini Prizm WNBA\n#10 Kiki Rice\nLow Price: $5.25\nTotal Quantity: 23';
  const result=scan.parseListings(text,{cards,roster,recordType:'purchase'});
  assert.equal(result.length,1);assert.equal(result[0].source,'SportLots');
  assert.equal(result[0].price,'5.25');assert.equal(result[0].currency,'USD');
  assert.equal(result[0].recordType,'listing');assert.equal(result[0].quantity,undefined);
  assert.equal(scan.match(result[0],cards,roster).card.id,1);
});

test('130point format selects sold price rather than original asking price', () => {
  const text='Currency: CAD\nSold Via:\neBay\n2026 Panini Prizm WNBA #10 Kiki Rice Best Offer Accepted\nList Price: C $25.00\nSale Price: C $18.00\nShipping Price: C $3.00\nDate: 2026-11-18';
  const result=scan.parseListings(text,{cards,roster,recordType:'purchase'});
  assert.equal(result.length,1);assert.equal(result[0].source,'130point');
  assert.equal(result[0].price,'18');assert.equal(result[0].currency,'CAD');
  assert.equal(result[0].recordType,'sold');assert.equal(result[0]._130pt.forSale,false);
  assert.equal(scan.match(result[0],cards,roster).card.id,1);
});

test('Canada versus USA ship-to inference works for realistic generic marketplace blocks', () => {
  for(const [destination,code] of [['Canada','CAD'],['United States','USD']]) {
    const text='Whatnot\nShip to: '+destination+'\n2026 Panini Prizm WNBA #10 Kiki Rice\n$12.50';
    const p=scan.parseListings(text,{cards,roster})[0];
    assert.equal(p.currency,code);assert.equal(p.currencyEvidence.reason,'shipping-destination');
    assert.equal(p.currencyEvidence.inferred,true);
  }
  const text='Ship to: Canada\n2026 Panini Prizm WNBA #10 Kiki Rice\nUS $12.50';
  assert.equal(scan.parseListings(text,{cards,roster})[0].currency,'USD');
});

test('COMC/SportLots amounts retain thousands and cents without borrowing the next card price', () => {
  const f=legacyFunctions(['parseCOMCShopText','splitSportLotsSet','parseSportLotsText']);
  const comc=f.parseCOMCShopText('2021 Bowman #10 Tyler Black\nUS $1,234.56\n2021 Bowman #11 Tyler Black\n2021 Bowman #12 Tyler Black US $9.00');
  assert.equal(comc[0].price,'1234.56');assert.equal(currency.infer(comc[0]).currency,'USD');
  assert.equal(comc[1].price,'');assert.equal(comc[2].price,'9');
  const sl=f.parseSportLotsText('2021 Bowman\n#10 Tyler Black\nLow Price: US $1,234.56\nTotal Quantity: 1');
  assert.equal(sl[0].price,'1234.56');assert.equal(currency.infer(sl[0]).currency,'USD');
});

test('Tempo source shortcuts use the actual player and ambiguous sparklines stay hidden', () => {
  const ctx={window:{MODE:'wnba',TEMPO_ROSTER:roster,CollectionScanner:scan,CollectionMarket:require('../collection-market-utils.js'),CollectionProfile:require('../collection-profile.js'),TrackerMarket:market,PriceHistoryUtils:require('../price-history-utils.js')},
    isSportMode:()=>false,cardYear:c=>String(c.year),globalPriceKey:c=>'test',ALL_CARDS:cards,PRICE_HISTORY:{},React:{createElement:(...args)=>args},WHATNOT_SEARCH:'https://www.whatnot.com/search?q=tyler+black',COMC_PLAYER:'https://www.comc.com/Players/Baseball/Tyler_Black/c389004'};
  vm.createContext(ctx);
  for(const name of ['pt130Url','whatnotUrl','comcUrl','Sparkline']) {
    const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}\n',start)+3;
    vm.runInContext(source.slice(start,end),ctx);
  }
  assert.match(decodeURIComponent(ctx.pt130Url(cards[0])),/Kiki Rice/);assert.doesNotMatch(ctx.pt130Url(cards[0]),/tyler/i);
  assert.match(decodeURIComponent(ctx.whatnotUrl(cards[2])),/Nyara Sabally/);assert.match(decodeURIComponent(ctx.comcUrl(cards[0])),/Kiki Rice/);assert.doesNotMatch(ctx.comcUrl(cards[0]),/Tyler_Black/);
  const key=ctx.window.PriceHistoryUtils.cardKey(cards[0]);
  ctx.PRICE_HISTORY[key]=[{price:10,currency:'USD',kind:'asking',date:'2026-11-17'},{price:15,currency:'CAD',kind:'asking',date:'2026-11-18'}];
  assert.equal(ctx.Sparkline({card:cards[0]}),null);
  ctx.PRICE_HISTORY[key][1].currency='USD';ctx.PRICE_HISTORY[key][1].kind='sold';
  assert.equal(ctx.Sparkline({card:cards[0]}),null);
  ctx.PRICE_HISTORY[key][1].kind='asking';
  assert.ok(ctx.Sparkline({card:cards[0]}));
});

test('eBay clipboard lines resolve the ship-to ZIP or postal code for item and postage on both scanners', () => {
  const legacy = legacyFunctions(['parseEbaySearchResults']);
  const title = '2024 Topps Heritage #578 Tyler Black';
  for (const [destination, expected] of [['Deliver to\n73099', 'USD'], ['Shipping to M5V', 'CAD']]) {
    const text = [destination, title, 'Opens in a new window or tab', 'Pre-Owned', '$12.50', 'Buy It Now', '+$2.25 shipping', 'from United States'].join('\n');
    for (const rows of [legacy.parseEbaySearchResults(text), scan.parseListings(text,{source:'eBay',cards:[{subject:'Tyler Black'}]})]) {
      assert.equal(rows.length, 1);
      const [listing] = rows;
      assert.equal(listing.currency, expected);
      assert.equal(listing.shippingCurrency, expected);
      assert.equal(market.scanPrice(listing).amount, 14.75);
    }
  }
});


test('legacy eBay clipboard accepts markerless listings, labeled bids and actual receipts without mixing them', () => {
  const title='2024 Topps Heritage #578 Tyler Black', fixture=[{subject:'Tyler Black'}];
  const f=legacyFunctions(['parseEbaySearchResults','parseEbayClipboard','detectMode'],{
    genericListings:(text,source)=>scan.parseListings(text,{cards:fixture,source})
  });
  for (const marker of ['', ' Opens in a new window or tab']) {
    const [r]=f.parseEbayClipboard('Ship to Canada\n'+title+marker+'\nCurrent bid: C $12.50\n3 bids\n+C $2.25 shipping');
    assert.equal(r.listingType,'auction'); assert.notEqual(r.recordType,'purchase');
    assert.equal(market.scanPrice(r).amount,14.75);
  }
  const [listing]=f.parseEbayClipboard(title+'\nC $12.50\nBuy It Now\n+C $2.25 shipping');
  assert.equal(listing.recordType,'listing'); assert.equal(market.scanPrice(listing).amount,14.75);
  assert.equal(f.detectMode(title+'\nC $12.50\nBuy It Now'),'ebay');
  const [receipt]=f.parseEbayClipboard(title+' Opens in a new window or tab\nOrder number: 00-00000-00001\nItem price: US $12.50\nQuantity: 1');
  assert.equal(receipt.recordType,'purchase'); assert.equal(receipt.orderNum,'00-00000-00001');
  assert.equal(receipt.price,'12.5');
});


test('Tyler Black mode does not depend on custom-card subject metadata; discounted price and free delivery parse',()=>{
  assert.match(source,/var multiSubject = window\.MODE !== "tb";/);
  const f=legacyFunctions(['parseEbaySearchResults']);
  const rows=f.parseEbaySearchResults('Deliver to 73099\n2024 Topps Chrome Update Tyler Black #RA-TB Purple Speckle Ref /299 Opens in a new window or tab\nUS $6.36US $7.95\n+$0.78 delivery\n2024 Topps Heritage #578 Tyler Black Opens in a new window or tab\nUS $1.49\nFree delivery in 2-4 days');
  assert.equal(rows.length,2); assert.equal(rows[0].price,'6.36'); assert.equal(market.scanPrice(rows[0]).amount,7.14); assert.equal(rows[1].shippingNum,0);
});
test('Tyler Black actual catalogue eBay clipboard to exact card ID integration',()=>{
  const W={MODE:'tb',CardCatalog:require('../catalog-utils'),ScanCurrency:currency,TrackerMarket:market,CollectionScanner:scan};
  const raw=JSON.parse(source.split('\n')[1].slice('const RAW_DATA = '.length,-1));
  const cards=require('../catalog-corrections').apply(raw.c.map((c,i)=>({id:i+1,product:raw.p[c[0]],cardNumber:c[1],cardSet:c[2],copies:c[3]})).filter(c=>c.id!==1).concat(require('../catalog-2026')));
  cards.push({id:'custom',product:'2024 Topps Heritage',cardNumber:'578',cardSet:'Proof',subject:'Tyler Black',issueType:'pre_production_proof'});
  const vars=['EBAY_PRODUCTS','EBAY_NOT_TB','EBAY_SPORT_EXCLUDE','PRODUCT_MAP','VARIANT_NORMALIZE'].map(name=>{const start=source.indexOf('  var '+name+' = ');return source.slice(start,source.indexOf(';\n',start)+1);}).join('\n');
  const hidden=source.match(/const TB_HIDDEN_DUPES = new Set\(\[[^\]]+\]\);/)[0];
  const extract=(name,indent='  ')=>{const start=source.indexOf(indent+'function '+name+'(');return source.slice(start,source.indexOf('\n'+indent+'}\n',start)+indent.length+3);};
  const ctx={window:W,cards,multiSubject:false,scanCurrency:'USD',COMC_OVERRIDES:{},scanRoster:{},acceptsSubject:t=>/\btyler\s+black\b/i.test(t),parsedCurrency:p=>currency.infer(p).currency,genericListings:(t,s)=>scan.parseListings(t,{cards:[{subject:'Tyler Black'}],source:s})};
  vm.createContext(ctx);
  vm.runInContext(vars+'\n'+hidden+'\nconst HIDDEN_DUPES=TB_HIDDEN_DUPES;',ctx);
  for(const n of ['cardYear','cardHasAutograph','listingHasAutograph'])vm.runInContext(extract(n,''),ctx);
  for(const n of ['norm','wordsMatch','normVariant','variantAlternatives','parseEbayTitle','acceptsEbayTitle','parseEbaySearchResults','parseEbayClipboard','matchEbayByTitleScan','matchTylerEbay','matchToCards','comcKey','pinKey'])vm.runInContext(extract(n),ctx);
  const fixtures=[["2026 Topps Update #US138 Tyler Black Gold #/50","0.99","+$3.00 delivery",null],["Tyler Black - 2024 Bowman Chrome Refractor /499 #63 Rookie (RC) FREE SHIPPING!!","2.95","Free delivery",671],["2024 Panini Three And Two Baseball Tyler Black Patch Auto /10","10.00","+$5.63 delivery",null],["2021 BOWMAN CHROME DRAFT TYLER BLACK #CDA-TB 1st RC AUTO MILWAUKEE BREWERS","11.99","+$1.50 delivery",11],["2024 Topps Heritage #578 Tyler Black RC Milwaukee Brewers","1.49","Free delivery in 2-4 days",1215],["2024 Topps Chrome Update Auto Tyler Black #RA-TB Purple Speckle Ref /299 AU, RC","6.36$7.95","+$0.78 delivery",1089],["Topps 2022 Bowman Sterling Prospect Autographs Tyler Black #PA-TB Auto (RC)","4.99","+$1.36 delivery",464],["2021 Bowman Draft Chrome Tyler Black Auto 1st Bowman CDA-TB Milwaukee Brewers","13.49$14.99","+$1.36 delivery",11],["2026 Topps Update Series Tyler Black #US138 Black Sandglitter 10/10 Brewers SP","30.00","+$6.65 delivery",2036],["2022 Topps Bowman Chrome TYLER BLACK Mega Box Mojo Auto #BMA-TB","5.09$5.99","+$1.49 delivery",434],["2025 Topps Pristine - Autographs Tyler Black #PA-TB (AU)","5.00","+$1.36 delivery",1423],["Tyler Black 2025 Bowman Blue Auto #PRV-TB /150","9.00","Free delivery",1394],["2023 Donruss Tyler Black Blue Milwaukee Brewers","1.59","Free delivery",null],["TYLER BLACK - 2024 Topps Stadium Club - #177 - Red Foil - RC Brewers","0.99","+$1.99 delivery",1025],["2024 Stadium Club #177 Tyler Black Chrome Refractor","3.99","Free delivery",1014]];
  const paste='Deliver to 73099\n'+fixtures.map(([title,price,ship])=>title+' Opens in a new window or tab\nPre-Owned\n$'+price+'\nBuy It Now\n'+ship+'\nLocated in United States').join('\n');
  const rows=ctx.parseEbayClipboard(paste);
  assert.equal(rows.length,fixtures.length);
  rows.forEach((p,i)=>{assert.equal(p.rawSet,fixtures[i][0]);const result=ctx.matchToCards(p),expected=fixtures[i][3];if(expected==null)assert.ok(!result||result.score<90,p.rawSet);else{assert.equal(result?.card.id,expected,p.rawSet);assert.ok(result.score>=90,p.rawSet);}assert.equal(p.price,String(Number(fixtures[i][1].split('$')[0])));});
  for(const title of ['2024 Topps Chrome Update Tyler Black Black Refractor /10','2024 Topps Chrome Update Tyler Black #USC174 Black Refractor /999','2024 Topps Chrome Update Tyler Black #USC174 Black Refractor /1']){const m=ctx.matchToCards(ctx.parseEbayTitle(title));assert.ok(!m||m.score<90,title);}
  assert.equal(ctx.matchToCards(ctx.parseEbayTitle('2024 Topps Chrome Update Tyler Black #USC174 Black Refractor /10')).card.id,1098);
});

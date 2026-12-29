// Isolated test only. Public GET requests to the tracker, local mock storage, no session or inventory access.
const fs=require("node:fs"),chromium=require("@sparticuz/chromium"),pw=require("playwright-core"),babel=require("@babel/standalone");
const origin="https://tyler-black-tracker.vercel.app";
const src=fs.readFileSync("tracker.jsx","utf8");
const part=(a,b)=>{let i=src.indexOf(a),j=src.indexOf(b,i);if(i<0||j<i)throw Error(a);return src.slice(i,j);};
const panelSrc=[
  "const { useState, useEffect, useMemo, useCallback, useRef } = React;",
  part("const RAW_DATA =", "var TCDB_PLAYER"),
  part("let TB_ALL_CARDS", "// Every collection uses"),
  part("const TB_HIDDEN_DUPES", "let HIDDEN_DUPES"),
  "const HIDDEN_DUPES=TB_HIDDEN_DUPES;",
  "const CARD_BY_ID=Object.fromEntries(ALL_CARDS.map(c=>[c.id,c]));",
  part("function COMCScannerPanel","\n}\n")+'\n}',part('function tcdbUrl(card)','let TB_ALL_CARDS'),
  part('function proofTitlePrefix(','function catalogBadge('),part("function collectionCardState(","// COLOR_PALETTE"),
  part('function cardYear(card)','// getCardQty'),part('function cardHasAutograph(card)','function CatalogScopeSelect'),
  part('function globalPriceKey(card)','function Sparkline('),part("var SSP_TAGS =", "var TCDB_LINKS"),
  'const tbk=s=>s,isSportMode=()=>false,loadPriceHistory=()=>({}),loadEbayBlocked=()=>({}),loadEbayBids=()=>({}),loadTargets=()=>({}),loadCustomCards=()=>[],savePriceHistory=()=>{};',
  'let COMC_OVERRIDES={},PRICE_HISTORY={},EBAY_BLOCKED={},TCDB_LINKS={},TCDB_USER_FIXES={},AMBIGUOUS_PRICE_KEYS=new Set(),AMBIGUOUS_CARD_IDS=new Set();',
  'const props={cards:ALL_CARDS,statuses:{},cardDetails:{},onStateChange:s=>window.snap=s};ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(COMCScannerPanel,props));'
].join('\n');
const app=babel.transform(panelSrc,{presets:["react"]}).code;
(async()=>{
  const bins="node_modules/@sparticuz/chromium/bin/";
  const library=fs.readdirSync(bins).find(x=>x.startsWith("al2023"));
  if(library){
    const data=require("zlib").brotliDecompressSync(fs.readFileSync(bins+library));
    require("child_process").execFileSync("tar",["-xf","-","-C","/tmp"],{input:data});
    process.env.LD_LIBRARY_PATH="/tmp/al2023/lib:/tmp/al2023/lib64:/tmp/lib:/tmp/lib64:"+(process.env.LD_LIBRARY_PATH||"");
  }
  const b=await pw.chromium.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
  try{
    const page=await b.newPage();
    const testUrl=origin+"/local-scanner-test";
    page.on("pageerror",e=>console.log("React error",e.message.slice(0,140)));
    page.on("response",r=>{if(/ocr-v1|ebay-photos/.test(r.url()))console.log("Service",r.status(),r.url().split("?")[0])});
    await page.route("**/*",async route=>{
      const req=route.request(),url=req.url();
      if(url===testUrl)return route.fulfill({status:200,contentType:"text/html",body:'<html><body><main id="root"></main></body></html>'});
      if(req.method()!=="GET"||!url.startsWith(origin+"/"))return route.abort();
      return route.continue();
    });
    await page.goto(testUrl);
    await page.evaluate(()=>{window.MODE="tb";window.storage={set:()=>{}};});
    for(const p of ["react/umd/react.production.min.js","react-dom/umd/react-dom.production.min.js"])
      await page.addScriptTag({path:"node_modules/"+p});
    for(const file of ["catalog-utils.js","scan-currency.js","market-utils.js","scanner-utils.js","price-history-utils.js","media-utils.js","copy-utils.js","catalog-2026.js","catalog-corrections.js","photo-evidence.js","photo-front.js","scanner-photos.js"]){
      await page.addScriptTag({url:origin+"/"+file});
    }
    await page.addScriptTag({content:app});
    const tests=[
      ["257919124850","hAgAAeSwAYJrMJ5a","US144","2024 Topps Update Orange Crackle Foilboard /299 Tyler Black Brewers"],
      ["197633367633","cpIAAeSw~UlopioN","US150","2024 Topps Update Tyler Black Green Crackle Foilboard /499 RC Brewers"],
      ["167675984979","AIwAAeSwtdhohjub","USC124","2024 Topps Chrome Update Tyler Black Milwaukee Brewers Prism Refractor"],
      ["237264555729","H6UAAeSwxbBrKUcR","USC174","2024 Topps Chrome Update Blue RayWave Refractor /150 Tyler Black Rookie RC"],
      ["257909081336","DpcAAeSwtRZrKUgT","USC174","2024 Topps Chrome Update Blue RayWave Refractor 17/150 Tyler Black Rookie RC 9su"],
      ["277719713080","Pu4AAeSwTLlpjRdR","US144","2024 Topps Update Series - Tyler Black Orange Crackle Foilboard /299 Brewers !!!"],
      ["","","","2024 Topps Chrome Update Tyler Black Prism Refractor Milwaukee RC"],
      ["","","US150","2024 Topps Update Tyler Black #US150 Gold 12/2024"],
      ["366867189564","xNsAAeSwP-hqr-VP","","2024 Topps Update Tyler Black Green Crackle Foilboard /499 Brewers Test B"]
    ];
    await page.locator("textarea").first().waitFor({timeout:6000});
    await page.locator("textarea").first().evaluate((el,tests)=>{
      const clip=new DataTransfer();
      clip.setData("text/plain",tests.map(([id,key,num,title])=>title+" Opens in a new window or tab\nPre-Owned\nC $4.25\nBuy It Now\n+C $1.25 delivery\nLocated in Canada").join("\n"));
      clip.setData("text/html",tests.map(([id,k,num,t],i)=>{
        if(!id)return '<div>'+t+'</div>';
        const cls=i%2?"s-item":"s-card",href='https://www.ebay.ca/itm/'+id+'?tracking=test';
        const img='<img alt="'+(i===1?'':t)+'" src="https://i.ebayimg.com/'+(i===0?'thumbs/':'')+'images/g/'+k+'/s-l225.webp">';
        const second=i===8?'<img alt="back" src="https://i.ebayimg.com/images/g/icIAAeSwpttrMB9Z/s-l500.webp">':'';
        const anchors='<a href="'+href+'">'+img+second+'</a><a href="'+href+'"><span class="'+cls+'__title">'+t+'</span></a>';
        return i===1?anchors:'<li class="'+cls+'">'+anchors+'</li>';
      }).join(""));
      el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:clip,bubbles:true,cancelable:true}));
    },tests);
    console.log("CLIPBOARD KEYS",await page.locator("textarea").first().evaluate(el=>(el.value.match(/i.ebayimg.com/g)||[]).length));
    await page.getByRole("button",{name:"Scan",exact:true}).first().click({timeout:5000});
    await page.waitForFunction(()=>window.snap?.parsed?.length>0,undefined,{timeout:5000});
    await page.waitForFunction(()=>window.snap?.parsed?.every(r=>r.match?.score>=90||r.photoStatus),undefined,{timeout:75000}).catch(()=>{});
    const out=await page.evaluate(tests=>window.snap.parsed.map((r,i)=>[i,tests[i][2],r.match?.score===100?r.match.card.cardNumber:"",r.match?.photo?.reason||r.photoStatus||"title",r.parsed.totalPrice]),tests);
    console.log("E2E-A",JSON.stringify(out.slice(0,4)));
    console.log("E2E-B",JSON.stringify(out.slice(4)));
    console.log("E2E-RESULT",out.length===tests.length && out.every(x=>x[1]===x[2] && x[4]==="5.50") && out[8][3]==="Photo inconclusive"?"PASS":"CHECK");
    console.log("E2E-END",await page.locator("body").innerText().then(t=>t.match(/Unmatched \(\d+\)/)?.[0]),"extra clicks",await page.getByRole("button",{name:/use.*photo/i}).count());
  } finally {await b.close();}
})().catch(e=>{console.error(e);process.exit(1)});

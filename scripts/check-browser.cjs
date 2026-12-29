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
    for(const file of ["catalog-utils.js","scan-currency.js","market-utils.js","scanner-utils.js","price-history-utils.js","media-utils.js","copy-utils.js","catalog-2026.js","catalog-corrections.js"]){
      await page.addScriptTag({url:origin+"/"+file});
    }
    await page.evaluate(()=>{window.TB_LISTING_PHOTOS=[]; if(window.TBScannerPhotos)throw Error("photos enabled");});
    await page.addScriptTag({content:app});
    const tests=[
      ["2024 Topps Update Series - Tyler Black #US144",1299],
      ["2026 Topps Update Series - Tyler Black #US138 Silver Crackle Foilboard",2012],
      ["2024 Topps Update Tyler Black #US150 Gold 15/2,024",1329],
      ["Tyler Black 2024 US-144 Green Crackle Foil /499",1335],
      ["2024 Topps Chrome Update #USC-124 Tyler Black Refr. RC",1170],
      ["2021 Bowman Chrome Draft Tyler Black #BDC-200 Refr.",45],
      ["2024 Topps Chrome Update Tyler Black # USC 174 Blue Ray Wave /150",1102],
      ["2024 Topps Update #T89CU-91 Silver Pack Tyler Black Gold Mojo /50",1306],
      ["2022 Topps Pro Debut Tyler Black #PD-180 Gold Autographed 7/50",493],
      ["2022 Topps Pro Debut Tyler Black #PD-180 Gold 7/50",507],
      ["2024 Topps Update Tyler Black Green Crackle /499",null],
      ["2024 Topps Chrome Update Tyler Black Blue RayWave /150",null],
      ["2024 Topps Update Tyler Black #US144 Green Crackle Foil /299",null]
    ];
    for(const [index,suffix] of [""," C $6.25 +C $1.25 delivery","\nC $6.25\nBuy It Now\n+C $1.25 shipping"].entries()){
      const box=page.locator("textarea").first();
      await box.fill(tests.map(([text])=>text+suffix).join("\n"),{timeout:5000});
      await page.getByRole("button",{name:"Scan",exact:true}).first().click({timeout:5000});
      await page.waitForFunction(()=>window.snap?.parsed?.length>0,undefined,{timeout:6000});
      const [mode,results]=await page.evaluate(()=>[window.snap.mode,window.snap.parsed.map(row=>[
        row.match?.score>=90?row.match.card.id:null,row.parsed.totalPrice,!!(row.match?.photo||row.match?.override)])]);
      console.log("TEXT-ONLY",index,mode,JSON.stringify(results));
      if(mode!=="ebay" || results.length!==tests.length || results.some(([id,price,other],i)=>tests[i][1]!==id || index && price!=="7.50" || other))throw Error("Mismatch");
      if(index<2){
        await page.getByRole("button",{name:index===0?"Edit Input":"Clear",exact:true}).first().click({timeout:5000});
        if(index===0)await page.getByRole("button",{name:"eBay",exact:true}).first().click({timeout:5000});
      }
    }
    console.log("TEXT-ONLY PASS");
  } finally {await b.close();}
})().catch(e=>{console.error(e);process.exit(1)});

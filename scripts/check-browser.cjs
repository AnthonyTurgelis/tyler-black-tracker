const fs=require("node:fs"),http=require("node:http"),chromium=require("@sparticuz/chromium"),pw=require("playwright-core"),handler=require("../api/ebay-photos.js");
const src=fs.readFileSync("tracker.jsx","utf8");
const extract=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
const clipboard='var multiSubject=false;window.CollectionScanner={receiptPipe:()=>false};'+extract('function ebayClipboardText(','function parseEbayClipboard(');
const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,"http://localhost");
  if(u.pathname==="/"){res.setHeader("Content-Type","text/html");res.end('<script src="/photo-front.js"></script><script src="/photo-evidence.js"></script><script src="/scanner-photos.js"></script>');return}
  if(u.pathname==="/api/ebay-photos"){
    req.query=Object.fromEntries(u.searchParams);res.status=n=>{res.statusCode=n;return res;};res.send=res.end.bind(res);res.json=o=>res.end(JSON.stringify(o));return handler(req,res);
  }
  if(!/^\/(?:ocr-v1\/)?[\w.-]+\.(js|gz)$/.test(u.pathname)){res.writeHead(404);res.end();return}
  res.setHeader("Content-Type",u.pathname.endsWith(".js")?"application/javascript":"application/octet-stream");
  fs.createReadStream("."+u.pathname).on("error",()=>res.end()).pipe(res);
});
(async()=>{
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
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
    page.on("console",m=>console.log("Web",m.text().slice(0,140)));
    page.on("pageerror",e=>console.log("Web error",e.message));
    page.on("response",r=>console.log("GET",r.status(),r.url()));
    await page.goto("http://127.0.0.1:"+server.address().port);
    await page.addScriptTag({content:clipboard});
    const result=await page.evaluate(async()=>{
      const cards=["US144","US150","USC124","USC174"].map((cardNumber,id)=>({cardNumber,id,product:id<2?"2024 Topps Update":"2024 Topps Chrome Update",cardSet:"Base",copies:""}));
      const examples=[["DpcAAeSwtRZrKUgT",3],["icIAAeSwpttrMB9Z",1],["Pu4AAeSwTLlpjRdR",0],["tjEAAOSw~fBnNVQ9",2],["3t4AAeSwNsBrMB92",1],["pJcAAOSwIbVnNVQ9",2]];
      const rows=examples.map(([k,id],i)=>{
        const title=cards[id].product+" Tyler Black Rookie RC "+String.fromCharCode(65+i);
        const html='<li class="s-card"><div class="s-card__image"><img alt="'+title+'" src="https://i.ebayimg.com/images/g/'+k+'/s-l225.webp"></div><span class="s-card__title">'+title+'</span></li>';
        const currencyText=ebayClipboardText(title+"\nC $2.50\nBuy It Now",html);
        if(!currencyText.includes(k))throw Error("Lost clipboard image");
        return {parsed:{rawSet:title,currencyText,source:"eBay",recordType:"listing",year:"2024",matchOptions:id<2?[0,1]:[2,3]}};
      });
      const out=[];
      await window.TBScannerPhotos.scan({rows,cards,matchTitle:t=>({card:cards.find(c=>t.endsWith("#"+c.cardNumber)),score:100}),onResult:(i,row)=>{out.push([i,row.match?.card?.id===examples[i][1],row.match?.photo?.reason||row.photoStatus]);}});
      return out;
    });
    console.log("BROWSER SMOKE",JSON.stringify(result));
  } finally {await b.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});

// Read only public eBay listing photos. A result is a scan-row replacement,
// never a learned title rule, inventory change, or market-price observation.
(function(root){
  "use strict";
  const evidence=root ? root.TBPhotoEvidence : require("./photo-evidence.js");
  const frontMatcher=root ? root.TBFront : require("./photo-front.js");
  const keyOK=k=>typeof k==="string" && /^[\w~-]{8,80}$/.test(k);
  const imageURL=k=>"https://i.ebayimg.com/images/g/"+k+"/s-l1200.jpg";
  const itemOK=s=>/^\d{9,15}$/.test(s||"");
  const endpoint="/api/ebay-photos?";
  const unique=xs=>Array.from(new Set(xs));
  function keys(text){
    return unique(Array.from(String(text||"").matchAll(/(?:^|\s)https:\/\/i\.ebayimg\.com\/(?:thumbs\/)?images\/g\/([\w~-]{8,80})\/s-l\d+\.(?:jpg|jpeg|webp|png|avif)(?=$|[\s?#])/gi),m=>m[1]));
  }
  function eligible(row,blocked){
    const p=row?.parsed,m=row?.match;
    return !!p && p.source==="eBay" && p.recordType==="listing" && p.kind!=="purchase" &&
      !p.needsSourceReview && !p.conflictingItemIds && !blocked?.[(p.rawSet||"").trim()] &&
      /\btyler\s+black\b/i.test(p.rawSet) && !m?.override && !(m?.score>=90 && !m.variantMismatch);
  }
  function pending(rows,blocked){
    if(rows.some(r=>r.parsed?.recordType==="purchase" || r.parsed?.kind==="purchase"))return [];
    return rows.map((r,i)=>eligible(r,blocked)?i:-1).filter(i=>i>=0);
  }
  function timeout(promise,ms,signal){
    return new Promise((resolve,reject)=>{
      const fail=()=>reject(new Error("Photo check stopped"));
      const timer=setTimeout(fail,ms);
      if(signal?.aborted)fail();
      signal?.addEventListener("abort",fail,{once:true});
      Promise.resolve(promise).then(resolve,reject).finally(()=>{
        clearTimeout(timer);signal?.removeEventListener("abort",fail);
      });
    });
  }
  async function request(path,signal){
    const controller=new AbortController(),abort=()=>controller.abort();
    if(signal?.aborted)throw Error("Cancelled");
    signal?.addEventListener("abort",abort,{once:true});
    const timer=setTimeout(abort,12000);
    try{
      const res=await fetch(endpoint+path,{signal:controller.signal,credentials:"omit",referrerPolicy:"no-referrer"});
      if(!res.ok)throw Error("Photo unavailable");
      return await (path.startsWith("image=")?res.blob():res.json());
    }finally{clearTimeout(timer);signal?.removeEventListener("abort",abort);}
  }
  async function image(key,signal){
    if(!keyOK(key))throw Error("Bad photo key");
    const blob=await request("image="+encodeURIComponent(key),signal);
    if(typeof createImageBitmap==="function")return createImageBitmap(blob);
    const url=URL.createObjectURL(blob);
    try{const img=new Image();img.src=url;await img.decode();return img;}
    finally{URL.revokeObjectURL(url);}
  }
  let library;
  async function worker(){
    const base=location.origin+"/ocr-v1";
    if(!root.Tesseract){
      if(!library) library=new Promise((ok,fail)=>{
        const script=document.createElement("script");
        script.onload=ok;script.onerror=()=>{library=null;fail(Error("OCR unavailable"));};
        script.src=base+"/tesseract.min.js";document.head.appendChild(script);
      });
      await library;
    }
    const w=await root.Tesseract.createWorker("eng",1,{
      workerPath:base+"/worker.min.js",corePath:base,langPath:base,
      workerBlobURL:false,cacheMethod:"none",errorHandler:()=>{}
    });
    try{await w.setParameters({tessedit_pageseg_mode:"11",user_defined_dpi:"200"});return w;}
    catch(e){await w.terminate();throw e;}
  }
  function canvas(width,height){
    const c=document.createElement("canvas");c.width=width;c.height=height;return c;
  }
  function extract(data,url){
    const lines=(data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines));
    const words=lines.flatMap((line,index)=>line.words.map(w=>({
      text:w.text.normalize("NFKC").toUpperCase().replace(/[‐‑‒–—]/g,"-").replace(/^[^A-Z0-9#]+|[^A-Z0-9]+$/g,""),
      confidence:w.confidence,line:index
    })));
    const out=[];
    // Keep contradictions before reducing OCR to identifiers. A proof or
    // reprint may carry the very same printed number as the ordinary card.
    const forbidden=/\b(?:proofs?|reprints?|replica|custom|digital|facsimile|pre[ -]?production|prototype|printing plates?|(?:super|foil)[ -]?fractors?|(?:1|ONE)\s*(?:\/|OF)\s*(?:1|ONE))\b/i;
    const phrase=words.map(w=>w.confidence>=65?w.text:"").join(" ").match(forbidden);
    if(phrase)out.push({url,text:phrase[0],confidence:65,conflict:true});
    const identifier=/^#?(?:[A-Z0-9]{1,6}-[A-Z0-9]{1,6}|[A-Z]{1,6}\d{1,5}[A-Z]?)$/;
    const header=/^(?:TYLER|BLACK|MILWAUKEE|BREWERS|TOPPS|BOWMAN|CHROME|UPDATE|SERIES|REFRACTOR|BASEBALL|ROOKIE|DEBUT|CARD|THIRD|BASEMAN|FIRST|SECOND|MLB|RECORD|LEAGUE|BATTING|MAJOR|MINOR|AUTOGRAPH|CERTIFIED)$/;
    for(let i=0;i<words.length;i++){
      const {text,confidence}=words[i], next=words[i+1];
      if(!(confidence>=65) || /^#?\d{1,2}-(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)/.test(text))continue;
      if(text==="TYLER" && next?.confidence>=80 && /^[A-Z]{3,}$/.test(next.text))
        out.push({url,text:"TYLER "+next.text,confidence:Math.min(confidence,next.confidence)});
      // Preserve a different printed name beside the code. Don't interpret
      // arbitrary pairs in the biography or statistics as player names.
      if(confidence>=80 && next?.confidence>=80 && next.line===words[i].line &&
         /^[A-Z]{3,}$/.test(text) && /^[A-Z]{3,}$/.test(next.text) && !header.test(text) && !header.test(next.text) &&
         [words[i-1],words[i+2]].some(w=>w && w.confidence>=65 && identifier.test(w.text)))
        out.push({url,text:text+" "+next.text,confidence:Math.min(confidence,next.confidence),conflict:true});
      // Do not pass batting lines, jersey numbers or other isolated digits.
      if(identifier.test(text) ||
         /^#\d{1,4}$/.test(text) || confidence>=85 && /^\d{1,4}\/\d{1,4}$/.test(text))
        out.push({url,text,confidence});
    }
    return out;
  }
  async function readPhoto(img,w,url,makeCanvas=canvas,signal,needRun=false){
    const found=[];
    // The card back can be landscape inside a portrait listing photo.
    const rotations=img.width<img.height?[0,-1,1]:[0];
    for(const rot of rotations){
      if(signal?.aborted)break;
      const width=1400,height=Math.round(width*(rot?img.width/img.height:img.height/img.width));
      // Some products put the serial at the bottom or across the centre.
      // Inspect the whole face if a run could disambiguate the checklist.
      const c=makeCanvas(width,needRun ? Math.min(2480,height) : Math.min(780,Math.round(height*.43))),ctx=c.getContext("2d");
      ctx.translate(width/2,height/2);ctx.rotate(rot*Math.PI/2);
      const ww=rot?height:width,hh=rot?width:height;ctx.drawImage(img,-ww/2,-hh/2,ww,hh);
      const {data}=await timeout(w.recognize(c.toBuffer?c.toBuffer("image/png"):c,{},{blocks:true,text:true}),12000,signal);
      const seen=extract(data,url);
      // Upside-down text can produce spurious codes. Prefer the orientation
      // in which the player's full name and a printed identifier are legible.
      if(seen.some(o=>o.text==="TYLER BLACK") && seen.some(o=>needRun?o.text.includes("/"): /\d/.test(o.text)))
        return [...found.filter(o=>o.conflict),...seen];
      found.push(...seen);
    }
    return found;
  }

  // Compare recurring artwork only when a title isolates two checklist
  // numbers within the same product, year, finish and print run.
  function referencePair(p,cards,photos){
    if(p.cardNo || p.cardNoClean || p.matchOptions?.length!==2)return null;
    const pair=cards.filter(c=>p.matchOptions.includes(c.id));
    if(pair.length!==2)return null;
    const [a,b]=pair;
    if(!a.cardNumber || !b.cardNumber || a.cardNumber===b.cardNumber ||
       a.product!==b.product || a.cardSet!==b.cardSet || a.copies!==b.copies)return null;
    const refs=pair.map(c=>{
      const ref=/^2024 Topps (Chrome )?Update$/.test(c.product) && frontMatcher?.reference(c.cardNumber);
      if(ref)return {ref,number:c.cardNumber};
      const key=(photos?.(c.id)||[]).filter(x=>x.side==="front").flatMap(x=>keys(x.url))[0];
      return {key,number:c.cardNumber};
    });
    if(refs.every(r=>r.ref))return refs;
    return refs.every(r=>keyOK(r.key)) && refs[0].key!==refs[1].key ? refs : null;
  }
  function apply(row,result){
    if(!result?.card)return {...row,photoStatus:result?.status||"Photo unavailable"};
    const parsed={...row.parsed,photoByOffer:true,cardNo:result.number,
      cardNoClean:String(result.number).replace(/\.\d+$/,""),serial:result.serial||row.parsed.serial,
      printRun:result.run||row.parsed.printRun};
    delete parsed.matchReview;delete parsed.matchOptions;
    return {raw:row.raw,parsed,match:{card:result.card,score:100,
      photo:{url:result.url,item:result.item,reason:result.reason}}};
  }

  async function scan({rows,cards,blocked,matchTitle,photos,signal,onResult,lookup=request,
                       load=image,createWorker=worker,read=readPhoto,makeCanvas=canvas,
                       compare=frontMatcher?.compare}){
    const queue=pending(rows,blocked);
    const refs=new Map(), readings=new Map(), titles=new Map();
    for(const row of rows){
      const t=row.parsed?.rawSet?.toLowerCase();
      titles.set(t,(titles.get(t)||0)+1);
    }
    const reference=k=>{
      if(!refs.has(k))refs.set(k,load(k,signal).catch(()=>null));
      return refs.get(k);
    };
    let engine,disabled=false;
    const stop=()=>{const w=engine;engine=null;w?.terminate();};
    signal?.addEventListener("abort",stop,{once:true});
    async function observe(key,img,needRun){
      const cacheKey=key+(needRun?":run":"");
      if(readings.has(cacheKey))return readings.get(cacheKey);
      if(signal?.aborted || disabled)return [];
      try{
        if(!engine){
          const opening=createWorker();
          try{engine=await timeout(opening,35000,signal);}
          catch(e){Promise.resolve(opening).then(w=>w.terminate()).catch(()=>{});throw e;}
        }
        const obs=await read(img,engine,imageURL(key),makeCanvas,signal,needRun);
        readings.set(cacheKey,obs);
        return obs;
      }catch(e){stop();disabled=true;return [];}
    }
    async function locate(p){
      const id=String(p.itemId||p.sourceItemId||""),paste=keys(p.currencyText);
      const title=p.rawSet.trim();
      const query=!id && !paste.length && titles.get(p.rawSet.toLowerCase())===1 &&
        title.length>=15 && title.length<=120 && /\b20[12]\d\b/.test(title) &&
        !/[<>@\u0000-\u001f]|:\/\/|\b(?:order|receipt|ship to|phone|email)\b/i.test(title);
      let remote;
      if(itemOK(id) && paste.length<2 || query){
        try{
          const r=await lookup(id?"id="+id:"q="+encodeURIComponent(title),signal);
          const q=r.quote;
          const sameListing=id ? String(r.id)===id :
            q && p.kind==="asking" && p.price && p.shippingNum!=null && !p.currencyEvidence?.needsReview &&
            q.currency!=="UNKNOWN" && q.currency===p.currency && (!q.postage || p.shippingCurrency===q.currency) &&
            q.price===Number(p.price) && q.postage===Number(p.shippingNum);
          if(itemOK(r.id) && sameListing && Array.isArray(r.keys))remote=r;
        }catch(e){/* Copied photos still work when eBay withholds the gallery. */}
      }
      return {item:id||remote?.id||"",list:unique([...paste,...(remote?.keys||[]).filter(keyOK)]).slice(0,4)};
    }
    async function check(p,{item,list}){
      const observed=[];
      let loaded=0,front,frontUrl;
      const refs=compare && referencePair(p,cards,photos);
      const needRun=!p.printRun && (p.cardNo || p.matchOptions?.length>1) &&
        new Set(cards.filter(c=>p.matchOptions?.includes(c.id)).map(c=>c.copies)).size>1;
      // Read gallery backs first. Check all supplied views for conflicting evidence.
      for(const k of [...list.slice(1),...list.slice(0,1)]){
        if(signal?.aborted)break;
        const img=await load(k,signal).catch(()=>null);
        if(!img)continue;
        try{
          loaded++;
          if(k===list[0] && refs){
            const [a,b]=await Promise.all(refs.map(r=>r.ref || reference(r.key)));
            if(a && b){
              const index=compare(img,a,b,makeCanvas);
              if(index===0 || index===1){front=refs[index].number;frontUrl=imageURL(k);}
            }
          }
          // The pose only supplies a missing number. If another view is
          // available its independent printed evidence must also agree.
          if(!front || k!==list[0])observed.push(...await observe(k,img,needRun));
        }finally{img.close?.();}
      }
      // An isolated OCR code cannot identify the subject. Require the name
      // on the same view or a separately recognized front. Still pass all
      // observations to the resolver so a conflicting back vetoes the front.
      const named=new Set(observed.filter(o=>o.url && o.confidence>=65 && /\bTYLER\s+BLACK\b/i.test(o.text)).map(o=>o.url));
      const verified=front ? observed : observed.filter(o=>named.has(o.url));
      const result=!observed.some(o=>o.conflict) && evidence.resolve(p,cards,verified,matchTitle,front);
      if(result && verified.length!==observed.length && evidence.resolve(p,cards,observed,matchTitle,front)?.card.id!==result.card.id)
        return {status:"Photo inconclusive"};
      if(result){
        const from=observed.find(o=>o.text.replace(/\W/g,"").includes(result.number.replace(/\W/g,""))) ||
          observed.find(o=>o.text.includes("/"));
        return {...result,url:from?.url||frontUrl||observed[0]?.url,item};
      }
      return {status:!loaded?"Photo unavailable":disabled && !observed.length?"Photo unreadable":"Photo inconclusive"};
    }
    try{
      // Two concurrent lookups at most, and only one OCR worker per scan.
      const work=i=>locate(rows[i].parsed).catch(()=>({list:[]}));
      let next=queue.length && !signal?.aborted ? work(queue[0]) : null;
      for(let at=0;at<queue.length && !signal?.aborted;at++){
        const index=queue[at],located=await next;
        if(signal?.aborted)break;
        next=at+1<queue.length ? work(queue[at+1]) : null;
        let result;
        try{result=await check(rows[index].parsed,located);}
        catch(e){result={status:"Photo unavailable"};}
        if(!signal?.aborted)onResult(index,apply(rows[index],result));
      }
    }finally{
      signal?.removeEventListener("abort",stop);stop();
      for(const task of refs.values())task.then(img=>img?.close?.());
    }
  }
  const api={scan,pending,readPhoto,extract,keys,referencePair};
  if(typeof module!=="undefined" && module.exports)module.exports=api;
  if(root)root.TBScannerPhotos=api;
})(typeof window!=="undefined"?window:null);

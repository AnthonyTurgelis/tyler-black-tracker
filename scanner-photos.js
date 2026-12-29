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
  const reviewed=root ? root.TBReviewedPhotos||[] : require("./reviewed-photos.js");
  const byPhoto=new Map(),byItem=new Map(),byTitle=new Map();
  const normalize=t=>String(t||"").normalize("NFKC").replace(/[‐‑‒–—]/g,"-").replace(/\s+/g," ").trim().toLowerCase();
  for(const record of reviewed){
    const [id,key,title]=record;
    byPhoto.set(key,record);byItem.set(id,record);
    const caption=normalize(title);
    if(!byTitle.has(caption))byTitle.set(caption,[]);
    byTitle.get(caption).push(record);
  }
  function hold(row,status){
    const parsed={...row.parsed,matchReview:status,photoByOffer:true};
    delete parsed.matchOptions;
    return {...row,parsed,match:null,photoStatus:status,photoChecked:true};
  }
  // A reviewed photo is independent of a seller's description. Never carry
  // its assignment to a second listing with the same caption. A replaced
  // image invalidates the review. An unlinked conflicting quote can only
  // prevent a match, never establish one.
  function reviewedRows(rows,cards,blocked){
    if(rows.some(r=>r.parsed?.recordType==="purchase" || r.parsed?.kind==="purchase"))return rows;
    return rows.map(row=>{
      const p=row.parsed,m=row.match;
      if(!p || p.source!=="eBay" || p.recordType!=="listing" || m?.override || m?.photo ||
         p.needsSourceReview || p.conflictingItemIds || blocked?.[p.rawSet?.trim()])return row;
      const item=String(p.itemId||p.sourceItemId||""), list=keys(p.currencyText),title=normalize(p.rawSet);
      const rec=list.length?byPhoto.get(list[0]):item?byItem.get(item):null;
      if(!rec){
        if(!item && !list.length && m?.score>=90 && p.price && byTitle.get(title)?.some(r=>
          r[3]===m.card.id && r[4]!==r[3] && r[5].some(q=>q[0]===p.currency && q[1]===Math.round(Number(p.price)*100) &&
          q[2]===(p.shippingNum==null?null:Math.round(p.shippingNum*100)) && q[3]===p.listingType)))
          return hold(row,"Listing photo conflicts with title");
        return row;
      }
      const [id,key,caption,prior,target,quotes,review]=rec;
      if((item && item!==id) || normalize(caption)!==title || (m?.score>=90 && m.card.id!==prior && m.card.id!==target))return row;
      const c=target && cards.find(c=>c.id===target);
      // Private additions can be edited or removed. Require the exact public
      // checklist identity observed during review, not just the numeric ID.
      const bound=c && review?.ref && [c.product,c.cardNumber,c.cardSet,String(c.copies||"")].every((v,i)=>v===review.ref[i]);
      const changed=review && !bound;
      const photoMatches=list.length===1 && list[0]===key;
      const special=c && (c.isCustom || +c.copies===1);
      const correctedRun=bound && photoMatches && review.listedRun && String(p.printRun)===review.listedRun;
      // A photographed manufacturer label may identify an existing
      // provisional proof. The catalogue verification flag stays untouched.
      const proofLabel=bound && review.unsignedProof && photoMatches && item===id &&
        c.isCustom && c.signature==="unsigned" && +c.copies===1 && /proof/i.test(c.cardSet);
      if(!c || c.archived || c.isTestCard || c.checklistAliasOf || c.unresolvedPlate || changed ||
        (special && (!bound || !photoMatches)) || (c.verification==="unverified" && !proofLabel) || (p.conflictingRuns && !(correctedRun && review.multiple && item===id)) || p.conflictingYears ||
        (p.printRun && +p.printRun!==+c.copies && !correctedRun && !(bound && !c.copies && photoMatches)))
        return hold(row,"Listing photo conflicts with title");
      const result=apply(row,{card:c,number:c.cardNumber,run:String(c.copies||""),url:imageURL(key),item:id,reason:"Verified listing photo #"+c.cardNumber});
      if(bound){
        result.parsed.signedBase=!!review.signed;
        result.parsed.isAuto=!!review.signed || c.signature==="signed" || c.isAuto==="Yes";
        if(proofLabel)result.match.photo.reason="Photographed proof label · provisional catalogue entry";
        if(review.multiple)result.parsed.conflictingRuns=false;
        if(review.serial!=null)result.parsed.serial=review.serial;
        else if(correctedRun)result.parsed.serial="";
        if(!c.copies && p.printRun)result.parsed.printRun="";
      }
      return result;
    });
  }

  // Check explicit numbers as well as missing ones. A pose contradiction can
  // suspend a result but cannot establish a different finish, variation or run.
  function verifyFront(row){
    const p=row.parsed,m=row.match,c=m?.card;
    return m?.score>=90 && !m.variantMismatch && c && /^2024 Topps (?:Chrome )?Update$/.test(c.product) &&
      /^(?:US144|US150|USC124|USC174)$/.test(c.cardNumber) && !p.isAuto && +c.copies!==1 &&
      !/\b(?:variation|sp|ssp|mirror|auto|autograph|error|proof|reprint|plate)\b/i.test(p.rawSet+" "+c.cardSet) &&
      keys(p.currencyText).length===1;
  }
  // Try both printed numbers against the ordinary matcher. Both alternatives
  // must describe the same release, finish and run, with no variation cues.
  function photoChoices(p,cards,matchTitle){
    if(p.year!=="2024" || (p.matchOptions?.length===2 && !p.cardNo) ||
       !/\b(?:chrome|update|sapphire)\b/i.test(p.rawSet) ||
       /\b(?:debut|variation|auto|autograph|ssp|sp|error|proof|plate|lot|bundle|mirror|custom|signed)\b/i.test(p.rawSet) ||
       p.conflictingRuns || p.conflictingYears || p.isAuto || +p.printRun===1 ||
       /^(?:Check listing|Multiple|Conflicting|Check serial)/.test(p.matchReview||""))return p;
    const chrome=/\bchrome\b/i.test(p.rawSet),sapphire=/\bsapphire\b/i.test(p.rawSet);
    const typo=chrome && !sapphire && /\bUSC[- ]?74\b/i.test(p.rawSet) && !/\bUSC[- ]?\d{3}\b/i.test(p.rawSet);
    if((p.cardNo || p.cardNoClean) && !typo)return p;
    const raw=typo?p.rawSet.replace(/#?\bUSC[- ]?74\b/i,"").trim():p.rawSet;
    const nums=sapphire?["USCS144","USCS150"]:chrome?["USC174","USC124"]:["US144","US150"];
    const matches=nums.map(n=>matchTitle(raw+" #"+n));
    if(matches.some((m,i)=>!m || m.score!==100 || m.override || m.variantMismatch ||
       m.card?.cardNumber!==nums[i] || (p.matchOptions?.length && !p.matchOptions.includes(m.card.id)) ||
       p.printRun && +m.card.copies!==+p.printRun))return p;
    const candidate={...p,cardNo:"",cardNoClean:"",rawSet:raw,matchReview:"",matchOptions:matches.map(m=>m.card.id)};
    return referencePair(candidate,cards)?candidate:p;
  }
  function eligible(row,blocked){
    const p=row?.parsed,m=row?.match;
    return !!p && p.source==="eBay" && p.recordType==="listing" && p.kind!=="purchase" &&
      !p.needsSourceReview && !p.conflictingItemIds && !blocked?.[(p.rawSet||"").trim()] &&
      /\btyler\s+black\b/i.test(p.rawSet) && !row.photoChecked && !m?.override && !m?.photo && (!(m?.score>=90 && !m.variantMismatch) || verifyFront(row));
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
  async function image(key,signal,preview=false){
    if(!keyOK(key))throw Error("Bad photo key");
    const blob=await request("image="+encodeURIComponent(key)+(preview?"&preview=1":""),signal);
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
      const ref=/^2024 Topps (Chrome )?Update$/.test(c.product) && frontMatcher?.reference(c.cardNumber) ||
        c.product==="2024 Topps Chrome Update Sapphire Edition" && frontMatcher?.reference(c.cardNumber==="USCS144"?"USC174":c.cardNumber==="USCS150"?"USC124":"");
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
    // Finish fast front-only checks before starting the OCR queue. A copied
    // front is usable even when eBay withholds the listing HTML.
    const quick=[],deferred=[];
    for(const i of queue){
      const row=rows[i],p=row.parsed,list=keys(p.currencyText);
      if(verifyFront(row)) {quick.push({i,list,verify:true});continue;}
      const candidate=photoChoices(p,cards,matchTitle);
      if(list.length===1 && referencePair(candidate,cards,photos))quick.push({i,list,candidate});
      else deferred.push({i,candidate});
    }
    const refs=new Map(), readings=new Map(), titles=new Map();
    for(const row of rows){
      const t=row.parsed?.rawSet?.toLowerCase();
      titles.set(t,(titles.get(t)||0)+1);
    }
    const reference=k=>{
      if(!refs.has(k))refs.set(k,load(k,signal).catch(()=>null));
      return refs.get(k);
    };
    let engine,disabled=false,failures=0;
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
        failures=0;readings.set(cacheKey,obs);
        return obs;
      }catch(e){stop();disabled=(++failures>=2);return [];}
    }
    let galleryBlocked=false;
    async function locate(p){
      const id=String(p.itemId||p.sourceItemId||""),paste=keys(p.currencyText);
      const title=p.rawSet.trim();
      const query=!id && !paste.length && titles.get(p.rawSet.toLowerCase())===1 &&
        title.length>=15 && title.length<=120 && /\b20[12]\d\b/.test(title) &&
        !/[<>@\u0000-\u001f]|:\/\/|\b(?:order|receipt|ship to|phone|email)\b/i.test(title);
      let remote;
      if(!galleryBlocked && (itemOK(id) && paste.length<2 || query)){
        try{
          const r=await lookup(id?"id="+id:"q="+encodeURIComponent(title),signal);
          if(/^(?:http-403|http-429|verification)$/.test(r.status))galleryBlocked=true;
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
      let cursor=0;
      async function fast(){
        while(cursor<quick.length && !signal?.aborted){
          const {i,list,candidate,verify}=quick[cursor++], row=rows[i];
          const key=list[0], p=row.parsed, item=p.itemId||p.sourceItemId||"";
          let img,updated;
          try{
            img=await load(key,signal,true);
            if(signal?.aborted)return;
            if(verify){
              const num=row.match.card.cardNumber;
              const pair=num.startsWith("USC")?["USC174","USC124"]:["US144","US150"];
              const result=compare(img,frontMatcher.reference(pair[0]),frontMatcher.reference(pair[1]),makeCanvas);
              updated=pair[result] && pair[result]!==num?hold(row,"Photo conflicts with #"+num):{...row,photoChecked:true};
            }else{
              const pair=referencePair(candidate,cards,photos);
              const [a,b]=await Promise.all(pair.map(r=>r.ref || reference(r.key)));
              const n=a && b ? pair[compare(img,a,b,makeCanvas)]?.number : null;
              const found=n && evidence.resolve(candidate,cards,[],matchTitle,n);
              if(found)updated=apply(row,{...found,url:imageURL(key),item});
            }
          }catch(e){/* A failed front check cannot change an exact text result. */}
          finally{img?.close?.();}
          if(signal?.aborted)return;
          if(updated || verify)onResult(i,updated||row);
          else deferred.push({i,candidate});
        }
      }
      // Preserve independent backs and their veto power when present. With
      // just a copied front, check the gallery for a conflicting printed code
      // if the service can supply it before committing the photo result.
      quick.sort((a,b)=>Number(!!a.verify)-Number(!!b.verify));
      const probes=quick.filter(job=>!job.verify && itemOK(rows[job.i].parsed.itemId));
      if(probes.length && !signal?.aborted){
        const first=probes[0],found=await locate(rows[first.i].parsed);
        if(!galleryBlocked){
          for(const job of probes){
            job.remote=job===first?found:null;
            deferred.push(job);
          }
          const skip=new Set(probes);
          for(let i=quick.length-1;i>=0;i--)if(skip.has(quick[i]))quick.splice(i,1);
        }
      }
      await Promise.all([fast(),fast(),fast()]);
      const work=job=>job.remote || locate(rows[job.i].parsed).catch(()=>({list:[]}));
      let next=deferred.length && !signal?.aborted ? work(deferred[0]) : null;
      for(let at=0;at<deferred.length && !signal?.aborted;at++){
        const {i:index,candidate}=deferred[at],located=await next;
        if(signal?.aborted)break;
        next=at+1<deferred.length ? work(deferred[at+1]) : null;
        let result;
        try{result=await check(candidate,located);}
        catch(e){result={status:"Photo unavailable"};}
        if(!signal?.aborted)onResult(index,apply(rows[index],result));
      }
    }finally{
      signal?.removeEventListener("abort",stop);stop();
      for(const task of refs.values())task.then(img=>img?.close?.());
    }
  }
  const api={scan,pending,reviewedRows,verifyFront,readPhoto,extract,keys,referencePair};
  if(typeof module!=="undefined" && module.exports)module.exports=api;
  if(root)root.TBScannerPhotos=api;
})(typeof window!=="undefined"?window:null);

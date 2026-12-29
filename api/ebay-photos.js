// Fixed public eBay hosts only. The client sends an item ID, a public listing
// title for text-only copies, or an opaque eBay image key. Never accept URLs.
"use strict";
const {gallery,search}=require("../ebay-gallery.js");
const {parseMoney}=require("../scan-currency.js");
const itemId=/^\d{9,15}$/, imageKey=/^[\w~-]{8,80}$/;
const safeTitle=t=>typeof t==="string" && t.length>=15 && t.length<=120 &&
  /\btyler\s+black\b/i.test(t) && /\b20[12]\d\b/.test(t) &&
  !/[<>@\u0000-\u001f]|:\/\/|\b(?:order number|receipt|ship to|phone|email)\b/i.test(t);
async function read(url,image=false,followId="") {
  const res=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(5500),
    headers:{Accept:image?"image/jpeg,image/webp":"text/html","Accept-Language":"en-US,en;q=0.8"}});
  if(res.status>=300 && res.status<400){
    await res.body?.cancel();
    const next=new URL(res.headers.get("location")||"/",url);
    if(followId && next.origin==="https://www.ebay.com" && !next.username && !next.password &&
        (/^\/p\/\d+\/?$/.test(next.pathname) && next.searchParams.get("iid")===followId ||
         /^\/itm\/(?:[^/]+\/)?(\d+)\/?$/.exec(next.pathname)?.[1]===followId))return read(next.href);
    throw Error(/captcha|challenge|splash|signin/i.test(next.pathname)?"verification":"redirect");
  }
  const type=(res.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
  const limit=image?2600000:4100000;
  if(!res.ok || (image?!["image/jpeg","image/webp","image/png"].includes(type):type!=="text/html") ||
     Number(res.headers.get("content-length"))>limit){
    await res.body?.cancel();throw Error(res.ok?"format":"http-"+res.status);
  }
  let count=0;const chunks=[];
  for await(const part of res.body){
    count+=part.length;
    if(count>limit)throw Error("size");
    chunks.push(part);
  }
  const data=Buffer.concat(chunks);
  return image?{type,data}:data.toString("utf8");
}
module.exports=async function handler(req,res){
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Cache-Control","private, no-store");
  if(req.method!=="GET")return res.status(405).end();
  if(req.headers?.["sec-fetch-site"]==="cross-site")return res.status(403).end();
  const {id,q,image}=req.query||{};
  if([id,q,image].filter(v=>v!==undefined).length!==1 ||
    (id!==undefined && (typeof id!=="string" || !itemId.test(id))) ||
    (q!==undefined && !safeTitle(q)) ||
    (image!==undefined && (typeof image!=="string" || !imageKey.test(image))))return res.status(400).end();
  try {
    if(image){
      const size=req.query.preview==="1"?"500":"1200";
      const photo=await read("https://i.ebayimg.com/images/g/"+image+"/s-l"+size+".jpg",true);
      if(!photo)return res.status(404).end();
      if(req.query.info==="1")return res.status(200).json({type:photo.type,bytes:photo.data.length});
      // Preview-only diagnostic for clients that cannot return binary images.
      if(req.query.sample==="1")return res.status(200).json({mime:photo.type,jpeg:photo.data.toString("base64")});
      res.setHeader("Content-Type",photo.type);
      res.setHeader("Cache-Control","public, max-age=86400, s-maxage=604800");
      return res.status(200).send(photo.data);
    }
    let item=id, keys=[], quote;
    if(q) {
      const page=await read("https://www.ebay.com/sch/i.html?_nkw="+encodeURIComponent('"'+q+'"')+"&_ipg=60");
      const hit=page && search(page,q);
      if(!hit)return res.status(200).json({keys:[],status:page?"no-unique-item":"unavailable"});
      // Reused seller titles alone cannot identify the listing. Return
      // only numeric amounts, never arbitrary text from the search page.
      const price=parseMoney(hit.price), post=/^free (?:shipping|delivery)$/i.test(hit.shipping)?
        {amount:0,currency:price?.currency}:parseMoney(hit.shipping);
      if(!price || !post || price.conflict || post.conflict || price.currency==="UNKNOWN" ||
         price.currency!==post.currency || price.alternatives?.length || post.alternatives?.length ||
         /\bto\b|\d\s*[-–]\s*[$\d]/.test(hit.price))
        return res.status(200).json({keys:[],status:"unconfirmed-listing"});
      quote={price:price.amount,postage:post.amount,currency:price.currency};
      item=hit.id; keys=hit.keys;
    }
    const page=await read("https://www.ebay.com/itm/"+item,false,item).catch(err=>{if(!keys.length)throw err;return null;});
    const photos=page?gallery(page,item):[];
    keys=[...new Set([...photos,...keys])].filter(k=>imageKey.test(k)).slice(0,6);
    if(keys.length && id)res.setHeader("Cache-Control","public, max-age=900, s-maxage=3600");
    return res.status(200).json({id:item,keys,quote,status:keys.length?"found":page?"no-gallery":"unavailable"});
  } catch(err) {
    const status=/^(verification|redirect|format|http-\d{3}|size)$/.test(err.message)?err.message:
      err.name==="TimeoutError"?"timeout":"unavailable";
    return res.status(image?404:200).json({status,keys:[]});
  }
};

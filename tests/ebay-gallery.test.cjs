const test = require("node:test");
const assert = require("node:assert/strict");
const {gallery,search} = require("../ebay-gallery.js");
const id = "336967084947", other = "227680519460";
const url = key => "https://i.ebayimg.com/images/g/"+key+"/s-l500.webp";
const listing = id => "https://www.ebay.ca/itm/"+id;
const img = k => '<img src="'+url(k)+'">';
const ld = value => '<script type="application/ld+json">'+JSON.stringify(value)+'</script>';
const title = "2024 Bowman's Best – Black & Manzardo #TA-BMS /50";
const anchor = (id,text=title) => '<a href="/itm/'+id+'">'+text+'</a>';

test("gallery deduplicates sizes, lazy images and thumbnails and excludes unrelated markup",()=>{
  const html = `
    <meta content="${url('Front~_1-')}" property="og:image">
    <link rel="canonical" href="${listing(id)}?tracked=123">
    <meta property='og:url' content='${listing(id)}'>
    <div class="ux-image-carousel-container">
      <img data-src="${url('Front~_1-').replace('500.webp','1600.jpg')}" alt="1 > 0">
      <picture><source srcset="${url('Back')} 1x, ${url('Back')} 2x"></picture>
      <a href="${listing(other)}">${img('other')}</a>
      <div class="seller-avatar">${img('seller')}</div>
      <div class="advertisement">${img('ad')}</div>
      <div class="ux-image-carousel-item" data-item-id="${other}">${img('another')}</div>
    </div>
    <div class="ux-image-filmstrip-carousel"><img data-zoom-src="${url('Detail')}"></div>
    <img id="icImg" src="${url('Main')}">
    <div class="recommendations"><div class="ux-image-carousel">${img('rec')}</div></div>
    <div class="s-item"><img class="ux-image-magnify" src="${url('s-item')}"></div>
    <!-- <img id="icImg" src="${url('comment')}"> -->
    <script>var html = '<img id="icImg" src="${url('js')}">';</script>
    <img src="${url('unrelated')}">
  `;
  assert.deepEqual(gallery(html,id),["Front~_1-","Back","Detail","Main"]);
  assert.deepEqual(gallery(html,other),[]);
  assert.deepEqual(gallery(html,"not an item"),[]);
});

test("gallery accepts only the relevant Product, never its seller or related items",()=>{
  const data = {"@graph":[
    {"@type":"Product",offers:{url:listing(id)},image:[url("Front"),{contentUrl:url("Back")}],
     seller:{image:url("seller")},isRelatedTo:{"@type":"Product",image:url("related")}},
    {"@type":"Product",url:listing(other),image:url("other")},
    {"@type":"Product",image:url("unidentified")},
    {"@type":"ImageObject",url:url("ad")}
  ]};
  assert.deepEqual(gallery(ld(data),id),["Front","Back"]);
  const one = ld({"@type":"Product",image:{url:url("Only")}});
  assert.deepEqual(gallery(one,id),["Only"]);
  assert.deepEqual(gallery('<script type="application/ld+json">{invalid</script>'+one,id),["Only"]);
  assert.deepEqual(gallery(ld({"@type":"Product",url:listing(other),image:url("wrong")}),id),[]);
});

test("rejects URL lookalikes, token escapes and malformed data",()=>{
  for (const bad of [
    "https://i.ebayimg.com.example.com/images/g/Bad/s-l500.webp",
    "https://i.ebayimg.com@example.com/images/g/Bad/s-l500.webp",
    "https://example.com/?q="+url("Bad"),url("../bad"),url("a%2Fb"),url("x#tracked"),url("bad key"),url("bad:token")
  ]) {
    assert.deepEqual(gallery('<meta property="og:image" content="'+bad+'">',id),[]);
  }
  assert.deepEqual(gallery(null,id),[]);
  assert.deepEqual(gallery('<meta property="og:image" content="'+url("Bad")+'"><meta property="og:url" content="'+listing(other)+'">',id),[]);
});

test("search keeps result images and IDs together and decodes title entities",()=>{
  const block = `<li class="s-card s-card--vertical">
    <a class="s-card__link" href="${listing(id)}?itmmeta=AAA">
      <div class="s-card__title"><span>2024 Bowman&#39;s Best &ndash; </span><b>Black</b>&nbsp;&amp; Manzardo #TA-BMS /50</div>
      <span>Opens in a new window or tab</span>
    </a>
    <div class="s-card__image"><img data-src="${url('Front')}"><img data-src="${url('Front')}"></div>
    <div class="seller-avatar">${img('unrelated')}</div>
  </li>`;
  const html = block+anchor(other,title+" autograph")+img('unrelated')+'<script>'+anchor(other)+'</script>';
  assert.deepEqual(search(html,title.toLowerCase().replace("–","-")),{id,keys:["Front"]});
  for (const wrong of [title+" RC",title.replace("/50","/5"),title.replace("#",""),"Tyler Black"," "])
    assert.equal(search(html,wrong),null);
});

test("legacy result and accessibility labels, /p/ iid, /itm/ slug, repeated result deduplication",()=>{
  const old = `<li class="s-item"><a href="https://www.ebay.com/p/123?foo=12&amp;iid=${id}">
    <h3 class="s-item__title">${title}Opens in a new window or tab</h3>
    <img src="${url('Front')}"></a></li>`;
  const more = `<a href="/itm/slug/${id}"><img alt="${title} Image 1 of 2" src="${url('Back')}"></a>`;
  const only = '<a href="/itm/'+id+'" aria-label="'+title+'"></a>';
  assert.deepEqual(search(old+more+only,title),{id,keys:["Front","Back"]});
  assert.deepEqual(search(only,title),{id,keys:[]});
  assert.equal(search(old+anchor(other),title),null);
  assert.equal(search(old+anchor(id,title+" signed")+anchor(other),title),null);
});

test("search cannot be satisfied by tracking URLs, recommendations or arbitrary numeric text",()=>{
  const bad = ["javascript:alert(1)","https://www.ebay.com.example.com/itm/"+id,
    "https://www.ebay.com@elsewhere.com/itm/"+id,"https://example.com/?q="+listing(id),
    "/itm/42","/itm/"+id+"more","/p/123?iid="+id+"&iid="+other,"/p/"+id,"/s?iid="+id];
  for (const href of bad) assert.equal(search('<a href="'+href+'">'+title+'</a>',title),null,href);
  assert.equal(search('<div class="recommended">'+anchor(id)+'</div>'+id,title),null);
  assert.equal(search('<template>'+anchor(id)+'</template>',title),null);
  assert.equal(search(null,title),null);
});

test("gallery rejects conflicting product IDs and ignores recommendation regions and merchant metadata",()=>{
  const head = '<meta property="og:image" content="'+url('Cover')+'">';
  assert.deepEqual(gallery(head+ld({"@type":"Product",url:listing(other),image:url("wrong")}),id),[]);
  assert.deepEqual(gallery(ld({"@type":"Product",url:"https://example.com/itm/"+id,image:url("bad")}),id),[]);
  const html = `<div itemtype="https://schema.org/Product" itemscope>
    <meta itemprop="image" content="${url("Product")}">
    <div itemtype="https://schema.org/Organization"><img itemprop="image" src="${url('Merchant')}"></div>
    <section aria-label="Similar items"><img class="ux-image-carousel-item" src="${url('Similar')}"></section>
  </div>`;
  assert.deepEqual(gallery(html,id),["Product"]);
});

test("price and delivery must belong to the same exact title result",async t=>{
  const html='<li class="s-card">'+anchor(id)+'<span class="s-card__price">C $6.25</span><span class="s-card__shipping">+C $1.25 delivery</span><div class="s-card__image"><img src="'+url("backPhoto123").replace("/images/","/thumbs/images/")+'"></div></li>';
  const second=html.replace(id,other).replace(title,"Other player").replace("6.25","9.90");
  assert.deepEqual(search(second+html,title),{id,keys:["backPhoto123"],price:"c $6.25",shipping:"+c $1.25 delivery"});
  assert.equal(search(html+html.replace("6.25","9.90"),title).price,undefined);
  const handler=require("../api/ebay-photos.js");
  let result;
  t.mock.method(globalThis,"fetch",async url=>new Response(url.includes("/sch/")?html.replace("Black","Tyler Black"):"<html></html>",{headers:{"content-type":"text/html"}}));
  const res={setHeader(){},status(){return this},json(body){result=body}};
  await handler({method:"GET",query:{q:title.replace("Black","Tyler Black")}},res);
  assert.deepEqual(result.quote,{price:6.25,currency:"CAD",postage:1.25});
});

// Parse a public eBay HTML response without evaluating scripts, loading URLs or returning markup.
(function (root) {
  "use strict";
  const numeric = /^\d{9,15}$/;
  const named = {amp:"&",quot:'"',apos:"'",lt:"<",gt:">",nbsp:" ",rsquo:"’",lsquo:"‘",ndash:"–",mdash:"—",hellip:"…"};
  function decode(s) {
    return s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity,code) => {
      if (code[0] !== "#") return named[code.toLowerCase()] || entity;
      const n = Number(code.slice(1).replace(/^x/i,"0x"));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : entity;
    });
  }
  function normalize(s) {
    return decode(s || "").normalize("NFKC").replace(/[‐‑‒–—]/g,"-").replace(/[‘’]/g,"'")
      .replace(/\s+/g," ").trim().replace(/\s*Opens in a new window or tab$/i,"")
      .replace(/ Image \d+ of \d+$/i,"").trim().toLowerCase();
  }
  function item(url) {
    if (typeof url !== "string" || !/^(?:https?:\/\/|\/)/i.test(url) || /[\\\u0000-\u0020]/.test(url)) return "";
    try {
      const u = new URL(url,"https://www.ebay.com");
      if (u.username || u.password || u.port || !/^(?:(?:www|m)\.)?ebay\.(?:com|ca|co\.uk|com\.au|de|fr|it|es)$/i.test(u.hostname)) return "";
      const path = u.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d{9,15})\/?$/i);
      const ids = u.searchParams.getAll("iid");
      if (path) return ids.some(id => id !== path[1]) ? "" : path[1];
      return /^\/p\/\d+\/?$/i.test(u.pathname) && ids.length === 1 && numeric.test(ids[0]) ? ids[0] : "";
    } catch (_) { return ""; }
  }
  // Only the opaque key can escape this module, never an image URL or query.
  function add(keys,url) {
    if (typeof url !== "string") return;
    const match = url.trim().match(/^(?:https?:)?\/\/i\.ebayimg\.com\/(?:thumbs\/)?images\/g\/([\w~-]{1,96})\/s-l\d{1,5}\.(?:webp|jpe?g|png|avif|gif)(?:[?#][^\s]*)?$/i);
    if (match) keys.add(match[1]);
  }
  function pictures(keys,a) {
    for (const k of ["src","data-src","data-zoom","data-zoom-src","data-lazy-src","data-image-src"]) add(keys,a[k]);
    for (const k of ["srcset","data-srcset"]) {
      if (a[k]) for (const entry of a[k].split(",")) add(keys,entry.trim().split(/\s+/)[0]);
    }
  }

  // A small streaming tag reader. Only carry context down matching ancestors.
  // Ignore raw script/style text, comments and inactive markup.
  const skip = /(?:^|[\s_-])(?:ads?|advert\w*|sponsored|promoted|merch\w*|recommend\w*|similar|related|also|crosssell|seller|avatar|profile|logo|store)(?:$|[\s_-])/i;
  const empty = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
  function walk(html, visit) {
    const tokens = /<!--(?:[^]*?-->|[^]*$)|<\/?[a-z][\w:-]*(?:\s(?:[^"'<>]|"[^"]*"|'[^']*')*)?\/?>/gi;
    const stack = [{}];
    let last = 0, token;
    while ((token = tokens.exec(html))) {
      const parent = stack[stack.length - 1], raw = token[0];
      if (parent.text && !parent.skip) parent.text.value += html.slice(last,token.index);
      last = tokens.lastIndex;
      if (raw.startsWith("<!--")) continue;
      const tag = raw.match(/^<\/?([\w:-]+)/)[1].toLowerCase();
      if (raw[1] === "/") {
        for (let i = stack.length - 1; i > 0; --i) {
          if (stack[i].tag === tag) { stack.length = i; break; }
        }
        continue;
      }
      const a = Object.create(null);
      for (const m of raw.matchAll(/\s([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
        const k = m[1].toLowerCase();
        if (!(k in a)) a[k] = decode(m[2] ?? m[3] ?? m[4]);
      }
      const marker = [a.class,a.id,a["data-testid"],a["data-module"]].join(" ").trim();
      const section = /^(?:div|section|aside|article|ul)$/.test(tag) && a["aria-label"];
      const node = {tag,skip:parent.skip || skip.test(marker) || (section && skip.test(section)),text:parent.text};
      if (/^(?:script|style|textarea|template|noscript|iframe)$/.test(tag)) {
        const end = new RegExp("</"+tag+"\\s*>","ig");
        end.lastIndex = last;
        const close = end.exec(html);
        if (!close) break;
        if (!node.skip && tag === "script" && /^application\/ld\+json(?:;|$)/i.test(a.type))
          visit(node,parent,a,marker,html.slice(last,close.index));
        last = tokens.lastIndex = end.lastIndex;
        continue;
      }
      if (!node.skip) visit(node,parent,a,marker);
      if (!empty.test(tag) && !raw.endsWith("/>")) stack.push(node);
    }
  }

  function gallery(html,itemId) {
    const id = String(itemId), keys = new Set(), products = [];
    if (!numeric.test(id) || typeof html !== "string") return [];
    let canonical = false, wrongPage = false;
    walk(html,(n,parent,a,marker,body) => {
      const tag = n.tag;
      if (tag === "script") {
        try {
          const data = JSON.parse(body);
          for (const p of [].concat(data?.["@graph"] || data)) {
            if ([].concat(p?.["@type"]).includes("Product")) products.push(p);
          }
        } catch (_) { /* Not valid JSON-LD. */ }
        return;
      }
      const linked = item(a.href) || a["data-itemid"] || a["data-item-id"];
      if ((tag !== "link" && linked && linked !== id) || /(?:^|\s)s-(?:card|item)(?:__|\s|$)/i.test(marker)) { n.skip = true; return; }
      const name = (a.property || a.name || "").toLowerCase();
      if (tag === "meta" && /^og:image(?::(?:url|secure_url))?$/.test(name)) add(keys,a.content);
      if ((tag === "link" && /^canonical$/i.test(a.rel)) || (tag === "meta" && name === "og:url")) {
        canonical = true;
        if (item(tag === "link" ? a.href : a.content) !== id) wrongPage = true;
      }
      n.main = parent.main || /(?:^|\s)(?:ux-image-(?:carousel|filmstrip|grid|magnify|viewer|gallery)[\w-]*|icImg|mainImgHldr|vi_main_img_fs[\w-]*|PicturePanel|image-carousel|x-photos-min-view)(?:\s|$)/i.test(marker);
      n.product = a.itemtype ? /^https?:\/\/schema\.org\/Product$/i.test(a.itemtype) : parent.product;
      const image = n.product && a.itemprop === "image";
      if ((n.main || image) && (tag === "img" || tag === "source")) pictures(keys,a);
      if (image && tag === "meta") add(keys,a.content);
    });
    if (wrongPage) return [];
    for (const p of products) {
      const urls = [p.url,...[].concat(p.offers || []).map(o=>o?.url)].filter(Boolean);
      if (urls.some(url=>!item(url))) continue;
      urls.push(p["@id"]);
      const ids = urls.map(item).filter(Boolean);
      if (!canonical && products.length === 1 && ids.some(v=>v !== id)) return [];
      if (ids.length ? ids.some(v=>v !== id) : products.length !== 1) continue;
      for (const image of [].concat(p.image || [])) {
        add(keys,typeof image === "string" ? image : image?.contentUrl || image?.url);
      }
    }
    return [...keys];
  }

  function search(html,title) {
    if (typeof html !== "string" || typeof title !== "string") return null;
    const target = normalize(title), groups = [];
    if (!target) return null;
    function group() {
      const g = {ids:new Set(),keys:new Set(),titles:[],labels:[],prices:[],shipping:[]};
      groups.push(g);
      return g;
    }
    walk(html,(n,parent,a,marker) => {
      const id = n.tag === "a" && item(a.href);
      const card = /(?:^|\s)s-(?:card|item)(?:\s|$)/.test(marker);
      n.result = card ? group() : parent.result || (id && group());
      if (!n.result) return;
      const g = n.result;
      if (id) {
        g.ids.add(id);
        g.labels.push({value:a["aria-label"] || a.title || ""},n.text={value:""});
      }
      if (/(?:^|\s)s-(?:card|item)__title(?:\s|$)/.test(marker)) g.titles.push(n.text={value:""});
      if (/(?:^|\s)s-(?:card|item)__price(?:\s|$)/.test(marker)) g.prices.push(n.text={value:""});
      if (/(?:^|\s)s-(?:card|item)__(?:shipping|delivery|logisticsCost)(?:\s|$)/.test(marker)) g.shipping.push(n.text={value:""});
      n.media = id || parent.media || /(?:^|\s)s-(?:card|item)__(?:image|media|img)/.test(marker);
      if (n.tag === "img" || n.tag === "source") {
        if (a.alt) g.labels.push({value:a.alt});
        if (n.media || normalize(a.alt) === target) pictures(g.keys,a);
      }
    });
    const ids = new Set(), keys = new Set(), prices = new Set(), shipping = new Set();
    for (const g of groups) {
      if (!(g.titles.length ? g.titles : g.labels).some(t=>normalize(t.value) === target)) continue;
      if (g.ids.size > 1) return null;
      if (g.ids.size === 1) {
        ids.add([...g.ids][0]);
        for (const key of g.keys) keys.add(key);
        for (const t of g.prices) prices.add(normalize(t.value));
        for (const t of g.shipping) shipping.add(normalize(t.value));
      }
    }
    if (ids.size !== 1) return null;
    const hit = {id:[...ids][0],keys:[...keys]};
    if (prices.size === 1 && shipping.size === 1) {
      hit.price = [...prices][0];
      hit.shipping = [...shipping][0];
    }
    return hit;
  }

  if (typeof module !== "undefined" && module.exports) module.exports = {gallery,search};
  else root.EbayGallery = {gallery,search};
})(typeof globalThis !== "undefined" ? globalThis : this);

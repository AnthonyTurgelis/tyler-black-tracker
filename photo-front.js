// Compare two known checklist photographs locally. This identifies a pose,
// never a finish, serial number, player, listing or purchase.
(function (root) {
  "use strict";
  const height = 128;
  function grayscale(image, makeCanvas) {
    if (!image || image.width < 80 || image.height < 100) return null;
    const width = Math.round(height * image.width / image.height);
    if (width < 60 || width > 180) return null;
    const ctx = makeCanvas(width,height).getContext("2d");
    ctx.drawImage(image,0,0,width,height);
    const data = ctx.getImageData(0,0,width,height).data;
    const raw = new Float32Array(width*height), pixels = new Float32Array(raw.length);
    for (let i=0; i<raw.length; i++)
      raw[i] = (data[4*i]*0.299 + data[4*i+1]*0.587 + data[4*i+2]*0.114) * data[4*i+3]/255;
    // Blur fine foil, compression and halftone noise.
    for (let i=width+1; i<raw.length-width-1; i++)
      pixels[i] = (raw[i-width-1]+raw[i-width]+raw[i-width+1]+raw[i-1]+raw[i]+raw[i+1]+raw[i+width-1]+raw[i+width]+raw[i+width+1])/9;
    return {pixels,width};
  }

  // Local normalized cross-correlation. Each central patch has its own
  // brightness and contrast so a change in lighting doesn't dominate.
  function score(image, ref) {
    const patches = [], rw = ref.width, w = image.width, pixels = image.pixels;
    for (let y=-28; y<=28; y+=7) for (let x=-21; x<=21; x+=7) {
      const a = new Float32Array(25);
      let sum=0, energy=0, i=0;
      for (let v=-6; v<=6; v+=3) for (let u=-6; u<=6; u+=3) {
        const p = ref.pixels[(height/2+y+v)*rw+Math.round(rw/2)+x+u];
        a[i++]=p; sum+=p; energy+=p*p;
      }
      const norm = Math.sqrt(Math.max(0,energy-sum*sum/25));
      if (norm < 40) continue;
      for (let j=0; j<a.length; j++) a[j]=(a[j]-sum/25)/norm;
      patches.push({x,y,a});
    }
    if (patches.length<25) return null;
    // One alignment must explain the entire picture. Never search separately
    // for individual patches, which would also match unrelated cards.
    let best=0, scale=1, dx=0, dy=0;
    function align(s,cx,cy,span,step,angle=0) {
      const offsets = [];
      for (let v=-6; v<=6; v+=3) for (let u=-6; u<=6; u+=3)
        offsets.push(Math.round(v*s)*w+Math.round(u*s));
      const cos = Math.cos(angle)*s, sin = Math.sin(angle)*s;
      const mapped = patches.map(p=>({a:p.a,x:Math.round(w/2+p.x*cos-p.y*sin),y:Math.round(height/2+p.y*cos+p.x*sin)}));
      const margin = Math.round(6*s)+1;
      for (let y=cy-span;y<=cy+span;y+=step) for (let x=cx-span;x<=cx+span;x+=step) {
        let total = 0;
        for (const patch of mapped) {
          const px = x+patch.x, py = y+patch.y;
          if (px<margin || px>=w-margin || py<margin || py>=height-margin) continue;
          const start = py*w+px;
          let sum=0, energy=0, dot=0;
          for (let i=0;i<25;i++) {
            const p=pixels[start+offsets[i]];
            sum+=p; energy+=p*p; dot+=p*patch.a[i];
          }
          total+=dot/Math.sqrt(Math.max(1600,energy-sum*sum/25));
        }
        const similarity = total/patches.length;
        if (similarity > best) { best=similarity; scale=s; dx=x; dy=y; }
      }
    }
    for (let s=0.48;s<=1.95;s*=1.1) align(s,0,0,21,3);
    const cx=dx,cy=dy,base=scale;
    for (let i=-3;i<=3;i++) {
      for (const angle of [0,-0.045,0.045,-0.09,0.09]) align(base*(1+i*.02),cx,cy,2,1,angle);
    }
    return best;
  }
  function compare(image,ref1,ref2,makeCanvas) {
    try {
      const [input,a,b]=[image,ref1,ref2].map(img=>grayscale(img,makeCanvas));
      if (!input || !a || !b) return null;
      const first=score(input,a),second=score(input,b);
      // Abstain on low texture, a weak match, or two comparable matches.
      if (first===null || second===null || Math.max(first,second)<0.53 || Math.abs(first-second)<0.20) return null;
      return first>second ? 0 : 1;
    } catch (_) { return null; }
  }
  if (typeof module !== "undefined" && module.exports) module.exports = {compare};
  else root.TBFront = {compare};
})(typeof window !== "undefined" ? window : globalThis);

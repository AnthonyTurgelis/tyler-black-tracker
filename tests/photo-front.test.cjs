const test = require("node:test");
const assert = require("node:assert/strict");
const {compare,reference} = require("../photo-front.js");

// Synthetic images keep the unit tests offline and free of seller assets.
function canvas(width,height) {
  const data = new Uint8ClampedArray(width*height*4);
  return {getContext:()=>({
    drawImage(image) {
      for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
        const i = (y*width+x)*4, p = image.gray(x-width/2,y-height/2);
        data[i]=data[i+1]=data[i+2]=p; data[i+3]=255;
      }
    },
    getImageData:()=>({data})
  })};
}
const photo = gray => ({width:384,height:512,gray});
const a = photo((x,y)=>128+64*Math.sin(x/4+y/8)+58*Math.cos(x*y/90+y/3));
const b = photo((x,y)=>128+65*Math.cos(x/3-y/6)+54*Math.sin(x/2+y/4));
const blank = photo(()=>200);

test("front pose survives framing, scale, exposure, slight tilt and surface noise",()=>{
  const changed = photo((x,y)=>32+0.65*a.gray((x-8+(y+7)*.04)/.78,(y+7-(x-8)*.04)/.78)+16*Math.sin(3*x+4*y));
  assert.equal(compare(changed,a,b,canvas),0);
  assert.equal(compare(changed,b,a,canvas),1);
  const crop = photo((x,y)=>b.gray((x+5)/1.3,(y-4)/1.3));
  assert.equal(compare(crop,a,b,canvas),1);
});

test("a tie, blank input, unusable reference, unrelated image or read failure returns null",()=>{
  const other = photo((x,y)=>120+93*Math.cos(Math.hypot(x,y)));
  for (const args of [[a,a,a],[blank,a,b],[other,a,b],[a,blank,a],[a,null,b]]) {
    assert.equal(compare(...args,canvas),null);
  }
  assert.equal(compare(a,a,b,()=>{throw Error("canvas read failed")}),null);
});

test("four stored 2024 pose references work offline and can mix with live images",()=>{
  for (const code of ["US144","US150","USC124","USC174"]) {
    const ref = reference(code);
    assert.equal(ref.cardNumber,code);
    assert.equal(ref.patches.length,63);
    for (const patch of ref.patches) {
      assert.equal(patch.a.length,25);
      assert.ok(Math.abs(Math.hypot(...patch.a)-1)<1e-5);
      assert.ok(Math.abs(patch.a.reduce((s,x)=>s+x,0))<1e-5);
    }
    assert.equal(compare(a,ref,a,canvas),1);
  }
  assert.equal(reference("usc124").cardNumber,"USC124");
  assert.equal(reference("US138"),null);
  assert.equal(reference(null),null);
  assert.equal(compare(b,reference("US144"),reference("US150"),canvas),null);
});

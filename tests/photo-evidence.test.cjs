const test = require("node:test");
const assert = require("node:assert/strict");
const {resolve} = require("../photo-evidence.js");

// A deliberately small catalogue. The injected callback must independently
// accept the amended title, even if the OCR narrowed the list to one card.
const cards = [
  [1335,"Topps Update","US144","Green Crackle Foilboard",499],
  [1337,"Topps Update","US150","Green Crackle Foilboard",499],
  [1101,"Topps Chrome Update","USC124","Blue RayWave Refractors",150],
  [1102,"Topps Chrome Update","USC174","Blue RayWave Refractors",150],
  [700,"Bowman's Best","TA-BMS","Triple Autographs",75],
  [701,"Bowman's Best","TA-BMS","Triple Autographs Gold Refractors",50],
  [702,"Bowman's Best","TA-BMS","Triple Autographs Orange Refractors",25],
  [704,"Bowman's Best","TA-BMS","Triple Autographs SuperFractors",1],
  [663,"Bowman Chrome","II-25","International Impact",null]
].map(([id,product,cardNumber,cardSet,copies]) => ({
  id,product:"2024 "+product,cardNumber,cardSet,copies:copies ? String(copies) : ""
}));
const green = {rawSet:"Tyler Black 2024 Topps Update Green Crackle Foilboard /499",
  year:"2024",product:"Topps Update",printRun:"499",matchOptions:[1335,1337]};
const blue = {rawSet:"Tyler Black 2024 Topps Chrome Update Blue RayWave /150",
  year:"2024",product:"Topps Chrome Update",printRun:"150",matchOptions:[1101,1102]};
const triple = {rawSet:"2024 Bowman's Best Tyler Black #TA-BMS",year:"2024",product:"Bowman's Best",
  cardNo:"TA-BMS",matchOptions:[700,701,702,704]};
const blank = {rawSet:"2024 Bowman Chrome Tyler Black",year:"2024",product:"Bowman Chrome"};
const crop = (text,confidence=94) => ({text,confidence,url:"https://example.invalid/photo.jpg"});
const match = (id,fields={}) => ({card:cards.find(c=>c.id===id),score:100,...fields});
function check(p, text, expected, amended) {
  const actual = resolve(p,cards,[crop(text)], title=>title===amended ? match(expected) : null);
  assert.equal(actual?.card?.id,expected,text);
  assert.equal(actual.number,actual.card.cardNumber);
  assert.equal(actual.run,actual.card.copies);
  return actual;
}

test("printed numbers distinguish both paper and Chrome cards without editing the seller title",()=>{
  const title=green.rawSet;
  check(green,"#US-144",1335,title+" #US144");
  check(green,"USI50",1337,title+" #US150");
  check(blue,"USC 124",1101,blue.rawSet+" #USC124");
  check(blue,"#USC174",1102,blue.rawSet+" #USC174");
  const r=check(green,"#US150 TYLER BLACK 037/499",1337,title+" #US150");
  assert.equal(r.serial,"037");
  assert.match(r.reason,/US150/);
  assert.equal(green.rawSet,title);
});

test("the denominator disambiguates triple autographs, preserving the printed serial",()=>{
  check(triple,"TA-BMS /75",700,triple.rawSet+" /75");
  check(triple,"#TA-BMS/50",701,triple.rawSet+" /50");
  check(triple,"No. TA-BMS 8 OF 25",702,triple.rawSet+" 8/25");
  const r=check(triple,"03/50",701,triple.rawSet+" 03/50");
  assert.equal(r.serial,"03");
  assert.match(r.reason,/03\/50/);
});

test("a named card back can confirm a literal code at moderate OCR confidence",()=>{
  const paper=resolve(green,cards,[crop("TYLER BLACK US150",68)],()=>match(1337));
  assert.equal(paper.card.id,1337);
  const chrome=resolve(blue,cards,[crop("TYLER BLACK USC174",78)],()=>match(1102));
  assert.equal(chrome.card.id,1102);
  const same=resolve(green,cards,[crop("Tyler Black"),crop("US150",65)],()=>match(1337));
  assert.equal(same.card.id,1337);
  for (const data of [[crop("US150",68)], [crop("TYLER BLACK US150",64)], [crop("TYLER BLACK USI50",79)],
    [crop("TYLER BLACK US144 US150",78)],[crop("US150",68),{...crop("Tyler Black"),url:"elsewhere"}]])
    assert.equal(resolve(green,cards,data,()=>match(1337)),null);
  assert.equal(resolve(triple,cards,[crop("TYLER BLACK 04/50",75)],()=>match(701)),null);
});

test("a known release without a shortlist needs a printed code and a unique full rematch",()=>{
  check(blank,"II-25",663,blank.rawSet+" #II-25");
  for (const p of [blank,{...blank,product:""},{...blank,year:"2023"},{...blank,cardNo:"US150"}])
    assert.equal(resolve(p,cards,[crop("II-25")],()=>match(663)),null);
  for (const text of ["#25","/50","USI50","II-25 US150","GOLD","TYLER BLACK"])
    assert.equal(resolve(blank,cards,[crop(text)],t=>t===blank.rawSet?null:match(663)),null,text);
});

test("conflicting or weak crops, mismatched titles and multiple subjects cannot be forced through",()=>{
  for (const data of [[crop("US144"),crop("US150")],[crop("US144 USC174")],[crop("US144 /150")],
    [crop("US144 17/499"),crop("US144 19/499")],[crop("US144",79)],[crop("USI44",85)],
    [crop("US144",101)],[crop("US144",NaN)],[crop("US144 TYLER WARREN")],
    [crop("MIKE TROUT #US144")],[crop("US144"),crop("JOHN DOE")]]) {
    assert.equal(resolve(green,cards,data,()=>match(1335)),null,JSON.stringify(data));
  }
  for(const patch of [{conflictingItemIds:true},{conflictingYears:true},{conflictingRuns:true},
    {source:"COMC"},{recordType:"purchase"},{cardNo:"US150"},{matchOptions:[1337]},
    {matchReview:"Check signature type"},{matchReview:"Finish conflicts with the checklist"},
    {rawSet:green.rawSet.replace("Tyler Black","Tyler Warren")}])
    assert.equal(resolve({...green,...patch},cards,[crop("US144")],()=>match(1335)),null);
  for(const extra of ["lot","x2","2 cards","proof","1/1","printing plate","reprint","custom","superfractor"])
    assert.equal(resolve({...green,rawSet:green.rawSet+" "+extra},cards,[crop("US144")],()=>match(1335)),null,extra);
});

test("bad serials, ambiguous finishes and colour-only guesses remain unresolved",()=>{
  for (const text of ["GOLD REFRACTOR","50","TA-BMS","0/50","51/50","03/04/2024","12/50 /25","1/1","/1","PROOF /50"])
    assert.equal(resolve(triple,cards,[crop(text)],()=>match(text.includes("/1")?704:701)),null,text);
  const duplicate={...cards.find(c=>c.id===701),id:705,cardSet:"Another finish"};
  assert.equal(resolve({...triple,matchOptions:[701,705]},cards.concat(duplicate),[crop("12/50")],()=>match(701)),null);
});

test("only active checklist cards and independent exact title matches qualify",()=>{
  for(const result of [null,match(1335,{score:80}),match(1335,{override:true}),
     match(1335,{variantMismatch:true}),match(1337),match(1101)])
    assert.equal(resolve(green,cards,[crop("US144")],()=>result),null);
  for(const patch of [{archived:true},{isTestCard:true},{checklistAliasOf:1},{issueType:"prototype"},
     {isCustom:true},{verification:"unverified"},{cardSet:"Signed Proof"}]) {
    const changed=cards.map(c=>c.id===1335?{...c,...patch}:c);
    assert.equal(resolve(green,changed,[crop("US144")],()=>match(1335)),null);
  }
});

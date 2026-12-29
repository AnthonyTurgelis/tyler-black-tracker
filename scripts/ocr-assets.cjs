// Serve the OCR worker and language data locally. No external scripts or remote model calls.
const fs = require("node:fs");
const path = require("node:path");
const dest = path.resolve(__dirname,"../ocr-v1");
fs.mkdirSync(dest,{recursive:true});
function copy(pkg,file,name=path.basename(file)){
  fs.copyFileSync(path.join(__dirname,"../node_modules",pkg,file),path.join(dest,name));
}
for(const file of ["tesseract.min.js","worker.min.js"]){
  copy("tesseract.js","dist/"+file);
  if (fs.existsSync(path.join(__dirname,"../node_modules/tesseract.js/dist/"+file+".LICENSE.txt")))
    copy("tesseract.js","dist/"+file+".LICENSE.txt");
}
for(const suffix of ["","-simd","-lstm","-simd-lstm"])
  copy("tesseract.js-core","tesseract-core"+suffix+".wasm.js");
copy("@tesseract.js-data/eng","4.0.0_best_int/eng.traineddata.gz");
for(const pkg of ["tesseract.js","tesseract.js-core","@tesseract.js-data/eng"]){
  const base=path.join(__dirname,"../node_modules",pkg);
  const license=fs.readdirSync(base).find(f=>/^licen[sc]e(\.(md|txt))?$/i.test(f));
  if(license)copy(pkg,license,"license-"+path.basename(pkg)+".txt");
}
console.log("Installed local OCR files:",fs.readdirSync(dest).join(", "));

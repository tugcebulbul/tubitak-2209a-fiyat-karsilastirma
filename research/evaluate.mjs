import {readFile,writeFile} from 'node:fs/promises';
import '../extension/core.js';
import {pairs as synthetic} from './fixtures.mjs';
const source = process.argv[2];
const output = process.argv[3];
const pairs = source ? JSON.parse(await readFile(source,'utf8')) : synthetic;
if (!Array.isArray(pairs) || !pairs.length || pairs.some(p => typeof p?.same !== 'boolean' || !p.left?.title || !p.right?.title)) {
  throw new Error('Çift listesi geçersiz. left, right, title ve boolean same alanlarını denetleyin.');
}
function rate(n, d) {return d ? +(n/d).toFixed(4) : null;}
console.log(source ? 'Dosyadan okunan çiftler' : 'SENTETİK GELİŞTİRME KONTROLÜ');
const categories = ['Genel', ...new Set(pairs.map(p => p.left.category ?? 'Belirsiz'))];
const rows = [];
for (const category of categories) {
  const records = category === 'Genel' ? pairs : pairs.filter(p => (p.left.category ?? 'Belirsiz') === category);
  for (const [method, predicate] of [['Başlık',Compare.baseline],['Çok ölçütlü',Compare.match]]) {
    const count = {TP:0,FP:0,FN:0,TN:0};
    for (const item of records) {
      const guess = predicate(item.left,item.right);
      count[guess ? (item.same ? 'TP' : 'FP') : (item.same ? 'FN' : 'TN')]++;
    }
    const {TP,FP,FN,TN} = count;
    rows.push({category,method,n:records.length,...count,accuracy:rate(TP+TN,records.length),
      precision:rate(TP,TP+FP),recall:rate(TP,TP+FN),F1:rate(2*TP,2*TP+FP+FN)});
  }
}
console.table(rows);
if (output) await writeFile(output,JSON.stringify({source:source ?? 'synthetic-development',rows},null,2) + '\n');

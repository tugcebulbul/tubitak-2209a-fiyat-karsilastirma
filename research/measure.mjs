import {readFile,writeFile} from 'node:fs/promises';
import '../extension/core.js';

const [filename,output] = process.argv.slice(2);
if (!filename) throw new Error('Ölçüm verisi JSON dosyası gerekli.');
const {extraction = [], recommendations = [], sus = []} = JSON.parse(await readFile(filename,'utf8'));
const ratio = (numerator,denominator) => denominator ? numerator / denominator : null;
const fields = {available:0,read:0,covered:0,correct:0};
for (const {expected,observed} of extraction) {
  for (const field of new Set([...Object.keys(expected),...Object.keys(observed)])) {
    const available = expected[field] != null, read = observed[field] != null;
    fields.available += Number(available);
    fields.read += Number(read);
    fields.covered += Number(available && read);
    fields.correct += Number(available && read && JSON.stringify(expected[field]) === JSON.stringify(observed[field]));
  }
}
let validIds = 0, validReasons = 0, differsFromCheapest = 0;
for (const {offers,response} of recommendations) {
  const validId = offers.some(offer => offer.id === response?.id);
  const validated = Compare.recommendation(response,offers);
  validIds += Number(validId);
  validReasons += Number(Boolean(validated));
  if (validated && offers.length) differsFromCheapest += Number(validated.id !== offers.reduce((a,b) => a.price <= b.price ? a : b).id);
}
const scores = sus.map(answers => {
  if (!Array.isArray(answers) || answers.length !== 10 || answers.some(value => !Number.isInteger(value) || value < 1 || value > 5)) {
    throw new Error('Her SUS kaydı 1–5 arası 10 tam sayı içermeli.');
  }
  return answers.reduce((sum,value,i) => sum + (i % 2 ? 5 - value : value - 1),0) * 2.5;
});
const report = {extraction:{...fields,accuracy:ratio(fields.correct,fields.read),coverage:ratio(fields.covered,fields.available)},
  ai:{responses:recommendations.length,validIds,validReasons,differsFromCheapest,
    validIdRate:ratio(validIds,recommendations.length),validReasonRate:ratio(validReasons,recommendations.length)},
  sus:{participants:scores.length,scores,mean:ratio(scores.reduce((a,b) => a+b,0),scores.length)}};
const json = JSON.stringify(report,null,2) + '\n';
if (output) await writeFile(output,json);
else process.stdout.write(json);

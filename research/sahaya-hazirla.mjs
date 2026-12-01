import {writeFile} from 'node:fs/promises';

const output = process.argv[2];
if (!output) throw new Error('Çıktı dosyasının adını belirtin.');
const slots = ['phone','shoe','care'].flatMap(category => Array.from({length:30},(_,i) => ({
  id: category + '-' + (i + 1), plannedGroup:i < 15 ? 'same' : 'different',
  left:{category,title:null,productUrl:null,collectedAt:null,variantAttributes:{}},
  right:{category,title:null,productUrl:null,collectedAt:null,variantAttributes:{}},
  reviewer1:null,reviewer2:null,advisor:null,same:null
})));
await writeFile(output,JSON.stringify(slots,null,2) + '\n',{flag:'wx'});

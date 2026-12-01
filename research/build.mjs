import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
const source = new URL('../extension/', import.meta.url);
const output = new URL('../build/firefox/', import.meta.url);
await mkdir(output, {recursive:true});
await cp(source, output, {recursive:true});
const manifest = JSON.parse(await readFile(new URL('manifest.json',source),'utf8'));
manifest.background = {scripts:['background.js']};
manifest.browser_specific_settings = {gecko:{id:'fiyat-karsilastirma-2209a@example.invalid',
  data_collection_permissions:{required:['none'],optional:['websiteContent']}}};
await writeFile(new URL('manifest.json',output),JSON.stringify(manifest,null,2) + '\n');
console.log('Firefox paketi build/firefox klasöründe hazır.');
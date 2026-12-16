#!/usr/bin/env node
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { listChains, planRegistration, makeReceipt } from './routes.mjs';
import { receiptSchema } from './schemas.mjs';

const help=`konbini-print stores [--json]
konbini-print plan --store <チェーン> [--paper A4|B5|B4|A3] [--color mono|color] [--json]
konbini-print receipt [--qr-file <公式のPNG/JPEG>] [--json] < receipt.json
konbini-print mcp-config

plan はブラウザ用の手順を返すだけで、アップロードしません。
receipt は公式ページで取得済みの結果だけを整形します。`;
const common={json:{type:'boolean'}};
const output=(data,pretty,json)=>console.log(json?JSON.stringify(data,null,2):pretty);
const argsFor=(args,options)=>parseArgs({args,options:{...common,...options}}).values;
async function readReceipt() {
  const parts=[]; let size=0;
  for await(const p of process.stdin){
    size+=p.byteLength;
    if(size>3*1024*1024)throw new Error('入力は3 MiBまでです。');
    parts.push(p);
  }
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}
  catch{throw new Error('標準入力には発券結果のJSONを渡してください。');}
}
async function run([command,...args]) {
  if (!command||command==='--help'||command==='-h') return console.log(help);
  if(command==='stores'){
    const o=argsFor(args,{});
    const chains=listChains();
    return output({chains},chains.map(x=>`${x.id}\t${x.name}\t${x.service}`).join('\n'),o.json);
  }
  if(command==='plan'){
    const o=argsFor(args,{store:{type:'string'},paper:{type:'string'},color:{type:'string'}});
    if(!o.store)throw new Error('--store で印刷するチェーンを1つ指定してください。');
    const p=planRegistration({chain:o.store,paperSize:o.paper,colorMode:o.color});
    return output(p,[`${p.route.name} → ${p.route.service}`,p.route.url,
      `希望: ${p.settings.paperSize??'用紙指定なし'} / ${p.settings.colorMode??'色指定なし'}`,
      '未登録。ブラウザで指定できる項目だけ設定してください。'].join('\n'),o.json);
  }
  if(command==='receipt'){
    const o=argsFor(args,{'qr-file':{type:'string'}});
    const raw=await readReceipt();
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('発券結果はJSONオブジェクトで指定してください。');
    if(o['qr-file']){
      if(raw.qr)throw new Error('QR画像はJSONまたは --qr-file のどちらか一方で指定してください。');
      const file=o['qr-file']; const st=await stat(file);
      if(!st.isFile()||st.size>2*1024*1024)throw new Error('QR画像は2 MiB以下のファイルを指定してください。');
      const ext=extname(file).toLowerCase();
      if(!['.png','.jpg','.jpeg'].includes(ext))throw new Error('公式QR画像はPNGまたはJPEGを指定してください。');
      raw.qr={mimeType:ext==='.png'?'image/png':'image/jpeg',data:(await readFile(file)).toString('base64')};
    }
    const parsed=receiptSchema.safeParse(raw);
    if(!parsed.success)throw new Error('発券結果の項目または形式が不正です。');
    const receipt=makeReceipt(parsed.data);
    return output(receipt,[`${receipt.chain}: ${receipt.numberLabel} ${receipt.code}`,
      `印刷状態: ${receipt.readiness}`,`期限: ${receipt.expiresAtJst??'未確認'}`,
      `QR: ${receipt.qrStatus}`].join('\n'),o.json);
  }
  if(command==='mcp-config'){
    argsFor(args,{});
    return console.log(JSON.stringify({mcpServers:{'konbini-print':{
      command:process.execPath,args:[fileURLToPath(new URL('./server.mjs',import.meta.url))],
    }}},null,2));
  }
  throw new Error('不明なコマンドです。--help を確認してください。');
}
try{await run(process.argv.slice(2));}
catch(e){console.error(e.message);process.exitCode=1;}

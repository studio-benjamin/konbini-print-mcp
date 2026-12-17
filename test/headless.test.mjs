import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { extractSharpReceipt, registerHeadless, runSharp, waitSharpFileReady } from '../headless.mjs';

test('extract a displayed number and date, never invent either',()=>{
  assert.deepEqual(extractSharpReceipt('ユーザー番号：ＳＢ０００００００１\n有効期限：2027年1月5日 12:45\n印刷できます'),
    {code:'SB00000001',expiresAtJst:'2027年1月5日 12:45'});
  assert.equal(extractSharpReceipt('ユーザー番号\nSB00000001').expiresAtJst,null);
  assert.equal(extractSharpReceipt('ユーザー番号\nSB00000001\n2026-12-25 09時頃まで').expiresAtJst,'2026-12-25 09時頃');
  assert.throws(()=>extractSharpReceipt('注記 SB00000001'));
});
test('refuses unsupported stores, missing consent and missing MCP root before reading any file',async()=>{
  const p={chain:'ファミマ',file:'/fake.pdf',confirmUpload:true,acceptTerms:true};
  await assert.rejects(registerHeadless({...p,chain:'セブン'}),/非対応/);
  await assert.rejects(registerHeadless({...p,acceptTerms:false}),/同意/);
  await assert.rejects(registerHeadless(p,{mcp:true}),/UPLOAD_ROOT/);
  await assert.rejects(registerHeadless({...p,file:'relative.pdf'}),/絶対パス/);
});
const fixture=`<!doctype html><meta charset="utf-8">
<label><input type="radio" id="agreement" onchange="pick.disabled=false">同意する</label>
<input id="pdf" type="file" hidden onchange="settings.hidden=false">
<button id="pick" disabled onclick="pdf.click()">ファイルを選択</button>
<div id="settings" hidden><select aria-label="用紙"><option>B5</option><option>A4</option></select>
<button onclick="if(settings.querySelector('select').value==='A4'&&pdf.files.length===1) result.hidden=false">ファイルを登録</button></div>
<div id="result" hidden><p>印刷できます</p><p>ユーザー番号</p><p>SB00000001</p>
<p>有効期限：2027/01/05 12:45</p><button onclick="qr.hidden=false">QRコードを表示</button>
<a id="qr" hidden download="fixture.png" href="/qr">QRコードを保存</a></div>`;
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+pBsYAAAAASUVORK5CYII=';
test('headless browser runs the fixture through file chooser, paper, result and QR download',
 {skip:!process.env.KONBINI_TEST_CHROMIUM}, async()=>{
  const server=createServer((req,res)=>{
    if(req.url==='/qr'){
      res.setHeader('Content-Type','image/png'); return res.end(Buffer.from(png,'base64'));
    }
    res.setHeader('Content-Type','text/html; charset=utf-8'); res.end(fixture);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await chromium.launch({headless:true,executablePath:process.env.KONBINI_TEST_CHROMIUM});
    const page=await browser.newPage({acceptDownloads:true});
    const stages=[];
    const res=await runSharp(page,`http://127.0.0.1:${server.address().port}/`,
      {name:'fixture.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n')},
      {paperSize:'A4',colorMode:'mono'},()=>stages.push('select'),()=>stages.push('register'));
    assert.deepEqual(stages,['select','register']);
    assert.deepEqual(res,{code:'SB00000001',expiresAtJst:'2027/01/05 12:45',qr:{mimeType:'image/png',data:png},qrSource:'official_download',paperSize:'A4',colorMode:null});
    await page.setContent('<p>ステータスが「印刷できます」になりましたら、店舗で印刷してください。</p><p>展開失敗: fixture.pdf</p>');
    await assert.rejects(waitSharpFileReady(page),/展開に失敗/);
  } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
});

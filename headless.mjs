import { open, realpath, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, relative } from 'node:path';
import { makeReceipt, planRegistration } from './routes.mjs';

const ORIGIN = 'https://networkprint.ne.jp';
const MAX_PDF = 10_000_000;
const MAX_QR = 2 * 1024 * 1024;
let active = false;

export function extractSharpReceipt(text) {
  const src = text.normalize('NFKC');
  const field = src.match(/ユーザー番号[：:\s]*([A-Z0-9]{10})(?![A-Z0-9])/i);
  if (!field) throw new Error('画面にユーザー番号がありません。');
  const expiresAtJst = src.match(/(?:プリント|印刷|有効|保存|利用)?期限[：:\s]*(\d{4}(?:[年./-])\d{1,2}(?:[月./-])\d{1,2}日?(?:[ \t]+\d{1,2}[:時]\d{2}分?)?)/)?.[1] ?? null;
  const displayedDeadline = src.match(/(?:^|\n)\s*(\d{4}-\d{2}-\d{2}[ \t]+\d{1,2}時(?:\d{1,2}分)?頃)まで(?=\s|$)/m)?.[1] ?? null;
  return { code:field[1], expiresAtJst:expiresAtJst??displayedDeadline };
}

async function readPdf(path, allowedRoot) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('PDFを絶対パスで指定してください。');
  const file = await realpath(path);
  if (extname(file).toLowerCase() !== '.pdf') throw new Error('ヘッドレス発券はPDFのみ対応です。');
  if (allowedRoot) {
    const rel = relative(await realpath(allowedRoot),file);
    if (!rel || isAbsolute(rel) || rel === '..' || rel.startsWith('../') || rel.startsWith('..\\')) {
      throw new Error('許可されたフォルダ内のPDFを指定してください。');
    }
  }
  const fh = await open(file);
  try {
    const st = await fh.stat();
    if (!st.isFile() || st.size < 8 || st.size > MAX_PDF) throw new Error('10 MB以下のPDFを指定してください。');
    const buffer = Buffer.alloc(st.size);
    const { bytesRead } = await fh.read(buffer,0,buffer.length,0);
    if (bytesRead !== buffer.length || !/^%PDF-1\.[3-7]/.test(buffer.subarray(0,8).toString())) throw new Error('対応PDF（1.3〜1.7）ではありません。');
    if ((await fh.stat()).mtimeMs !== st.mtimeMs) throw new Error('PDFの読み取り中に変更がありました。');
    return { name:basename(file), mimeType:'application/pdf', buffer };
  } finally { await fh.close(); }
}

const named = (page,name) => page.getByRole('button',{name,exact:true})
  .or(page.getByRole('link',{name,exact:true})).or(page.getByText(name,{exact:true})).filter({visible:true}).first();
async function option(page, pattern) {
  const control=page.getByRole('radio',{name:pattern}).or(page.getByRole('button',{name:pattern})).filter({visible:true}).first();
  if (await control.count()) { await control.click(); return true; }
  for (const select of await page.locator('select:visible').all()) {
    const matches=(await select.locator('option').allTextContents()).filter(x=>pattern.test(x.trim()));
    if (matches.length === 1) { await select.selectOption({label:matches[0]}); return true; }
  }
  return false;
}

export async function selectSharpPaper(page, size) {
  const pattern=new RegExp('^'+size+'(?:[ 　（(]|$)');
  // Sharp Lite renders its paper picker as a custom combobox, with a hidden
  // native select. Use the visible option and confirm the displayed value.
  const group=page.locator('section').filter({has:page.getByText('用紙サイズ',{exact:true})});
  const combo=group.locator('[role="combobox"][aria-haspopup="listbox"]').filter({visible:true});
  if (await combo.count() === 1) {
    const selected=combo.locator('.v-select__selection-text');
    if (await selected.count() && pattern.test((await selected.innerText()).trim())) return true;
    await combo.click();
    const menuId=await combo.getAttribute('aria-controls');
    if (!menuId || !/^[a-zA-Z0-9_-]+$/.test(menuId)) return false;
    const target=page.locator('#'+menuId).getByRole('option',{name:pattern}).filter({visible:true});
    await target.first().waitFor({timeout:4_000});
    if (await target.count() !== 1) return false;
    await target.click();
    return pattern.test((await selected.innerText()).trim());
  }
  return option(page,pattern);
}

async function checkedDownload(download) {
  const p=await download.path();
  if (!p || (await stat(p)).size>MAX_QR) throw new Error('公式画像のダウンロードに失敗しました。');
  const fh=await open(p);let bytes;
  try {bytes=await fh.readFile();}finally{await fh.close();}
  const png=bytes.length>=45 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && bytes.subarray(12,16).toString()==='IHDR';
  const jpg=bytes.length>=16 && bytes[0]===255 && bytes[1]===216 && bytes.at(-2)===255 && bytes.at(-1)===217;
  // Some browser configurations download an HTML page instead of the image.
  if (!png && !jpg) throw new Error('提供元から画像以外が返されました。');
  return {mimeType:png?'image/png':'image/jpeg',data:bytes.toString('base64'),source:'official_download'};
}

async function officialQr(page) {
  await named(page,'QRコードを表示').click({timeout:7_000});
  const picture=page.locator('img[src^="blob:"]').filter({visible:true});
  const save=page.locator('#registerQrImageButton');
  try {
    const vendorButton=await save.count()===1 && !(await save.isDisabled());
    const vendorLink=await page.getByRole('link',{name:'QRコードを保存',exact:true}).count()===1;
    if (vendorButton || vendorLink) {
      const wait=page.waitForEvent('download',{timeout:4_000});wait.catch(()=>{});
      await named(page,'QRコードを保存').click({timeout:3_000});
      return await checkedDownload(await wait);
    }
  } catch { /* An HTML response or disabled save can still leave the official image visible. */ }
  await picture.first().waitFor({timeout:6_000});
  if (await picture.count()!==1) throw new Error('公式QR画像を画面で特定できません。');
  const geometry=await picture.evaluate(e=>{
    const r=e.getBoundingClientRect();
    const clear=[0.2,0.5,0.8].every(x=>[0.2,0.5,0.8].every(y=>
      document.elementFromPoint(r.x+r.width*x,r.y+r.height*y)===e));
    return {w:e.naturalWidth,h:e.naturalHeight,clear};
  });
  if (!geometry.clear || geometry.w<128 || geometry.w!==geometry.h) throw new Error('公式QRの表示が隠れているか不明瞭です。');
  const png=await picture.screenshot({type:'png',scale:'device'});
  if (png.length>MAX_QR) throw new Error('公式QR画像が大きすぎます。');
  return {mimeType:'image/png',data:png.toString('base64'),source:'official_display'};
}

export async function waitSharpFileReady(page) {
  const ready=page.getByText('印刷できます',{exact:true}).filter({visible:true});
  const failed=page.getByText(/^(?:展開失敗|変換失敗)(?:[：:\s]|$)/).filter({visible:true});
  await ready.or(failed).first().waitFor({timeout:45_000});
  if (await failed.count()) throw new Error('シャープがPDFの展開に失敗しました。番号があっても印刷できません。');
  if (!(await ready.count())) throw new Error('印刷可能な状態を確認できません。');
}

// Uses public, visible controls only; origin is fixed, never accepted from tool input.
// Separate from launching Chromium so the same workflow can be tested on an offline fixture.
export async function runSharp(page, url, pdf, settings, onFileSelected, onRegister) {
  const origin=new URL(url).origin;
  const guard=()=>{if(new URL(page.url()).origin !== origin) throw new Error('提供元の画面から移動したため中止しました。');};
  const response=await page.goto(url,{waitUntil:'domcontentloaded'});
  guard();
  if (!response?.ok()) throw new Error('提供元の登録画面にアクセスできません。');
  const agreement=page.locator('#agreement');
  if (!await agreement.isChecked()) await page.getByText('同意する',{exact:true}).filter({visible:true}).first().click();
  if (!await agreement.isChecked()) throw new Error('提供元の同意状態を確認できませんでした。');
  const pick=named(page,'ファイルを選択');
  const chooserPromise=page.waitForEvent('filechooser',{timeout:10_000});
  chooserPromise.catch(()=>{});
  await pick.click();
  const chooser=await chooserPromise;
  guard();
  onFileSelected();
  await chooser.setFiles(pdf);
  await named(page,'ファイルを登録').waitFor({timeout:20_000});
  guard();
  const paperSize=await selectSharpPaper(page,settings.paperSize)?settings.paperSize:null;
  if (!paperSize) throw new Error('指定用紙を画面で確定できませんでした。');
  const colorMode=settings.colorMode && await option(page,settings.colorMode==='mono'?/^(白黒|モノクロ)$/:/^カラー$/) ? settings.colorMode : null;
  guard();
  onRegister();
  await named(page,'ファイルを登録').click();
  await waitSharpFileReady(page);
  guard();
  const {code,expiresAtJst}=extractSharpReceipt(await page.locator('body').innerText());
  let qr;
  let qrSource=null;
  try {const found=await officialQr(page); qrSource=found.source; qr={mimeType:found.mimeType,data:found.data};} catch { /* code remains usable */ }
  return {code,expiresAtJst,qr,qrSource,paperSize,colorMode};
}

export async function registerHeadless(input,{ allowedRoot, mcp=false }={}) {
  const plan=planRegistration(input);
  if (plan.route.provider!=='sharp') throw new Error('この店舗はまだヘッドレス非対応です。既存のブラウザ手順を使ってください。');
  if (input.confirmUpload!==true || input.acceptTerms!==true) throw new Error('送信先・PDFの確認と、利用規約・個人情報の取り扱いへの同意が必要です。');
  if (mcp && !allowedRoot) throw new Error('MCPサーバーに KONBINI_PRINT_UPLOAD_ROOT を設定してください。');
  if (active) throw new Error('別の発券を実行中です。二重登録を避けるため待ってください。');
  active=true;
  let browser, selected=false, registered=false;
  try {
    const pdf=await readPdf(input.file,allowedRoot);
    let chromium;
    try {({chromium}=await import('playwright'));browser=await chromium.launch({headless:true});}
    catch {throw new Error('Chromiumを起動できません。npx playwright install chromium を実行してください。');}
    const context=await browser.newContext({acceptDownloads:true,locale:'ja-JP'});
    const page=await context.newPage();
    page.setDefaultTimeout(10_000);
    // Refuse cross-origin navigation in this upload session.
    await context.route('**/*',route=>{
      const req=route.request();
      if (req.isNavigationRequest() && new URL(req.url()).origin!==ORIGIN) return route.abort();
      // Do not send POST bodies to any other origin.
      if (req.method()!=='GET' && req.method()!=='HEAD' && new URL(req.url()).origin!==ORIGIN) return route.abort();
      return route.continue();
    });
    const data=await runSharp(page,plan.route.url,pdf,{paperSize:plan.settings.paperSize??'A4',colorMode:plan.settings.colorMode},
      ()=>{selected=true;},()=>{registered=true;});
    const qrUnavailableReason='公式QRを取得できませんでした。店頭で番号を入力してください。';
    const receiptInput={chain:plan.route.name,code:data.code,expiresAtJst:data.expiresAtJst,readiness:'ready'};
    let receipt,qr=data.qr;
    if (qr) {try {receipt=makeReceipt({...receiptInput,qr});} catch {qr=undefined;}}
    receipt??=makeReceipt({...receiptInput,qrUnavailableReason});
    return {receipt:{...receipt,...(qr?{qrStatus:data.qrSource}:{}),paperSize:data.paperSize,
      colorMode:data.colorMode,requestedColorMode:plan.settings.colorMode},qr};
  } catch(e) {
    if (registered && e?.message?.includes('展開に失敗')) throw new Error(e.message+' 自動再送しません。');
    if (selected) throw new Error(registered
      ? '登録操作後、印刷可能な番号を確認できませんでした。登録済みの可能性があるため自動再送しません。'
      : e?.message==='指定用紙を画面で確定できませんでした。'
        ? 'PDF選択後、指定用紙を画面で確定できませんでした。自動再送しません。'
        : 'PDF選択後、登録ボタンや確認画面を確定できませんでした。自動再送しません。');
    if (e?.name==='TimeoutError') throw new Error('提供元の登録画面を操作できませんでした。認証・検証は迂回しません。');
    throw e;
  } finally {
    await browser?.close().catch(()=>{});
    active=false;
  }
}

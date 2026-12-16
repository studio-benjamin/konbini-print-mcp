import { planSchema } from './schemas.mjs';
const sharp = {
  provider: 'sharp', service: 'シャープ ネットワークプリント',
  url: 'https://networkprint.ne.jp/Lite/start?lang=jajp',
  guide: 'https://smj.jp.sharp/bs/networkprint/lite.html',
  numberLabel: 'ユーザー番号', officialQr: 'available',
  storeMenu: 'ネットワークプリント',
};
const kyocera = {
  provider: 'kyocera', service: 'KYOCERA Anytime Print',
  url: 'https://jp.anytime-print.com/',
  guide: 'https://www.kyoceradocumentsolutions.co.jp/solution/multicopy/features-networkprint.html',
  numberLabel: 'プリントコード', officialQr: 'not_verified',
  storeMenu: 'ネットワークプリント',
};
const seven = {
  provider: 'fujifilm', service: 'かんたんnetprint',
  url: 'https://www.printing.ne.jp/support/lite/index.html',
  guide: 'https://www.printing.ne.jp/support/lite/guide/guide.html',
  numberLabel: 'プリント予約番号', officialQr: 'available',
  storeMenu: 'ネットプリント',
};
const make = (id, name, aliases, provider, qrAtStore = 'documented') => ({
  id, name, aliases, ...provider, qrAtStore,
});
export const chains = [
  make('seven-eleven', 'セブン-イレブン', ['seven', 'セブン', 'セブンイレブン', '7-eleven'], seven),
  make('familymart', 'ファミリーマート', ['ファミマ', 'family mart'], sharp),
  make('lawson', 'ローソン', [], sharp),
  make('ministop', 'ミニストップ', [], sharp, 'confirm_reader'),
  make('poplar', 'ポプラグループ', ['ポプラ', 'poplar'], sharp, 'confirm_reader'),
  make('daily-yamazaki', 'デイリーヤマザキ', ['デイリー', 'daily yamazaki'], kyocera, 'not_verified'),
  make('seicomart', 'セイコーマート', ['セコマ', 'secoma'], kyocera, 'not_verified'),
];
const norm = s => s.normalize('NFKC').trim().toLowerCase().replace(/[\s\u2010-\u2015\u2212-]/gu, '');
const out = ({aliases, ...chain}) => chain;
export function listChains() { return chains.map(out); }
export function routeFor(value) {
  const key = norm(value);
  const m = chains.find(x => [x.id,x.name,...x.aliases].some(s=>norm(s)===key));
  if (!m) throw new Error('未対応のチェーンです。list_convenience_stores を確認してください。');
  return out(m);
}
export function planRegistration(input) {
  const parsed=planSchema.safeParse(input);
  if(!parsed.success)throw new Error('チェーン、用紙または色の指定を確認してください。');
  const {chain,paperSize,colorMode}=parsed.data;
  return {route:routeFor(chain),settings:{paperSize:paperSize??null,colorMode:colorMode??null},
    settingsStatus:'requested_only',next:'client_browser',uploaded:false};
}
export function makeReceipt({ chain, code, expiresAtJst, readiness, qr, qrUnavailableReason }) {
  const route=routeFor(chain);
  const value=code.normalize('NFKC').trim().toUpperCase();
  const valid=route.provider==='sharp'?/^[A-Z0-9]{10}$/:/^[A-Z0-9]{8}$/;
  if (!valid.test(value)) throw new Error('番号の形式が提供元と一致しません。発行画面の番号を確認してください。');
  if (qr && route.officialQr !== 'available') throw new Error('公式の店頭用QRを確認できない経路です。コードのみ返します。');
  if (qr && qrUnavailableReason) throw new Error('QR画像と取得できない理由は同時に指定できません。');
  if (!qr && route.officialQr==='available' && !qrUnavailableReason) throw new Error('取得した公式QRか、取得できなかった理由を指定してください。');
  if (qr) {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(qr.data) || qr.data.length % 4 !== 0) throw new Error('QR画像のBase64が不正です。');
    const p=Buffer.from(qr.data,'base64');
    if (p.length > 2*1024*1024) throw new Error('QR画像は2 MiB以下にしてください。');
    const png=p.length>=45&&p.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&p.subarray(12,16).toString()==='IHDR';
    const jpg=p.length>=16&&p[0]===255&&p[1]===216&&p.at(-2)===255&&p.at(-1)===217;
    if (!(qr.mimeType==='image/png'?png:jpg)) throw new Error('QR画像の形式が一致しません。');
  }
  return {
    type:'provider-receipt', chain:route.name, provider:route.service, code:value,
    numberLabel:route.numberLabel, readiness, expiresAtJst, storeMenu:route.storeMenu,
    qrStatus:qr?'provided_by_caller':route.officialQr==='not_verified'?'not_verified':'unavailable',
    ...(qrUnavailableReason?{qrUnavailableReason}:{}), qrAtStore:route.qrAtStore,
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { listChains, routeFor, makeReceipt } from '../routes.mjs';

const qr={mimeType:'image/png', data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD6sAAAAASUVORK5CYII='};
const base={code:'TEST123456',expiresAtJst:'期限表示のテスト値',readiness:'ready',chain:'ファミマ'};
test('seven distinct storefront routes; common Japanese aliases',()=>{
  assert.equal(new Set(listChains().map(x=>x.id)).size,7);
  assert.equal(routeFor('セブン‐イレブン').provider,'fujifilm');
  assert.equal(routeFor('ミニストップ').provider,'sharp');
  assert.equal(routeFor('ポプラ').provider,'sharp');
  assert.equal(routeFor('セコマ').provider,'kyocera');
  assert.equal(routeFor('デイリー').provider,'kyocera');
  assert.throws(()=>routeFor('unknown'));
});
test('receipt never upgrades readiness, invents QR, or guesses expiration',()=>{
  assert.throws(()=>makeReceipt(base),/QR/);
  const r=makeReceipt({...base,readiness:'processing',expiresAtJst:null,qrUnavailableReason:'提供元が変換中'});
  assert.equal(r.readiness,'processing');
  assert.equal(r.expiresAtJst,null);
  assert.equal(r.qrStatus,'unavailable');
  assert.throws(()=>makeReceipt({...base,qr:{...qr,mimeType:'image/jpeg'}}));
  assert.throws(()=>makeReceipt({...base,code:'1234',qr}));
  assert.throws(()=>makeReceipt({...base,chain:'セコマ',qr}));
  assert.equal(makeReceipt({...base,chain:'セコマ',code:'TEST1234'}).qrStatus,'not_verified');
});
test('real MCP stdio: discovery, route, code and image result',async t=>{
  const client=new Client({name:'stdio-test',version:'0.0.0'});
  const transport=new StdioClientTransport({command:process.execPath,args:['server.mjs']});
  t.after(async()=>{await client.close();});
  await client.connect(transport);
  assert.equal((await client.listTools()).tools.length,3);
  const roster=await client.callTool({name:'list_convenience_stores',arguments:{}});
  assert.equal(roster.structuredContent.chains.length,7);
  const plan=await client.callTool({name:'plan_print_registration',arguments:{chain:'ファミマ'}});
  assert.equal(plan.structuredContent.route.provider,'sharp');
  assert.equal(plan.structuredContent.uploaded,false);
  const out=await client.callTool({name:'format_print_receipt',arguments:{...base,qr}});
  assert.equal(out.structuredContent.code,'TEST123456');
  assert.equal(out.content[1].type,'image');
  assert.equal(out.content[1].data,qr.data);
  const miss=await client.callTool({name:'plan_print_registration',arguments:{chain:'unknown'}});
  assert.equal(miss.isError,true);
});

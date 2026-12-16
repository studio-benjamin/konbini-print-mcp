import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const run=(args,input)=>spawnSync(process.execPath,['cli.mjs',...args],{encoding:'utf8',input});
test('CLI requires a selected chain and rejects unsupported paper',()=>{
  assert.equal(run(['plan']).status,1);
  const bad=run(['plan','--store','ファミマ','--paper','X0']);
  assert.equal(bad.status,1);
  assert.equal(bad.stdout,'');
});
test('CLI prints valid JSON without login, uploads or QR payloads',()=>{
  const list=JSON.parse(run(['stores','--json']).stdout);
  assert.equal(list.chains.length,7);
  const p=JSON.parse(run(['plan','--store','ファミマ','--paper','A4','--color','mono','--json']).stdout);
  assert.deepEqual(p.settings,{paperSize:'A4',colorMode:'mono'});
  assert.equal(p.uploaded,false);
  const receipt=JSON.parse(run(['receipt','--json'],JSON.stringify({chain:'セコマ',code:'TEST1234',expiresAtJst:null,readiness:'unconfirmed'})).stdout);
  assert.equal(receipt.qrStatus,'not_verified');
  assert.equal(receipt.readiness,'unconfirmed');
  assert.equal(receipt.qr,undefined);
  assert.equal(JSON.parse(run(['mcp-config']).stdout).mcpServers['konbini-print'].command,process.execPath);
});

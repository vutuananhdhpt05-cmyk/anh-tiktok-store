import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { productionConfig, ensureAdministrator } from '../scripts/start-production.mjs';
import { openDatabase } from '../backend/database.mjs';
import { createStoreServer } from '../server.mjs';

test('production config requires HTTPS and durable storage, resolves hosted domain', () => {
  const base={APP_ORIGIN:'https://shop.example.test',STORE_DATA_DIR:path.join(os.tmpdir(),'store-test')};
  assert.equal(productionConfig(base).host,'0.0.0.0');
  assert.equal(productionConfig({...base,APP_ORIGIN:'',RAILWAY_PUBLIC_DOMAIN:'shop.up.railway.app'}).origin,'https://shop.up.railway.app');
  for (const APP_ORIGIN of ['http://shop.example.test','https://shop.example.test/','https://user:pass@shop.example.test']) assert.throws(()=>productionConfig({...base,APP_ORIGIN}));
  assert.throws(()=>productionConfig({...base,STORE_DATA_DIR:'relative-data'}));
  assert.throws(()=>productionConfig({...base,RAILWAY_ENVIRONMENT_ID:'test'}),/volume/);
  assert.throws(()=>productionConfig({...base,PORT:'not-a-port'}));
});

test('production bootstrap preserves existing admin and health probes cannot access store routes', async () => {
  const dir=await mkdtemp(path.join(os.tmpdir(),'anh-deployment-test-'));
  let app;
  try {
    await assert.rejects(ensureAdministrator(dir,{}));
    assert.equal(await ensureAdministrator(dir,{ADMIN_NAME:'Deployment Test',ADMIN_EMAIL:'deploy@example.test',ADMIN_PASSWORD:'Deploy-Test-4821'}),true);
    assert.equal(await ensureAdministrator(dir,{ADMIN_NAME:'Replacement',ADMIN_EMAIL:'other@example.test',ADMIN_PASSWORD:'Other-Test-4821'}),false);
    const db=openDatabase(path.join(dir,'store.sqlite'));
    assert.equal(db.admin().email,'deploy@example.test');db.close();
    app=createStoreServer({dataDir:dir,production:true,secureCookie:true,publicOrigin:'https://shop.example.test',mailOptions:{env:{}}});
    await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
    const base=`http://127.0.0.1:${app.server.address().port}`;
    const health=await fetch(base+'/health',{headers:{Host:'healthcheck.railway.app'}});
    assert.equal(health.status,200);assert.deepEqual(await health.json(),{ok:true});
    assert.equal((await fetch(base+'/api/products',{headers:{Host:'healthcheck.railway.app'}})).status,403);
    assert.equal((await fetch(base+'/.env',{headers:{Host:'shop.example.test'}})).status,403);
  } finally { if(app)await app.close();await rm(dir,{recursive:true,force:true}); }
});

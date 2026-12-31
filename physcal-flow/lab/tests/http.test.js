import test from 'node:test'
import assert from 'node:assert/strict'
import {service} from '../server.js'

test('Production build serves only its assets, manifest-free and read-only', async t=>{
  const srv=service()
  await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve))
  t.after(()=>srv.close())
  const get=(p,options)=>fetch('http://127.0.0.1:'+srv.address().port+p,options)
  const page=await get('/')
  assert.equal(page.status,200)
  const html=await page.text()
  const assets=[...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)]
  assert.ok(assets.length>=2)
  for(const [,path] of assets) {
    const response=await get(path,{method:'HEAD'})
    assert.equal(response.status,200)
    assert.match(response.headers.get('cache-control'),/immutable/)
  }
  assert.match(await (await get('/licenses.txt')).text(),/cannon-es/)
  assert.equal(await (await get('/healthz')).text(),'ok')
  assert.equal((await get('/index.html?reload')).status,200)
  for(const path of ['/package.json','/src/main.js','/video.mov','/.env','/server.js','/assets/no.js'])
    assert.equal((await get(path)).status,404)
  assert.equal((await get('/',{method:'POST'})).status,405)
})

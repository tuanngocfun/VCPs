import {createServer} from 'node:http'
import {readFileSync, readdirSync} from 'node:fs'
import {extname} from 'node:path'
import {fileURLToPath} from 'node:url'

const types = {'.txt':'text/plain; charset=utf-8','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2'}

export function service() {
  const dir = new URL('./dist/',import.meta.url)
  const entries = ['index.html','mark.svg','licenses.txt',...readdirSync(new URL('assets/',dir)).map(n=>'assets/'+n)]
  const files = new Map(entries.filter(p=>types[extname(p)]).map(p=>[
    '/'+p, [types[extname(p)],readFileSync(new URL(p,dir))],
  ]))
  files.set('/', files.get('/index.html'))
  files.set('/healthz',['text/plain',Buffer.from('ok')])
  return createServer((req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
    if(!['GET','HEAD'].includes(req.method)){
      res.writeHead(405,{Allow:'GET, HEAD'});res.end();return
    }
    const path=req.url.split('?')[0]
    const match=files.get(path)
    if(!match){res.writeHead(404);res.end();return}
    const [type,body]=match
    res.writeHead(200,{'Content-Type':type,'Content-Length':body.length,
      'Cache-Control':path.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache'})
    res.end(req.method==='HEAD'?undefined:body)
  })
}
if (process.argv[1]===fileURLToPath(import.meta.url)){
  const server=service()
  server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>{
    console.log('PhysCal listening on port '+server.address().port)
  })
  process.on('SIGTERM',()=>server.close())
}

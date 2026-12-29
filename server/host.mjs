// Zero-dependency companion for a private Tamaya parlor. Node 24 or newer.
// node server/start.mjs [--bind 127.0.0.1] [--port 8787] [--data ./tamaya.sqlite]
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { accountRequest } from './account.mjs';
import { servePool } from '../pool-service/lib/service.mjs';

class Stmt{
  constructor(db,sql,values=[]){this.db=db;this.sql=sql;this.values=values}
  bind(...args){return new Stmt(this.db,this.sql,args)}
  first(){return this.db.prepare(this.sql).get(...this.values)}
  run(){
    const p=this.db.prepare(this.sql);
    if(/^SELECT/.test(this.sql)||/\bRETURNING\b/.test(this.sql))return {results:p.all(...this.values),meta:{changes:0}};
    const result=p.run(...this.values);return {results:[],meta:{changes:result.changes}};
  }
}
export class Store{
  constructor(filename,sql) {
    this.handle=new DatabaseSync(filename);
    this.handle.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3500; PRAGMA synchronous=FULL');
    if(this.handle.prepare("SELECT name FROM pragma_table_info('accounts') WHERE name='role'").get())
      sql=sql.replace(/ALTER TABLE `accounts` ADD `role`[^;]+;/,'');
    if(this.handle.prepare("SELECT name FROM pragma_table_info('players') WHERE name='edited_balance'").get())
      sql=sql.replace(/ALTER TABLE `players` ADD `edited_balance`[^;]+;/,'');
    this.handle.exec(sql.replaceAll('CREATE TABLE ','CREATE TABLE IF NOT EXISTS ').replaceAll('CREATE UNIQUE INDEX ','CREATE UNIQUE INDEX IF NOT EXISTS '));
  }
  prepare(sql){return new Stmt(this.handle,sql)}
  async batch(stmts){
    this.handle.exec('BEGIN IMMEDIATE');
    try{
      const results=stmts.map(s=>s.run());
      this.handle.exec('COMMIT');
      return results;
    }catch(e){
      this.handle.exec('ROLLBACK');throw e;
    }
  }
  close(){this.handle.close()}
}
export function serverFor(db,assets,extraOrigin=''){
  return createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://'+(req.headers.host||'localhost'));
      if(url.pathname==='/api/player')return await accountRequest(db,req,res,extraOrigin);
      if(url.pathname==='/api/pool'){
        if(req.method==='POST'){res.writeHead(401,{'Content-Type':'application/json'});res.end('{"error":"login"}');return}
        const chunks=[];let bytes=0;
        for await (const chunk of req){
          bytes+=chunk.length;
          if(bytes>768){res.writeHead(413);res.end();return}
          chunks.push(chunk);
        }
        const request=new Request(url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined});
        const response=await servePool(request,db,extraOrigin);
        res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
      }
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return}
      const key=['/','/play','/login'].includes(url.pathname)?'index.html':url.pathname==='/hall'?'hall.html':url.pathname.slice(1);
      const mime={'.mjs':'text/javascript','.js':'text/javascript','.html':'text/html;charset=utf-8','.txt':'text/plain;charset=utf-8','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.ogg':'audio/ogg'}[extname(key)];
      if(!mime||!/^(?:art\/|audio\/|vendor\/)?[\w.-]+$/.test(key)){res.writeHead(404).end();return}
      const body=assets(key);
      if(!body){res.writeHead(404).end();return}
      res.writeHead(200,{'content-type':mime,'cache-control':'no-cache','x-content-type-options':'nosniff','content-length':body.length});
      res.end(req.method==='HEAD'?undefined:body);
    }catch{res.writeHead(400).end()}
  });
}
export function run(sql,files){
  const option=(name,otherwise)=>{
    const idx=process.argv.indexOf('--'+name);
    return idx>=0?process.argv[idx+1]:otherwise;
  };
  const addr=option('bind','127.0.0.1'),port=Number(option('port','8787'));
  if(!addr||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid bind address or port');
  const store=new Store(option('data','tamaya.sqlite'),sql);
  const host=serverFor(store,files,option('origin',''));
  host.on('error',e=>{console.error('Cannot start the parlor:',e.message);process.exitCode=1;store.close()});
  host.listen(port,addr,()=>{
    console.log('Tamaya Pachinko  /  Shared JP & EXJP');
    console.log('Game: http://'+addr+':'+port+'/');
    console.log('Display board: http://'+addr+':'+port+'/hall');
    console.log('Pool: http://'+addr+':'+port+'/api/pool');
    console.log('Players attached to this host share both pots. Press Ctrl+C to stop.');
  });
  const stop=()=>host.close(()=>{store.close()});
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
}


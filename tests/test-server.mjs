import {Store,serverFor} from '../server/host.mjs';
import {schema,asset} from '../server/files.mjs';
const db=new Store(':memory:',schema);
const srv=serverFor(db,asset);
srv.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+srv.address().port+'/'));


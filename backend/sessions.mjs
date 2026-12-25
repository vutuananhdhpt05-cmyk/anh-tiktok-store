import { createHash, randomBytes } from 'node:crypto';
import { fail } from './validation.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
const TTL=8*60*60*1000;
export function createSessionService(store){
  const db=store.persistent?store.db:null;
  const sessions=new Map(),limits=new Map();
  return{
    async get(token,role){
      if(!/^[a-f0-9]{64}$/.test(token||''))return null;
      const row=db?await db.prepare('SELECT * FROM auth_sessions WHERE hash=? AND role=? AND expires>?').get(hash(token),role,Date.now()):sessions.get(token);
      return row&&row.role===role&&Number(row.expires)>Date.now()?{token,customerId:row.subject,expires:Number(row.expires)}:null;
    },
    async create(role,subject='1'){
      const token=randomBytes(32).toString('hex'),expires=Date.now()+TTL;
      if(db){await db.prepare('DELETE FROM auth_sessions WHERE expires<=?').run(Date.now());await db.prepare('INSERT INTO auth_sessions VALUES (?,?,?,?)').run(hash(token),role,subject,expires);}
      else{for(const[key,row]of sessions)if(row.expires<=Date.now())sessions.delete(key);if(sessions.size>=2000)sessions.delete(sessions.keys().next().value);sessions.set(token,{role,subject,expires});}
      return token;
    },
    async remove(token,role){if(!token)return;if(db)await db.prepare('DELETE FROM auth_sessions WHERE hash=? AND role=?').run(hash(token),role);else sessions.delete(token);},
    async revoke(role,subject){if(db)await db.prepare('DELETE FROM auth_sessions WHERE role=? AND subject=?').run(role,String(subject));else for(const[key,row]of sessions)if(row.role===role&&row.subject===String(subject))sessions.delete(key);},
    async rateLimit(identity,scope,limit){
      const key=hash(`${scope}:${identity}`),now=Date.now(),expires=now+15*60*1000;
      let entry;
      if(db){
        await db.prepare('DELETE FROM request_limits WHERE expires<=?').run(now);
        entry=await db.prepare(`INSERT INTO request_limits VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN request_limits.expires<=? THEN 1 ELSE request_limits.count+1 END,expires=CASE WHEN request_limits.expires<=? THEN excluded.expires ELSE request_limits.expires END RETURNING count,expires`).get(key,expires,now,now);
      }else{for(const[k,row]of limits)if(row.expires<=now)limits.delete(k);entry=limits.get(key)||{count:0,expires};entry.count++;limits.set(key,entry);}
      if(Number(entry.count)>limit)fail('Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.',429);
      return async()=>{if(db)await db.prepare('DELETE FROM request_limits WHERE key=?').run(key);else limits.delete(key);};
    },
  };
}

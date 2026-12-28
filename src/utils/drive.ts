import {readJournal, type Journal, type Patch} from './runtimeData';

export type Choices = Record<string, 'local' | 'remote'>;
export function reconcile(base: Journal, local: Journal, incoming: Journal, choices: Choices = {}) {
  const merged: Journal = {};
  const conflicts: {key:string; local:unknown; remote:unknown}[] = [];
  const dates = new Set([base,local,incoming].flatMap(j=>Object.keys(j)));
  for (const date of [...dates].sort()) {
    const fields = Object.keys({...base[date],...local[date],...incoming[date]}) as (keyof Patch)[];
    const patch:Patch = {};
    for (const field of fields.sort()) {
      const key = date+'/'+field;
      const before = base[date]?.[field], mine = local[date]?.[field], theirs = incoming[date]?.[field];
      if (mine !== theirs && mine !== before && theirs !== before && !choices[key]) {
        conflicts.push({key,local:mine,remote:theirs});
        continue;
      }
      const value = mine === before || choices[key] === 'remote' ? theirs : mine;
      if (value !== undefined) Object.assign(patch,{[field]:value});
    }
    if (Object.keys(patch).length) merged[date]=patch;
  }
  return {conflicts, journal: conflicts.length ? null : readJournal(JSON.stringify(merged))};
}

export type Revision = {id:string;description?:string};
export function history(files:Revision[], last:string|null) {
  const links = new Map(files.map(f=>[f.id,f.description?.split(',').filter(Boolean)??[]]));
  if (last && !links.has(last)) throw Error('Last Drive version unavailable. Sync paused.');
  const older = new Set([...links.values()].flat());
  const heads = [...links.keys()].filter(id=>!older.has(id)).sort();
  if(files.length && !heads.length) throw Error('Invalid Drive history.');
  const next = heads.find(id=>id!==last) ?? heads[0];
  function ancestors(id:string) {
    const seen = new Set([id]);
    for(const key of seen) for(const parent of links.get(key)??[]) seen.add(parent);
    return seen;
  }
  const incoming = next && ancestors(next);
  const base = last && incoming ? [...ancestors(last)].find(id=>incoming.has(id)) : undefined;
  const parents = [...new Set([last,next].filter((id):id is string=>!!id))];
  return {base,next,parents,multiple:heads.length>1};
}

const api = 'https://www.googleapis.com/drive/v3';
const filename = 'road40-v1.json';
export function drive(token:string) {
  async function request(url:string,init:RequestInit={}) {
    const response = await fetch(url,{...init,cache:'no-store',credentials:'omit',
      signal:AbortSignal.timeout(25000),headers:{...init.headers,Authorization:'Bearer '+token}});
    if(!response.ok) throw Error(response.status===401?'Reconnect Google Drive.':'Drive error '+response.status+'. Local edits retained.');
    return response;
  }
  return {
    async account():Promise<string> {
      const result = await (await request(api+'/about?fields=user(permissionId)')).json();
      if(!result.user?.permissionId) throw Error('Drive account unavailable.');
      return result.user.permissionId;
    },
    async list() {
      const files:Revision[]=[];
      const params=new URLSearchParams({spaces:'appDataFolder',fields:'nextPageToken,files(id,description)',pageSize:'1000',q:"trashed=false and name='"+filename+"'"});
      for(;;){
        const page=await (await request(api+'/files?'+params)).json();
        files.push(...page.files);
        if(!page.nextPageToken) return files;
        params.set('pageToken',page.nextPageToken);
      }
    },
    async read(id:string) {
      return readJournal(await (await request(api+'/files/'+encodeURIComponent(id)+'?alt=media')).text());
    },
    // Immutable revisions preserve both writes when devices save concurrently.
    async append(parents:string[],data:Journal):Promise<string> {
      const boundary='road40_'+crypto.randomUUID();
      const meta={name:filename,parents:['appDataFolder'],description:parents.join(','),mimeType:'application/json'};
      const body=[meta,data].map(v=>'--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(v)+'\r\n').join('')+'--'+boundary+'--';
      const res=await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{
        method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
      const {id}=await res.json();
      if(!id) throw Error('Drive did not confirm save.');
      return id;
    }
  };
}

type Token = {access_token:string;expires_in:number};
type Google = {accounts:{oauth2:{initTokenClient:(options:{
  client_id:string;scope:string;include_granted_scopes:boolean;
  callback:(token:Token)=>void;error_callback:()=>void;
})=>{requestAccessToken:()=>void}}}};
export function authorize():Promise<Token> {
  return new Promise((resolve,reject)=>{
    const fail=()=>reject(Error('Sign-in canceled or unavailable.'));
    const google=(window as Window & {google?:Google}).google;
    if(!google) return fail();
    google.accounts.oauth2.initTokenClient({
      client_id:import.meta.env.VITE_GOOGLE_CLIENT_ID || '1062283820651-hp9mskahiukqh59dmd5q6sksn49em7ka.apps.googleusercontent.com',
      scope:'https://www.googleapis.com/auth/drive.appdata',include_granted_scopes:false,
      callback:r=>r.access_token?resolve(r):fail(),error_callback:fail
    }).requestAccessToken();
  });
}

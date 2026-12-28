import {it,expect,vi,afterEach} from 'vitest';
import {drive,history,reconcile} from './drive';
afterEach(()=>{vi.unstubAllGlobals();});
const d='2027-01-05';
const old={[d]:{weight:173,activity:true}};
it('merges independent edits including false',()=>{
 expect(reconcile(old,{[d]:{weight:172,activity:true}},{[d]:{weight:173,activity:false}}).journal).toEqual({[d]:{weight:172,activity:false}});
});
it('resets fields without reviving old data',()=>expect(reconcile(old,{},old).journal).toEqual({}));
it('requires review for a reset versus a new value',()=>{
 const other={[d]:{weight:171,activity:true}};
 expect(reconcile(old,{},other).journal).toBeNull();
 expect(reconcile(old,{},other,{[d+'/weight']:'remote'}).journal).toEqual({[d]:{weight:171}});
});
it('merges a second device’s notes',()=>{
 expect(reconcile({},old,{[d]:{notes:'Lift'}}).journal).toEqual({[d]:{...old[d],notes:'Lift'}});
});
it('preserves both concurrent writes',()=>{
 const files=[{id:'start'},{id:'phone',description:'start'},{id:'mac',description:'start'}];
 expect(history(files,'mac')).toMatchObject({next:'phone',base:'start',multiple:true});
 expect(history([...files,{id:'merged',description:'phone,mac'}],'phone')).toMatchObject({next:'merged',multiple:false});
 expect(()=>history(files,'missing')).toThrow();
});
it('lists only app data and handles pagination',async()=>{
 const mock=vi.fn().mockResolvedValueOnce(Response.json({files:[{id:'a'}],nextPageToken:'next'})).mockResolvedValueOnce(Response.json({files:[{id:'b',description:'a'}]}));
 vi.stubGlobal('fetch',mock);
 expect(history(await drive('mock').list(),null).next).toBe('b');
 expect(mock.mock.calls[1][0]).toContain('spaces=appDataFolder');
 expect(mock.mock.calls[1][0]).toContain('pageToken=next');
});
it('writes a private snapshot',async()=>{
 const mock=vi.fn().mockResolvedValue(Response.json({id:'new'}));vi.stubGlobal('fetch',mock);
 expect(await drive('mock').append(['parent'],old)).toBe('new');
 const [,req]=mock.mock.calls[0];
 expect(req.method).toBe('POST');
 expect(req.body).toContain('"parents":["appDataFolder"]');
 expect(req.body).toContain(JSON.stringify(old));
 expect(req.body).not.toContain('mock');
});
it('rejects expired access and malformed records',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response('',{status:401})).mockResolvedValueOnce(Response.json({bad:{}})));
 await expect(drive('mock').list()).rejects.toThrow('Reconnect');
 await expect(drive('mock').read('x')).rejects.toThrow('Invalid');
});

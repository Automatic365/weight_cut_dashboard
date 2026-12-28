import {useEffect,useRef,useState} from 'react';
import {authorize,drive,history,reconcile,type Choices} from '../utils/drive';
import {loadJournal,type Journal} from '../utils/runtimeData';

const accountKey='road40:drive:account', revisionKey='road40:drive:revision';
type Session={api:ReturnType<typeof drive>;expires:number};
type Review={local:Journal;incoming:Journal;base:Journal;parents:string[];result?:Journal};
const same=(a:Journal,b:Journal)=>JSON.stringify(a)===JSON.stringify(b);

export function MergeReview({local,incoming,base={},apply}:{
  local:Journal;incoming:Journal;base?:Journal;apply:(data:Journal)=>void;
}) {
  const [choices,setChoices]=useState<Choices>({});
  const {conflicts}=reconcile(base,local,incoming);
  const {journal}=reconcile(base,local,incoming,choices);
  return <div className="grid gap-3 py-3">
    <p>{Object.keys(incoming).length} incoming dates · {conflicts.length} conflicting fields</p>
    {conflicts.map(c=><fieldset key={c.key} className="border border-slate-600 p-2 rounded">
      <legend>{c.key}</legend>
      {(['local','remote'] as const).map(side=><label key={side} className="block break-words py-2">
        <input type="radio" name={c.key} checked={choices[c.key]===side}
          onChange={()=>setChoices({...choices,[c.key]:side})}/>{' '}
        {side==='local'?'This device':'Incoming'} · {String(c[side]??'Reset to source')}
      </label>)}
    </fieldset>)}
    <button type="button" disabled={!journal} className="text-orange-300 disabled:opacity-50" onClick={()=>journal&&apply(journal)}>
      {journal?'Merge saved records':'Choose a value for each conflict'}
    </button>
  </div>;
}

export default function DriveSync({journal,save,paused}:{journal:Journal;save:(next:Journal)=>void;paused:boolean}){
  const [ready,setReady]=useState(false);
  const [session,setSession]=useState<Session>();
  const [message,setMessage]=useState('Local edits stay on this device until you sign in.');
  const [review,setReview]=useState<Review>();
  const [refresh,setRefresh]=useState(0);
  const busy=useRef(false);
  const renew=()=>setRefresh(n=>n+1);
  const fail=(e:unknown)=>setMessage(e instanceof Error?e.message:'Drive unavailable.');
  useEffect(()=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    script.async=true;
    script.onload=()=>setReady(true);
    script.onerror=()=>setMessage('Google sign-in unavailable. Local logging still works.');
    document.head.append(script);
    return ()=>script.remove();
  },[]);
  async function connect(){
    try{
      const token=await authorize();
      const api=drive(token.access_token);
      const account=await api.account();
      const bound=localStorage.getItem(accountKey);
      if(bound&&bound!==account)throw Error('Use the original Drive account for this journal.');
      localStorage.setItem(accountKey,account);
      setSession({api,expires:Date.now()+token.expires_in*1000});
    }catch(e){fail(e);}
  }
  useEffect(()=>{
    if(!session)return;
    const timer=setInterval(renew,90000);
    window.addEventListener('focus',renew);
    window.addEventListener('online',renew);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',renew);window.removeEventListener('online',renew);};
  },[session]);
  useEffect(()=>{
    if(!session||paused||(review&&!review.result&&same(review.local,journal)))return;
    const {api,expires}=session;
    let canceled=false;
    const timer=setTimeout(async()=>{
      if(busy.current){renew();return;}
      if(Date.now()>=expires){setSession(undefined);setMessage('Reconnect to sync. Edits are saved locally.');return;}
      busy.current=true;
      setMessage('Syncing with Drive…');
      try{
        const last=localStorage.getItem(revisionKey);
        const {next,base,parents,multiple}=history(await api.list(),last);
        const incoming=next?await api.read(next):{};
        const original=base===next?incoming:base?await api.read(base):{};
        const stale=()=>canceled||!same(loadJournal(),journal)||localStorage.getItem(revisionKey)!==last;
        if(stale())return;
        const resolved=review&&same(review.local,journal)&&review.parents.join()===parents.join()?review.result:null;
        const merged=resolved??reconcile(original,journal,incoming).journal;
        if(!merged){
          setMessage('Review conflicting edits before syncing.');
          setReview({local:journal,base:original,incoming,parents});
          return;
        }
        const write=!same(merged,incoming)||(last&&base!==last&&last!==next);
        const revision=write?await api.append(parents,merged):next;
        if(stale())return;
        if(!same(merged,journal))save(merged);
        if(revision)localStorage.setItem(revisionKey,revision);
        setReview(undefined);
        if(multiple)renew();
        setMessage('Drive synced · '+new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));
      }catch(e){if(!canceled)fail(e);}finally{busy.current=false;}
    },800);
    return ()=>{canceled=true;clearTimeout(timer);};
  },[session,paused,journal,refresh,save,review]);
  return <section className="text-sm text-slate-300">
    <div className="flex flex-wrap gap-3 items-center">
      <span role="status">{message}</span>
      {session?<><button onClick={renew}>Sync now</button>
        <button onClick={()=>{setSession(undefined);setReview(undefined);setMessage('Drive disconnected. Edits stay local.');}}>Disconnect</button></>:
        <button className="text-orange-300" disabled={!ready} onClick={connect}>Sign in with Google to sync</button>}
    </div>
    {session&&review&&!review.result&&<MergeReview key={review.parents.join()} base={review.base} local={review.local} incoming={review.incoming} apply={result=>setReview({...review,result})}/>}
  </section>;
}

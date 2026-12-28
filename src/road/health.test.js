import {it, expect} from 'vitest';
import {preview,reconcileHealth} from './health.mjs';
const date = '2027-01-05';
const meal = {date, count:2, kcal:560.4, protein:60.2, weight:165.14};
const {batch} = preview([],meal,date);
it('refreshing identical totals is a no-op', () => {
  expect(batch).toHaveLength(2);
  expect(preview(batch,meal,date).batch).toEqual([]);
});
it('corrections replace totals and preserve weight', () => {
  expect(preview(batch,{date,count:1,kcal:240,protein:48},date).batch)
    .toMatchObject([{type:'total',kcal:240,protein:48,replaces:batch[0].id}]);
});
it('empty reads never clear existing food', () => {
  for (const snapshot of [{date,count:0}])
    expect(preview(batch,snapshot,date).batch).toEqual([]);
});
it('blocks stale previews, closed days and invalid totals', () => {
  expect(()=>preview([],meal,'2027-01-07')).toThrow();
  expect(()=>preview([...batch,{...batch[0],id:'close',type:'close'}],meal,date)).toThrow();
  expect(()=>preview([],{...meal,kcal:-5},date)).toThrow();
});

import {evaluate} from './engine.mjs';
import {changes} from './ledger.mjs';
it('reconciles a late dinner on the next open and skips closed days',()=>{
  const today='2027-01-06', days=[{date:today,count:0},{date,count:2,kcal:1950,protein:155}];
  const old=preview([],{date,count:1,kcal:1150,protein:90},date).batch;
  const {apply}=reconcileHealth(old,days,today,true);
  expect(apply).toMatchObject([{date,kcal:1950,replaces:old[0].id,source:'macrofactor'}]);
  expect(reconcileHealth([...old,...changes(old,date,{closed:true})],days,today,true).apply).toEqual([]);
});
it('protects manual calories, weight and intentional clears independently',()=>{
  const manual=changes([],date,{kcal:1500,protein:135});
  const {apply,review}=reconcileHealth(manual,[meal],date,true);
  expect(apply.map(e=>e.type)).toEqual(['weight']);
  expect(review[0].entry.type).toBe('total');
  const edited=[...batch,...changes(batch,date,{weight:170,kcal:null})];
  expect(reconcileHealth(edited,[meal],date,true).apply).toEqual([]);
});
it('accepts known calories without inventing protein',()=>{
  expect(preview(batch,{date,count:1,kcal:210},date).batch[0]).toMatchObject({protein:null,kcal:210});
});
it('asks what was logged and excludes prelogged meals without marking them eaten',()=>{
  const plan={...batch[0],type:'plan',id:'plan',snack:{name:'Snack',kcal:200,protein:20},dinner:{name:'Dinner',kcal:650,protein:50}};
  const ask=(kcal,meals)=>evaluate({now:date+'T16:00:00-06:00',choice:'hungry',events:[plan,{...batch[0],kcal}],included:meals && {id:batch[0].id,meals}}).primary.id;
  expect(ask(1350)).toBe('CHECK_INCLUDED');
  expect(ask(1350,['snack'])).toBe('SNACK_INCLUDED');
  expect(ask(1800,['dinner'])).toBe('R_HUNGRY_FITS');
  expect(ask(1800,[])).toBe('R_HUNGRY_OVER');
});

it('preview never writes automatically and revisiting an imported day does not duplicate it', () => {
  const initial = reconcileHealth([], [meal], date, false);
  expect(initial.apply).toEqual([]);
  expect(initial.review).toHaveLength(2);
  const first = reconcileHealth([], [meal], date, true);
  expect(first.apply).toHaveLength(2);
  const repeated = reconcileHealth(first.apply, [meal], date, true);
  expect([...repeated.apply, ...repeated.review]).toEqual([]);
});
it('a corrected total can fall, but an empty read preserves the last known intake', () => {
  const reduced = reconcileHealth(batch, [{date,count:1,kcal:162,protein:6}], date, true);
  expect(reduced.apply).toMatchObject([{kcal:162, protein:6, replaces:batch[0].id}]);
  const empty = reconcileHealth(batch, [{date,count:0}], date, true);
  expect(empty.apply).toEqual([]);
  expect(empty.notes.join()).toContain('Saved totals kept');
});
it('declines outdated responses after rollover and leaves closed days quiet', () => {
  expect(()=>reconcileHealth(batch,[meal],'2027-01-06',true)).toThrow(/date changed/);
  const closed = [...batch, ...changes(batch,date,{closed:true})];
  expect(reconcileHealth(closed,[{date,count:0}],date,true)).toEqual({apply:[],review:[],notes:[]});
});

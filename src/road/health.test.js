import {it, expect} from 'vitest';
import {preview} from './health.mjs';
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
it('missing protein or empty reads never clear existing food', () => {
  for (const snapshot of [{date,count:1,kcal:250},{date,count:0}])
    expect(preview(batch,snapshot,date).batch).toEqual([]);
});
it('blocks stale previews, closed days and invalid totals', () => {
  expect(()=>preview([],meal,'2027-01-06')).toThrow();
  expect(()=>preview([...batch,{...batch[0],id:'close',type:'close'}],meal,date)).toThrow();
  expect(()=>preview([],{...meal,kcal:-5},date)).toThrow();
});

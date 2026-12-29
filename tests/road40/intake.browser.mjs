import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
try {
  for (const width of [360, 390]) {
    const page = await browser.newPage({viewport:{width,height:width === 360 ? 640 : 844}});
    page.setDefaultTimeout(4000);
    await page.clock.install({time:new Date('2027-02-10T22:00:00Z')});
    await page.addInitScript(() => {
      localStorage.setItem('road40:auto','yes');
      window.RoadHealth = {postMessage() {
        const data = window.failRead ? {error:'Read failed'} : {
          weightAllowed:true, days:[{date:'2027-02-10',count:2,kcal:225,protein:15,weight:177}]};
        setTimeout(() => this.onmessage?.({data:JSON.stringify(data)}), 10);
      }};
    });
    await page.goto(process.env.ROAD_URL || 'http://127.0.0.1:4173/weight_cut_dashboard/');
    const click = name => page.getByRole('button',{name,exact:true}).click();
    await page.getByText('177 lb').waitFor();
    assert.equal(await page.locator('.via').count(),2);
    assert.deepEqual(await page.locator('tbody td').allTextContents(),['225','2000','1775','15g','170g','155g']);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    const check = page.getByText(/Last checked/);
    const stamp = await check.textContent();
    await page.evaluate(()=>window.failRead=true);
    await click('Refresh now');
    await page.getByText('Read failed').waitFor();
    assert.equal(await check.textContent(),stamp);
    await click('Review intake');
    assert.equal(await page.getByLabel('Calories',{exact:true}).isVisible(),false);
    await page.getByText(/Advanced · correct/).click();
    await page.getByLabel('Calories',{exact:true}).fill('226');
    await click('Save changes');
    await page.getByText(/Manual entry/).waitFor();
    await page.evaluate(()=>window.failRead=false);
    await click('Refresh now');
    await page.getByText('Use MacroFactor').waitFor();
    assert.equal(await page.locator('.nutrition td').first().textContent(),'226');
    await click('Use MacroFactor');
    await page.getByText('225',{exact:true}).waitFor();
    await click('Review intake');
    const finish = 'Matches MacroFactor: 225 kcal, 15 g protein. Finish day.';
    assert(!(await page.getByRole('button',{name:finish}).getAttribute('class')).includes('gold'));
    await click(finish);
    await page.getByText(/Imports paused/).waitFor();
    console.log(width,'px intake passed');
    await page.close();
  }
} finally { await browser.close(); }

// Run with Playwright and Chromium installed and the local preview running.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  context.setDefaultTimeout(5000);
  await context.clock.install({ time: new Date('2027-02-10T22:00:00Z') });
  const url = process.env.ROAD_URL || 'http://127.0.0.1:4173/weight_cut_dashboard/';
  const page = await context.newPage();
  const other = await context.newPage();
  const click = (tab, name) => tab.getByRole('button', { name, exact: true }).click();
  const log = () => click(page, 'Daily log');
  const weight = page.getByLabel('Weight · lb');
  async function save(tab, kcal, protein) {
    await tab.goto(url);
    await click(tab, 'Daily log');
    await tab.getByText(/Advanced · correct/).click();
    await tab.getByLabel('Calories', { exact: true }).fill(kcal);
    await tab.getByLabel('Protein · g').fill(protein);
    await click(tab, 'Save changes');
    await tab.getByRole('button', {name:'Review intake'}).waitFor();
  }
  await save(page, '1150', '95');
  await log();
  await page.getByText('More · measurements and training').click();
  await weight.fill('165');
  await save(other, '1650', '120');
  await click(page, 'Save changes');
  await page.reload();
  await log();
  assert.equal(await page.getByLabel('Calories', { exact: true }).inputValue(), '1650');
  assert.equal(await page.getByLabel('Protein · g').inputValue(), '120');
  console.log('B1 passed');
  await click(page, 'Matches MacroFactor: 1,650 kcal, 120 g protein. Finish day.');
  const closed = page.getByRole('heading', { name: 'Day closed' });
  await closed.waitFor();
  await log();
  await page.getByText('More · measurements and training').click();
  assert.equal(await weight.inputValue(), '165');
  await weight.fill('164');
  await weight.press('Enter');
  await closed.waitFor();
  await page.reload();
  await closed.waitFor();
  await log();
  await page.getByText('More · measurements and training').click();
  assert.equal(await weight.inputValue(), '164');
  console.log('B4 passed');
} finally {
  await browser.close();
}

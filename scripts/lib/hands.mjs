/* Uses a lesson the way a person does, with real clicks and real typing. */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const loose = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');

export function hands(page) {
  const code = () => page.evaluate(() => { const c = document.querySelector('.cm-content'); return (c.cmTile ?? c.cmView).view.state.doc.toString(); });
  const press = async (text, within = 'main') => {
    const b = await page.waitForFunction((t, w) => [...document.querySelectorAll(`${w} button, ${w} a.btn`)].find((x) => x.textContent.startsWith(t) && !x.disabled && x.offsetParent), { timeout: 9000 }, text, within).catch(() => { throw new Error(`there is no "${text}" to press`); });
    await b.evaluate((x) => x.scrollIntoView({ block: 'center' }));
    await b.click().catch(async (e) => { throw new Error(`"${text}" cannot be clicked: ${e.message}, ${await b.evaluate((x) => JSON.stringify([x.isConnected, x.getBoundingClientRect(), x.className]))}`); });
  };
  const said = () => page.$eval('main', (o) => (o.querySelector('.message') ?? o).innerText);
  const result = async () => {
    await page.waitForFunction(() => {
      const skip = [...document.querySelectorAll('.to-end')].find((b) => !b.hidden && b.offsetParent);
      if (skip) skip.click();
      return document.querySelector('.message .told:not([data-old]), .task > .told:not([data-old])') && !document.querySelector('.cheer');
    }, { timeout: 12_000, polling: 80 }).catch(() => { throw new Error('no result after 12 seconds'); });
    return said();
  };
  const run = async () => { await page.evaluate(() => document.querySelectorAll('.told').forEach((x) => { x.dataset.old = ''; })); await press('Run', '.runbar'); await wait(120); return result(); };
  /** Clicks in the code and types the part that is different, the way a person edits. */
  const write = async (want) => {
    const now = (await code()).split('\n'), then = want.split('\n');
    let a = 0, b = 0;
    while (a < now.length && a < then.length && now[a] === then[a]) a++;
    while (b < now.length - a && b < then.length - a && now.at(-1 - b) === then.at(-1 - b)) b++;
    if (a === now.length && a === then.length) return;
    const tab = await page.evaluateHandle(() => [...document.querySelectorAll('.tab')].find((x) => x.textContent === 'Code' && x.offsetParent));
    if (await tab.evaluate((x) => !!x)) await tab.click();
    const show = await page.evaluateHandle(() => [...document.querySelectorAll('.code-panel button')].find((x) => /Show set-up/.test(x.textContent) && x.offsetParent));
    if (await show.evaluate((x) => !!x)) await show.click();
    // A long file only draws the lines in view, so click one that is really there.
    await (await page.waitForSelector('.cm-editor')).evaluate((x) => x.scrollIntoView({ block: 'center' }));
    await wait(80);
    const line = await page.waitForFunction(() => [...document.querySelectorAll('.cm-content .cm-line')].find((x) => { const r = x.getBoundingClientRect(), y = r.y + r.height / 2; return r.height && x.contains(document.elementFromPoint(r.x + r.width / 2, y)); }), { timeout: 9000 });
    await line.click();
    // The click above is real. The mouse cannot drag over lines that wrap in the same way at every size, so the part to replace is marked for it.
    await page.evaluate((from, count, rest) => {
      const { view } = (document.querySelector('.cm-content').cmTile ?? document.querySelector('.cm-content').cmView), { doc } = view.state;
      const anchor = from < doc.lines ? doc.line(from + 1).from : doc.length, head = count === 0 ? anchor : rest ? doc.line(from + count + 1).from : doc.length;
      view.dispatch({ selection: { anchor, head }, scrollIntoView: true });
      view.focus();
    }, a, now.length - b - a, b > 0);
    if (now.length - b - a) await page.keyboard.press('Backspace');
    const typed = then.slice(a, then.length - b).map((l) => l.trim());
    await page.keyboard.type(typed.join('\n') + (b && typed.length ? '\n' : ''));
    if (loose(await code()) !== loose(want)) throw new Error('what was typed did not arrive');
  };
  return { page, code, press, said, result, run, write, option: async (right) => { const all = await page.$$('.task .option'); for (const o of all) if ((await o.evaluate((x) => x.textContent)) === right) { await o.click(); return; } throw new Error(`no option "${right}"`); } };
}

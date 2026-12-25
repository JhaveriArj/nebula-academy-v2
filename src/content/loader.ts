/* Pages of words: content/pages and content/privacy.md, fetched when a page needs one. */

const files = import.meta.glob<string>(['../../content/pages/*.md', '../../content/privacy.md'], { query: '?raw', import: 'default' });

export async function loadContentFile(relativePath: string): Promise<string> {
  const load = files[`../../content/${relativePath}`];
  if (!load) throw new Error(`content/${relativePath} is missing.`);
  return load();
}

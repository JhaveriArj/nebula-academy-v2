/* Asks public/sw.js to keep a copy of the site, so a booth carries on when the Wi-Fi drops. */
export async function keepForOffline(): Promise<boolean> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return false;
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
    const ready = await navigator.serviceWorker.ready;
    return await new Promise<boolean>((resolve) => {
      navigator.serviceWorker.addEventListener('message', (e) => resolve(e.data === 'saved'), { once: true });
      ready.active!.postMessage('save');
    });
  } catch {
    return false;
  }
}

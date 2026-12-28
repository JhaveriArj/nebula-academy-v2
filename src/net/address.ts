import server from './server.json';

/* Where the small server for "Online friend" lives, such as wss://nebula-online.example.workers.dev. While the address
   in server.json is empty, the button is not shown and nothing in src/net runs. docs/ONLINE.md says how to turn it on.
   VITE_ONLINE is for trying it on one computer.
   The older copy of the site on github.io never has it: other pages share that origin, so the server does not let it in. */
const older = globalThis.location?.hostname.endsWith('.github.io') ?? false;
export const SERVER: string = older ? '' : import.meta.env.VITE_ONLINE || server.address;

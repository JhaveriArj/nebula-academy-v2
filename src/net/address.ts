import server from './server.json';

/* Where the small server for "Online friend" lives, such as wss://nebula-online.example.workers.dev. While the address
   in server.json is empty, the button is not shown and nothing in src/net runs. docs/ONLINE.md says how to turn it on.
   VITE_ONLINE is for trying it on one computer. */
export const SERVER: string = import.meta.env.VITE_ONLINE || server.address;

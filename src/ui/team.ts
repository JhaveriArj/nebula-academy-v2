import saved from '../../content/pages/team.json';

/* Our own team's details, from content/pages/team.json. One that is empty, or only spaces, is left off
   every page. */
export const team = Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, v.trim()])) as typeof saved;

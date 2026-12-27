// Vercel function behind the password-protected outreach tab.
import { handle } from '../tools/outreach/api.mjs';

const hosted = (request) => handle(request, { hosted: true });

export { hosted as GET, hosted as POST, hosted as OPTIONS };

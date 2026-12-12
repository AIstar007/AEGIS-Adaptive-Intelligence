import {writeFileSync} from 'node:fs';
const url = new URL(process.env.API_ORIGIN);
if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/') {
  throw Error('Set API_ORIGIN to the HTTPS origin of the Render service');
}
writeFileSync('web/config.js', 'window.API_ORIGIN = ' + JSON.stringify(url.origin) + ';\n');

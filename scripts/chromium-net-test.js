const { chromium } = require('playwright');
(async () => {
  const url = 'https://dtmgulknjiogxnrcutgl.supabase.co/auth/v1/health';
  for (const [name, opts] of [
    ['default', {}],
    ['env-proxy', { proxy: { server: process.env.HTTPS_PROXY || process.env.https_proxy } }],
    ['no-proxy', { args: ['--no-proxy-server'] }],
  ]) {
    try {
      const b = await chromium.launch(opts);
      const p = await b.newPage();
      const r = await p.goto(url, { timeout: 20000, waitUntil: 'domcontentloaded' });
      console.log(name, '->', r ? r.status() : 'no response');
      await b.close();
    } catch (e) {
      console.log(name, '-> ERROR:', String(e.message).split('\n')[0]);
    }
  }
})();

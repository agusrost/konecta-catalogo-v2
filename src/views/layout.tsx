import type { Child } from 'hono/jsx';

const css = `
:root{--red:#D7262E;--red-dark:#B51F26;--ink:#1D1D1F;--gray:#6E6E73;--line:#E5E5EA;--bg:#F5F5F7;--ok:#1E7D3C}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Inter,Roboto,Arial,sans-serif;color:var(--ink);background:var(--bg);font-size:15px;line-height:1.5}
a{color:var(--red)}h1,h2{line-height:1.2;margin:0 0 12px}h1{font-size:24px}h2{font-size:17px}
.top{background:var(--ink);color:#fff;display:flex;align-items:center;justify-content:space-between;padding:12px 24px}
.top img{height:30px;display:block}.top form{margin:0}
.wrap{max-width:1120px;margin:0 auto;padding:24px}
.card{background:#fff;border:1px solid var(--line);border-radius:18px;padding:20px;margin-bottom:20px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px;margin-bottom:20px}
.stat{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px}
.stat b{display:block;font-size:26px}.stat span{color:var(--gray);font-size:13px}
.btn{display:inline-block;border:0;border-radius:999px;padding:10px 16px;font:inherit;font-weight:600;cursor:pointer;background:var(--red);color:#fff;text-decoration:none}
.btn:hover{background:var(--red-dark)}.btn.ghost{background:transparent;border:1px solid #fff6;color:#fff}.card .btn.ghost,.btn.light{background:#fff;border:1px solid var(--line);color:var(--ink);padding:6px 12px;font-size:13px}.card .btn.ghost:hover,.btn.light:hover{background:var(--bg)}.btn.light:disabled{opacity:.35;cursor:default}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}th{color:var(--gray);font-weight:600}
.tag{display:inline-block;padding:2px 8px;border-radius:99px;font-size:12px;font-weight:600;background:var(--bg)}
.tag.nuevo{background:#FEE2E2;color:var(--red-dark)}.tag.reposicion{background:#DCFCE7;color:var(--ok)}.tag.baja{background:#E5E7EB;color:var(--gray)}
.err{background:#FEE2E2;color:var(--red-dark);padding:10px 12px;border-radius:8px;margin-bottom:12px}
.okmsg{background:#DCFCE7;color:var(--ok);padding:10px 12px;border-radius:8px;margin-bottom:12px}
label{display:block;font-weight:600;font-size:14px;margin:12px 0 4px}
input,select{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px;font:inherit}
input:focus,select:focus{outline:2px solid var(--red);border-color:transparent}
.login{max-width:380px;margin:10vh auto}.login .brand{background:var(--ink);border-radius:12px 12px 0 0;padding:24px;text-align:center}
.login .brand img{height:44px}.login .card{border-radius:0 0 12px 12px}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.muted{color:var(--gray);font-size:13px}.row{display:flex;gap:12px;align-items:end;flex-wrap:wrap}.row>*{flex:1}
nav.tabs{display:flex;gap:4px;margin-bottom:20px;flex-wrap:wrap}nav.tabs a{padding:8px 14px;border-radius:8px;text-decoration:none;color:var(--ink);font-weight:600}nav.tabs a.on{background:#fff;border:1px solid var(--line)}
`;

export const Layout = (props: { title: string; children: Child }) => (
  <html lang="es">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="robots" content="noindex, nofollow" />
      <title>{props.title}</title>
      <style dangerouslySetInnerHTML={{ __html: css }} />
    </head>
    <body>{props.children}<script src="/js/pwd.js" defer></script></body>
  </html>
);

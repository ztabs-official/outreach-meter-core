// A folded paper plane over a postmark. All artwork is local and decorative.
export const plane = `<svg class="flight" viewBox="0 0 560 430" aria-hidden="true" fill="none">
<defs>
<pattern id="dots" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".85" fill="#23382d" opacity=".36"/></pattern>
<pattern id="engrave" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(33)"><path d="M0 0v4" stroke="#12362c" stroke-width="1.5"/></pattern>
</defs>
<circle cx="318" cy="209" r="184" fill="#f7cd69"/>
<path d="M143 268A184 184 0 0 0 502 209Q414 365 143 268" fill="url(#dots)"/>
<g fill="none" stroke="#172c26" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
<path d="M19 306C121 387 215 302 151 271S90 424 294 242" stroke-dasharray="7 9"/>
<path d="M80 178h82m-61-14h41m-7-14h52M403 303h97m-34-14h53" stroke-width="1.6"/>
<path fill="#fffdf7" d="M59 132h138q-6-16-25-14c2-37-54-46-63-10q-20-7-26 9-19-1-24 15Z"/>
<path d="M90 132q5-11 18-9m23-18q7-8 17-4" stroke-width="1.4"/>
<path fill="#fffdf7" d="M400 277h139q-8-18-27-16c-1-23-38-27-44-5q-24-17-39 8-17-4-29 13Z"/>
<g class="paper-plane" stroke-width="3.4">
<path d="M108 215 494 62 385 322 288 256 230 301 209 237Z" fill="#112b21" transform="translate(1 8)"/>
<path d="M108 215 494 62 385 322 288 256 230 301 209 237Z" fill="#5fe0a8"/>
<path d="m108 215 386-153-285 175Z" fill="#dcffed"/>
<path d="M209 237 494 62 253 234 230 301Z" fill="#28ad78"/>
<path d="m253 234 35 22-58 45Z" fill="#173d31"/>
<path d="m253 234 241-172-109 260Z" fill="#80ebba"/>
<path d="M253 234 494 62 264 241ZM209 237 230 301 222 230Z" fill="url(#engrave)" stroke="none"/>
<path d="m295 217 124-86m-45 162 17-41m-263-38 110-44" stroke-width="1.6"/>
</g>
<path d="M74 232v35m-17-17h34M360 22v26m-13-13h26M518 161v32m-16-16h32" stroke-width="2"/>
<path d="M232 54q2 19 19 21-17 3-19 22-4-19-20-22 17-2 20-21Z" fill="#172c26"/>
<circle cx="124" cy="58" r="4"/><circle cx="526" cy="218" r="5"/>
</g></svg>`;

export function publicPage({ brand, icon, glyph, code }) {
  const path = location.pathname;
  const local = location.hostname === "127.0.0.1" && location.protocol === "http:";
  const arrow = icon("arrow-right", 18);
  const help = path === "/access";
  document.title =
    (help ? "Account access" : "Sign in") + " | Outreach Meter";
  return `<main class="public-page account"><div class="account-main">
  ${brand}
  ${
    help
      ? `<section class="account-form"><h1>Need access?</h1>
  <p>Ask your workspace administrator to add your email or issue a new password. They can share it with you through a password manager.</p>
  <p>Running your own instance? Generate a new login in the project directory and replace your account entry in the dashboard configuration.</p>
  ${code("node scripts/dashboard-user.mjs you@example.test", "account command")}
  <a class="btn primary" href="/login">Return to sign in ${arrow}</a></section>`
      : `<form class="account-form" id="login-form" method="post" action="/auth/login">
    <h1>Welcome back</h1>
    <p>Sign in to your Outreach Meter workspace.</p>
    ${location.search === "?expired" ? '<p role="status">Please sign in to continue.</p>' : ""}
    <label for="email">Email address</label>
    <input id="email" name="email" type="email" placeholder="you@company.com" autocomplete="username" required maxlength="254">
    <div class="pass-row"><label for="password">Password</label><a href="/access">Forgot password?</a></div>
    <div class="pass-entry"><input id="password" type="password" name="password" placeholder="Your password" autocomplete="current-password" required maxlength="512">
    <button type="button" data-action="reveal" aria-label="Show password" aria-pressed="false" aria-controls="password">${glyph("eye", 20)}</button></div>
    <p role="alert" hidden></p>
    <button class="btn primary" type="submit">Sign in ${arrow}</button>
    ${local ? '<div class="divider">Local preview</div><button type="submit" name="local" formnovalidate class="btn">Continue as local user</button>' : ""}
  </form>`
  }
  </div>
  <aside aria-hidden="true"><div>${plane}</div></aside>
  </main>`;
}

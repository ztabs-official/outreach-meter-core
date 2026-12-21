// Run on the configured site only after obtaining consent.
export async function report(event, tracker) {
  const code = new URL(location.href).searchParams.get("om");
  if (!code || !/^[a-f0-9]{32}-\d$/.test(code)) return false;
  const res = await fetch(new URL("/site/" + code, tracker), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event }),
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
  });
  if (!res.ok) throw Error("Site event failed: " + res.status);
  return true;
}

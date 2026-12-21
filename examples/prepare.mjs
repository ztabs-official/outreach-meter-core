import { call } from "../bin/client.mjs";
const { links, pixel } = await call("prepare", {
  ref: process.argv[2] || "demo_note_01",
  campaign: "design_partners",
  prospect: "p_001",
  links: [
    {
      url: "https://studio.example/research?format=html&lang=en",
      direct: true,
    },
    { url: "https://guide.example/brief" },
  ],
});
function attr(value) {
  if (
    new URL(value).protocol !== "https:" &&
    !value.startsWith("http://127.0.0.1:")
  )
    throw Error("Invalid URL");
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
}
console.log(`<!doctype html><html lang="en"><body>
<p>Hi Rowan,</p>
<p>Your team mentioned that new reviewers often miss the second approval step.
We tried putting the checklist next to the draft and wrote up
<a href="${attr(links[0])}">what we learned</a>.</p>
<p>Would you be open to trying the <a href="${attr(links[1])}">one-page guide</a>
with your next review?</p>
<p>Thanks,<br>Sam</p>
${pixel ? `<img alt="" width="1" height="1" src="${attr(pixel)}">` : ""}
</body></html>`);

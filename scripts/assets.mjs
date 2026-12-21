import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
const dir = "public/vendor/";
await mkdir(dir, { recursive: true });
const font = "node_modules/@fontsource-variable/dm-sans/";
await copyFile(
  font + "files/dm-sans-latin-wght-normal.woff2",
  dir + "dm.woff2",
);
await copyFile(font + "LICENSE", dir + "font.txt");
await copyFile("node_modules/heroicons/LICENSE", dir + "icons.txt");
let svg = '<svg xmlns="http://www.w3.org/2000/svg">';
for (const name of "arrow-path arrow-right arrow-right-start-on-rectangle bars-3 beaker calendar-days chart-bar chevron-down cog-6-tooth cursor-arrow-rays envelope-open signal arrow-uturn-left check-circle bolt funnel".split(
  " ",
)) {
  const icon = await readFile(
    "node_modules/heroicons/16/solid/" + name + ".svg",
    "utf8",
  );
  svg +=
    '<symbol viewBox="0 0 16 16" id="' +
    name +
    '">' +
    icon.slice(icon.indexOf(">") + 1, icon.indexOf("</svg>")) +
    "</symbol>";
}
await writeFile(dir + "icons.svg", svg + "</svg>");

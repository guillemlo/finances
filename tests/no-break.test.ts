import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

/** Un número i la seva unitat no s'han de separar mai de línia: davant de %, € i ₪ hi va \u00a0, no un espai. */
test("cap text parteix un número de la seva unitat", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
  const broken = files.flatMap((f) =>
    readFileSync(join("src", f), "utf8")
      .split("\n")
      .flatMap((line, i) => (!/^\s*(\*|\/\*|\/\/|\{\/\*)/.test(line) && /["'`].*[0-9}] [%€₪]/.test(line) ? [`${f}:${i + 1}`] : [])),
  );
  expect(broken).toEqual([]);
});

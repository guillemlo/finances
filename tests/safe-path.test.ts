import { expect, test } from "vitest";

import { safeNextPath } from "@/lib/safe-path";

test("després d'entrar només es pot anar a pàgines de l'app", () => {
  expect(safeNextPath("/cartera?x=1#y")).toBe("/cartera?x=1#y");
  for (const bad of [null, "", "cartera", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "/.//evil.example", "javascript:alert(1)"])
    expect(safeNextPath(bad)).toBe("/");
});

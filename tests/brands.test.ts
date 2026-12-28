import { expect, test } from "vitest";

import { accountLogo, holdingLogo, LOGO_DOMAINS, merchantLogo } from "@/lib/brands";

const stock = (name: string, ticker: string | null) => holdingLogo({ name, ticker, kind: "stock" });

test("cada posició demana el logo que li toca", () => {
  expect(stock("Microsoft", "NASDAQ:MSFT")).toBe("/api/logo?v=2&accio=MSFT.US&web=microsoft.com");
  expect(stock("Novo Nordisk", "ETR:NOV")).toContain("web=novonordisk.com");
  expect(stock("Empresa petita", "NASDAQ:XYZ")).toBe("/api/logo?v=2&accio=XYZ.US");
  expect(stock("Empresa petita", null)).toBeNull();
  expect(holdingLogo({ name: "Ethereum", ticker: "ETH-EUR", kind: "crypto" })).toBe("/api/logo?web=ethereum.org");
  expect(holdingLogo({ name: "iShares US Index", ticker: null, kind: "fund" })).toBe("/api/logo?web=ishares.com");
  expect(accountLogo("Cartera Metal")).toBe("/api/logo?web=myinvestor.es");
});

test("els comerços es reconeixen sense confondre paraules corrents", () => {
  expect(merchantLogo("Truites Mercadona")).toContain("mercadona.es");
  expect(merchantLogo("Dividend Microsoft")).toContain("microsoft.com");
  expect(merchantLogo("Interessos N26")).toContain("n26.com");
  for (const plain of ["Menú del dia", "Parking", "Sushi", "Cafè"]) expect(merchantLogo(plain)).toBeNull();
  expect([...LOGO_DOMAINS].every((d) => /^[a-z0-9.-]+\.[a-z]+$/.test(d))).toBe(true);
});

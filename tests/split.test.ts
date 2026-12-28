import { describe, expect, test } from "vitest";

import { parseInvite } from "@/lib/split-invite";
import { applyOp, balances, equalShares, isEqualSplit, planEntries, settlements, toCents, type SplitExpense, type SplitSnapshot } from "@/lib/split-math";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [A, B, C] = [id(1), id(2), id(3)];
const expense = (n: number, paidBy: string, amount: string, people: string[], more: Partial<SplitExpense> = {}): SplitExpense => ({
  id: id(100 + n), kind: "expense", concept: `Despesa ${n}`, amount, date: "2026-12-20", paidBy, shares: equalShares(amount, people, id(100 + n)), ...more,
});
const group = (...expenses: SplitExpense[]): SplitSnapshot => ({
  id: id(9), name: "Roma", currency: "EUR", members: [{ id: A, name: "Anna" }, { id: B, name: "Biel" }, { id: C, name: "Clara" }], expenses,
});
const sum = (vs: Iterable<string>) => [...vs].reduce((a, v) => a + toCents(v), BigInt(0));

describe("repartiment", () => {
  test("a parts iguals no es perd cap cèntim", () => {
    for (const total of ["10.00", "0.01", "0.02", "99.99", "1000000.01"])
      for (let n = 1; n <= 7; n++) {
        const shares = equalShares(total, Array.from({ length: n }, (_, i) => id(i)), total);
        expect(sum(shares.map((s) => s.amount))).toBe(toCents(total));
      }
    expect(equalShares("10.00", [A, B, C]).map((s) => s.amount).sort()).toEqual(["3.33", "3.33", "3.34"]);
    expect(isEqualSplit(expense(1, A, "10.00", [A, B, C]))).toBe(true);
  });

  test("els saldos sumen zero i els pagaments deixen tothom en paus", () => {
    const g = group(expense(1, A, "100.00", [A, B, C]), expense(2, B, "31.10", [B, C]), expense(3, C, "7.77", [A, C]));
    const b = balances(g);
    expect(sum(b.values())).toBe(BigInt(0));
    const payments = settlements(b).map((p, i) => expense(50 + i, p.from, p.amount, [p.to], { kind: "transfer", concept: "" }));
    expect(payments.length).toBeLessThanOrEqual(2);
    expect([...balances({ ...g, expenses: [...g.expenses, ...payments] }).values()]).toEqual(["0.00", "0.00", "0.00"]);
  });

  test("si l'Anna paga un sopar de 40 entre dos, en Biel li deu 20", () => {
    expect(settlements(balances(group(expense(1, A, "40.00", [A, B]))))).toEqual([{ from: B, to: A, amount: "20.00" }]);
  });
});

describe("canvis al grup", () => {
  test("rebutja despeses que no quadren o amb gent de fora", () => {
    const save = (e: SplitExpense) => applyOp(group(), { op: "save", expense: e, isNew: true });
    const ok = expense(1, A, "10.00", [A, B]);
    expect(save(ok)).toHaveProperty("snapshot");
    expect(save({ ...ok, amount: "11.00" })).toEqual({ error: "invalid" });
    expect(save({ ...ok, paidBy: id(77) })).toEqual({ error: "invalid" });
    expect(save({ ...ok, shares: [{ member: id(77), amount: "10.00" }] })).toEqual({ error: "invalid" });
    expect(save({ ...ok, shares: [{ member: A, amount: "5.00" }, { member: A, amount: "5.00" }] })).toEqual({ error: "invalid" });
    expect(save({ ...ok, kind: "transfer", shares: [{ member: A, amount: "10.00" }] })).toEqual({ error: "invalid" });
  });

  test("repetir un enviament no duplica, i editar una despesa ja esborrada no la recupera", () => {
    const e = expense(1, A, "10.00", [A, B]);
    const once = applyOp(group(), { op: "save", expense: e, isNew: true }) as { snapshot: SplitSnapshot };
    const twice = applyOp(once.snapshot, { op: "save", expense: e, isNew: true }) as { snapshot: SplitSnapshot };
    expect(twice.snapshot.expenses).toHaveLength(1);
    expect(applyOp(group(), { op: "save", expense: e, isNew: false })).toEqual({ snapshot: group() });
  });

  test("no es pot treure algú que surt en una despesa", () => {
    const g = group(expense(1, A, "10.00", [A, B]));
    expect(applyOp(g, { op: "removeMember", id: B })).toEqual({ error: "memberInUse" });
    expect(applyOp(g, { op: "removeMember", id: C })).toHaveProperty("snapshot.members.length", 2);
  });
});

test("la meva part passa als moviments: crea, canvia i esborra només el que toca", () => {
  const [e1, e2, e3] = [expense(1, A, "40.00", [A, B]), expense(2, B, "9.00", [B, C]), expense(3, A, "5.00", [B], { kind: "transfer", concept: "" })];
  const first = planEntries(group(e1, e2, e3), B, [], true);
  expect(first.create.map((c) => [c.expenseId, c.share])).toEqual([[e1.id, "20.00"], [e2.id, "4.50"]]);
  const rows = first.create.map((c, i) => ({ expenseId: c.expenseId, transactionId: id(500 + i), fingerprint: c.fingerprint }));
  expect(planEntries(group(e1, e2, e3), B, rows, true)).toEqual({ create: [], update: [], remove: [] });
  const changed = planEntries(group(expense(1, A, "60.00", [A, B])), B, rows, true);
  expect(changed.update.map((u) => [u.transactionId, u.share])).toEqual([[id(500), "30.00"]]);
  expect(changed.remove.map((r) => r.expenseId)).toEqual([e2.id]);
  // Qui ho paga tot per a algú altre no té cap despesa pròpia; i sense l'opció activada no se'n crea cap de nova.
  expect(planEntries(group(expense(1, A, "10.00", [B])), A, [], true).create).toEqual([]);
  expect(planEntries(group(e1, e2, e3), B, [], false).create).toEqual([]);
});

test("un enllaç d'invitació només pot portar a un web públic amb https", () => {
  const token = "a".repeat(43);
  expect(parseInvite(` https://app.example.com/g#${token} `)).toEqual({ host: "https://app.example.com", token });
  for (const bad of [
    `http://app.example.com/g#${token}`, `https://localhost/g#${token}`, `https://127.0.0.1/g#${token}`, `https://2130706433/g#${token}`, `https://0x7f.1/g#${token}`,
    `https://[::1]/g#${token}`, `https://169.254.169.254/g#${token}`, `https://db.internal/g#${token}`, `https://nas.local./g#${token}`, `https://app.example.com:8443/g#${token}`,
    `https://u:p@app.example.com/g#${token}`, `https://app.example.com/altre#${token}`, "https://app.example.com/g#curt", "hola",
  ])
    expect(parseInvite(bad)).toBeNull();
  expect(parseInvite(`http://localhost:3055/g#${token}`)).toBeNull();
  expect(parseInvite(`http://localhost:3055/g#${token}`, true)).toEqual({ host: "http://localhost:3055", token });
});

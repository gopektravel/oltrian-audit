import { describe, expect, it } from "vitest";
import { splitSql } from "../scripts/lib/migrate";

describe("splitSql", () => {
  it("splits simple statements", () => {
    expect(splitSql("select 1; select 2;")).toEqual(["select 1", "select 2"]);
  });
  it("keeps dollar-quoted bodies intact", () => {
    const sql = `do $rls$ begin execute 'x'; end $rls$;\nselect 1;`;
    const parts = splitSql(sql);
    expect(parts.length).toBe(2);
    expect(parts[0]).toContain("$rls$ begin execute 'x'; end $rls$");
    expect(parts[1]).toBe("select 1");
  });
  it("keeps nested different dollar tags intact", () => {
    const sql = `do $a$ execute $fn$ select 1 $fn$; end $a$; select 2;`;
    const parts = splitSql(sql);
    expect(parts.length).toBe(2);
    expect(parts[0]).toContain("$fn$ select 1 $fn$");
  });
  it("ignores semicolons in strings and comments", () => {
    const parts = splitSql("select 'a;b'; -- c;d\nselect 2;");
    expect(parts.length).toBe(2);
    expect(parts[0]).toBe("select 'a;b'");
    expect(parts[1]).toContain("select 2");
  });
  it("drops comment-only chunks", () => {
    expect(splitSql("-- only a comment;\n")).toEqual([]);
  });
});

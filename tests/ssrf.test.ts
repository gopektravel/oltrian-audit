import { describe, expect, it } from "vitest";
import { BlockedUrlError, validateTargetUrl, isPublicIpForTest } from "../src/research/net/safe-fetch";

describe("SSRF target validation", () => {
  it("accepts normal public URLs", () => {
    expect(validateTargetUrl("https://example.com/").hostname).toBe("example.com");
    expect(validateTargetUrl("http://example.com:80/x").port).toBe("");
  });

  it("rejects non-http protocols", () => {
    expect(() => validateTargetUrl("file:///etc/passwd")).toThrow(BlockedUrlError);
    expect(() => validateTargetUrl("ftp://example.com")).toThrow(BlockedUrlError);
    expect(() => validateTargetUrl("gopher://example.com")).toThrow(BlockedUrlError);
  });

  it("rejects private IP literals", () => {
    for (const u of [
      "http://127.0.0.1/",
      "http://10.0.0.5/",
      "http://192.168.1.1/",
      "http://172.16.0.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::1]/",
      "http://[fd00::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://0.0.0.0/",
    ]) {
      expect(() => validateTargetUrl(u), u).toThrow(BlockedUrlError);
    }
  });

  it("rejects local hostnames and odd ports", () => {
    expect(() => validateTargetUrl("http://localhost/")).toThrow(BlockedUrlError);
    expect(() => validateTargetUrl("http://foo.local/")).toThrow(BlockedUrlError);
    expect(() => validateTargetUrl("http://example.com:6379/")).toThrow(BlockedUrlError);
  });

  it("rejects credentials in URL", () => {
    expect(() => validateTargetUrl("http://user:pass@example.com/")).toThrow(BlockedUrlError);
  });

  it("classifies IP ranges", () => {
    expect(isPublicIpForTest("93.184.216.34")).toBe(true);
    expect(isPublicIpForTest("8.8.8.8")).toBe(true);
    expect(isPublicIpForTest("192.168.0.1")).toBe(false);
    expect(isPublicIpForTest("::1")).toBe(false);
    expect(isPublicIpForTest("::ffff:10.0.0.1")).toBe(false);
  });
});

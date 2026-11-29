import { describe, it, expect } from "vitest";
import { fitUrl, thumbUrl } from "@/lib/images";

const BASE = "https://res.cloudinary.com/demo/image/upload/";

describe("menu image urls", () => {
  it("resizes Cloudinary photos", () => {
    expect(thumbUrl(`${BASE}v1795880393/oneqr/kulcha-singh/a.jpg`, 96)).toBe(
      `${BASE}c_fill,w_288,h_288,q_auto,f_auto/v1795880393/oneqr/kulcha-singh/a.jpg`
    );
    expect(fitUrl(`${BASE}sample.jpg`, 900)).toBe(`${BASE}c_limit,w_900,q_auto,f_auto/sample.jpg`);
  });

  it("does not mistake folder names for transformations", () => {
    expect(thumbUrl(`${BASE}my_menu/a.jpg`, 24)).toContain("w_72,h_72");
    expect(thumbUrl(`${BASE}food_items/a.jpg`, 24)).toContain("w_72,h_72");
  });

  it("leaves other urls unchanged", () => {
    for (const url of [
      "https://lh3.googleusercontent.com/abc=w400",
      "https://encrypted-tbn0.gstatic.com/images?q=tbn:x",
      "data:image/png;base64,AAAA",
      "/local.png",
      "",
      `${BASE}w_400,c_fill/v1/a.jpg`,
      `${BASE}s--abc123--/v1/a.jpg`,
      `${BASE}v1/logo.svg`,
      "https://res.cloudinary.com/demo/image/fetch/https://example.com/a.jpg",
    ]) {
      expect(thumbUrl(url, 96)).toBe(url);
      expect(fitUrl(url, 900)).toBe(url);
    }
  });
});

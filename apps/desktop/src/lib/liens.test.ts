import { describe, expect, it } from "vitest";
import { hote, liensDe, nomDuSite, nomPlateforme } from "./liens";

describe("liens collés", () => {
  it("un ou plusieurs liens, sans doublon, ponctuation retirée", () => {
    expect(liensDe("https://youtu.be/abc")).toEqual(["https://youtu.be/abc"]);
    expect(liensDe("regarde (https://www.tiktok.com/@a/video/1), et https://x.com/a/status/2\nhttps://x.com/a/status/2")).toEqual(["https://www.tiktok.com/@a/video/1", "https://x.com/a/status/2"]);
  });
  it("complète une adresse sans https:// ; refuse le reste", () => {
    expect(liensDe("youtube.com/watch?v=1")).toEqual(["https://youtube.com/watch?v=1"]);
    expect(liensDe("bonjour, ça va ?")).toEqual([]);
    expect(liensDe("file:///C:/a.mp4 javascript:alert(1) https://localhost/x")).toEqual([]);
  });
  it("nom du site", () => {
    expect(nomDuSite("https://m.youtube.com/shorts/1")).toBe("YouTube");
    expect(nomDuSite("https://www.exemple.fr/a")).toBe("exemple.fr");
    expect(nomDuSite("https://pasyoutube.com/a")).toBe("pasyoutube.com");
    expect(hote("pas une adresse")).toBeNull();
    expect(nomPlateforme("tiktok")).toBe("TikTok");
    expect(nomPlateforme("exemple.fr")).toBe("exemple.fr");
  });
});

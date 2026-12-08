import { describe, expect, it } from "vitest";
import { announcedKind, isAnnounced, tagsOf } from "@/lib/trends/updates";

describe("announced updates", () => {
  it("reads tags without emoji or spacing differences", () => {
    expect(tagsOf("[☀️UPD 21🏖️] Anime Adventures")).toEqual(["UPD 21"]);
    expect(tagsOf("[ UPD 21 ] Anime Adventures")).toEqual(["UPD 21"]);
    expect(tagsOf("[🎃] Adopt Me!")).toEqual(["EMOJI 🎃"]);
    expect(tagsOf("[🛡️] RIVALS")).toEqual(["EMOJI 🛡"]);
  });

  it("counts a new tag as an announced update", () => {
    expect(isAnnounced("[UPD 20] Anime Adventures", "[UPD 21] Anime Adventures")).toBe(true);
    expect(isAnnounced("Driving Empire [RP SERVERS]", "Driving Empire [2 NEW LIMITED]")).toBe(true);
    expect(isAnnounced("Steal An Egg", "[🎃 HALLOWEEN] Steal An Egg")).toBe(true);
  });

  it("counts an emoji tag swapped for another, and reads named limited-time tags as events", () => {
    expect(isAnnounced("[🏆] RIVALS", "[🎯] RIVALS")).toBe(true);
    expect(isAnnounced("[🎃] RIVALS", "[🎃] RIVALS")).toBe(false);
    expect(announcedKind("[🏖️] RIVALS", "[🎂] RIVALS")).toBe("event");
    expect(announcedKind("[🏆] RIVALS", "[🎯] RIVALS")).toBe("update");
    expect(announcedKind("Sol's RNG [ Raid HELL Mode🔥]", "Sol's RNG [ Red Full Moon Abuse🔥]")).toBe("event");
    expect(announcedKind("Sol's RNG x Ado", "[PLUS DAYS]Sol's RNG x Ado")).toBe("event");
  });

  it("ignores placeholders and countdowns with punctuation", () => {
    expect(isAnnounced("Sol's RNG [ Part 2 🎃 ]", "Sol's RNG [ PREPARING ]")).toBe(false);
    expect(isAnnounced("Sol's RNG [ Eon 1 - 21🪐]", "Sol's RNG [ 12 Hours! ]")).toBe(false);
  });

  it("ignores countdowns, removed tags and unchanged tags", () => {
    expect(isAnnounced("[🎃] Adopt Me!", "[8H⏳] Adopt Me!")).toBe(false);
    expect(isAnnounced("NFL Universe", "[1DAY] NFL Universe")).toBe(false);
    expect(isAnnounced("[UPD 21] Game", "Game")).toBe(false);
    expect(isAnnounced("[UPD 21] Game", "[ UPD 21 ] Game!")).toBe(false);
  });
});

describe("announcedKind", () => {
  it("reads seasonal and limited-time tags as events, anything else as an update", () => {
    expect(announcedKind("King Legacy", "[🐉UPD 11 PART 1🎃] King Legacy")).toBe("update");
    expect(announcedKind("Grow a Garden", "[🎃HALLOWEEN] Grow a Garden")).toBe("event");
    expect(announcedKind("Fisch", "[ADMIN ABUSE] Fisch")).toBe("event");
    expect(announcedKind("Pet Sim", "[2X WEEKEND] Pet Sim")).toBe("event");
    expect(announcedKind("Bloxburg", "[NEW MAP] Bloxburg")).toBe("update");
    // RIVALS uses emoji-only tags.
    expect(announcedKind("RIVALS", "[🎃] RIVALS")).toBe("event");
    expect(announcedKind("RIVALS", "[🏖️] RIVALS")).toBe("event");
    expect(announcedKind("RIVALS", "[🏆] RIVALS")).toBe("update");
    expect(announcedKind("[🏆] RIVALS", "[😾] RIVALS")).toBe("update");
  });
});

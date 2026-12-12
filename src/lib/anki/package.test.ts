import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { zstdCompressSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withAnkiPackage } from "./package.ts";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "anki-fixture-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function database(name: string, value: number) {
  const path = join(root, name);
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE fixture (value INTEGER)");
  db.prepare("INSERT INTO fixture VALUES (?)").run(value);
  db.close();
  return path;
}

function archive(...members: string[]) {
  const path = join(root, "fixture.apkg");
  execFileSync("zip", ["-q", path, ...members], { cwd: root });
  return path;
}

describe("Anki packages", () => {
  it("reads the modern collection and extracts media on demand", async () => {
    database("collection.anki2", 1);
    const real = database("raw.sqlite", 3);
    writeFileSync(join(root, "collection.anki21b"), zstdCompressSync(readFileSync(real)));
    writeFileSync(join(root, "meta"), Buffer.from([8, 3]));
    const name = Buffer.from("声.MP3");
    const entry = Buffer.concat([
      Buffer.from([10, name.length]),
      name,
      Buffer.from([16, 42]),
    ]);
    const media = Buffer.concat([Buffer.from([10, entry.length]), entry]);
    writeFileSync(join(root, "media"), zstdCompressSync(media));

    const audio = Buffer.alloc(42, 1);
    writeFileSync(join(root, "0"), zstdCompressSync(audio));
    const path = archive("collection.anki2", "collection.anki21b", "meta", "media", "0");
    const extracted = await withAnkiPackage(
      path,
      ({ db, version, media, readMediaFile }) => {
        expect(version).toBe(3);
        expect(db.prepare("SELECT value FROM fixture").get()).toEqual({ value: 3 });
        expect(() => db.exec("DELETE FROM fixture")).toThrow(/readonly/);
        expect(media).toEqual([{ name: "声.MP3", size: 42, extension: "mp3" }]);
        expect(readMediaFile("声.MP3")).toEqual(audio);
        expect(readMediaFile("not-in-package.mp3")).toBeNull();
        return String(db.prepare("PRAGMA database_list").get()?.file);
      },
    );
    expect(existsSync(extracted)).toBe(false);
  });

  it.each([
    ["collection.anki2", 1],
    ["collection.anki21", 2],
  ])(
    "reads legacy %s and gets media sizes from the ZIP directory",
    async (member, version) => {
      database("collection.anki2", 1);
      if (version === 2) database(member, 2);
      writeFileSync(join(root, "media"), '{"0":"clip.ogg","4":"missing"}');
      writeFileSync(join(root, "0"), "abc");

      const members = version === 2 ? ["collection.anki2", member] : [member];
      await withAnkiPackage(archive(...members, "media", "0"), (pkg) => {
        expect(pkg.version).toBe(version);
        expect(pkg.readMediaFile("clip.ogg")?.toString()).toBe("abc");
        expect(pkg.readMediaFile("missing")).toBeNull();
        expect(pkg.db.prepare("SELECT value FROM fixture").get()).toEqual({
          value: version,
        });
        expect(pkg.media).toEqual([
          { name: "clip.ogg", size: 3, extension: "ogg" },
          { name: "missing", size: null, extension: "" },
        ]);
      });
    },
  );

  it("rejects missing modern data instead of opening the decoy", async () => {
    database("collection.anki2", 1);
    writeFileSync(join(root, "meta"), Buffer.from([8, 3]));
    const path = archive("collection.anki2", "meta");
    await expect(withAnkiPackage(path, () => undefined)).rejects.toThrow(
      "collection.anki21b",
    );
  });
});

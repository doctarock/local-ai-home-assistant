import assert from "node:assert/strict";
import test from "node:test";
import { VisemeTrack, wordToVisemes } from "../../../public/avatar.visemes.js";

const shapes = (word) => wordToVisemes(word).map((viseme) => viseme.shape).join(" ");

test("words become mouth shapes", () => {
  assert.equal(shapes("map"), "PP aa PP");
  assert.equal(shapes("five"), "FF aa I FF");
  assert.equal(shapes("make"), "PP E I kk");
  assert.equal(shapes("moon,"), "PP U nn");
  assert.equal(shapes("the"), "TH aa");
  assert.equal(shapes("I'm"), "aa I PP");
  assert.equal(shapes("42"), shapes("forty") + " " + shapes("two"));
  assert.equal(shapes("—"), "");
  assert.ok(wordToVisemes("constructor").length > 3);
});

test("the mouth runs through the text and closes at the end", () => {
  const track = new VisemeTrack("map moon");
  assert.equal(track.shapeAt(0.01), "PP");
  assert.equal(track.shapeAt(0.1), "aa");
  assert.equal(track.shapeAt(0.4), "U");
  assert.equal(track.shapeAt(5), "sil");
});

test("announced words keep the mouth in step with the voice", () => {
  const track = new VisemeTrack("map moon");
  track.reachedWord(0, 1);
  assert.equal(track.shapeAt(1.9), "sil", "waits for the next announced word");
  track.reachedWord(4, 2);
  assert.equal(track.shapeAt(2.01), "PP");
  assert.ok(track.pace > 1, "learns that this voice is slower");
  track.reachedWord(0, 2.1);
  assert.equal(track.shapeAt(2.02), "PP", "never goes back to an earlier word");
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const APP_ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

function source(relative) {
  return readFileSync(path.join(APP_ROOT, relative), "utf8");
}

const plugin = source("android/app/src/main/java/com/fge/app/FgeTtsPlugin.java");
const activity = source("android/app/src/main/java/com/fge/app/MainActivity.java");
const manifest = source("android/app/src/main/AndroidManifest.xml");

test("Android registers the FgeTts Capacitor plugin", () => {
  assert.match(plugin, /@CapacitorPlugin\(name = "FgeTts"\)/);
  assert.match(activity, /registerPlugin\(FgeTtsPlugin\.class\)/);
});

test("Android manifest declares TTS_SERVICE query for Android 11+", () => {
  assert.match(manifest, /<queries>[\s\S]*android\.intent\.action\.TTS_SERVICE[\s\S]*<\/queries>/);
});

test("FgeTtsPlugin exposes speak/stop/isAvailable and releases engine on destroy", () => {
  assert.match(plugin, /public void speak\(PluginCall call\)/);
  assert.match(plugin, /public void stop\(PluginCall call\)/);
  assert.match(plugin, /public void isAvailable\(PluginCall call\)/);
  assert.match(plugin, /Locale\.FRANCE/);
  assert.match(plugin, /tts\.shutdown\(\)/);
  assert.match(plugin, /handleOnDestroy\(\)/);
});

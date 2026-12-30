"""Assertions on actual packaged build; no network, no ad requests."""
import pathlib
import sys
import xml.etree.ElementTree as ET
import zipfile

qa = sys.argv[1] == "true"
assert sys.argv[1] in {"true", "false"}
apk = pathlib.Path(sys.argv[2])
evidence = pathlib.Path(sys.argv[3])
root = ET.parse(evidence / "manifest.xml").getroot()
android = "{http://schemas.android.com/apk/res/android}"
application = root.find("application")
assert application is not None
assert root.get("package") == "io.github.ellamachine.brickdrop" + (".admobqavoice7" if qa else "")
metadata = {m.get(android + "name"): m.get(android + "value") for m in application.findall("meta-data")}
permissions = {p.get(android + "name") for p in root.findall("uses-permission")}
for p in ("com.google.android.gms.permission.AD_ID", "android.permission.ACCESS_COARSE_LOCATION", "android.permission.ACCESS_FINE_LOCATION", "android.permission.VIBRATE"):
    assert p not in permissions, p
assert not any(a.get(android + "name") == "android.intent.action.TTS_SERVICE" for a in root.findall("queries/intent/action")), "Bundled voice must not query TTS services"
app_id = metadata.get("com.google.android.gms.ads.APPLICATION_ID")
if qa:
    assert app_id == "ca-app-pub-3940256099942544~3347511713", app_id
    assert application.get(android + "allowBackup") == "false"
    assert application.get(android + "label") == "Brick Drop (SYSTEM BARS TEST ADS)"
else:
    assert app_id is None
    assert not any("ads" in (p.get(android + "name") or "").lower() for p in application.findall("provider"))
deps = ["com.google.android.libraries.ads.mobile.sdk:ads-mobile-sdk", "com.google.android.ump:user-messaging-platform"]
debug = (evidence / "debug-dependencies.txt").read_text()
release = (evidence / "release-dependencies.txt").read_text()
for dep in deps:
    assert (dep in debug) == qa, dep
    assert dep not in release, dep
    assert not any(dep in line and "FAILED" in line for line in debug.splitlines()), dep
with zipfile.ZipFile(apk) as package:
    descriptor = b"Lio/github/ellamachine/brickdrop/BrickFeedbackPlugin;"
    assert any(descriptor in package.read(name) for name in package.namelist() if name.startswith("classes") and name.endswith(".dex")), "Native feedback bridge not packaged"
    dex = b"".join(package.read(n) for n in package.namelist() if n.startswith("classes") and n.endswith(".dex"))
    assert b"Lio/github/ellamachine/brickdrop/SystemBarPolicy;" in dex and b"configureSystemBars" in dex and b"refreshSystemBarAppearance" in dex, "Native system bars correction missing"
    config = __import__("json").loads(package.read("assets/capacitor.config.json"))
    assert config["plugins"]["SystemBars"] == {"style": "DARK", "hidden": False, "insetsHandling": "disable"}
    assert b"chooseAudience" in dex and b"prepareOptionalReward" in dex and b"beginAutomaticPrivacy" not in dex
    for f in ("index.html", "sw.js", "manifest.webmanifest", "assets/env-snow.jpg", "assets/env-jungle.jpg", "assets/env-volcano.jpg", "assets/env-spring.jpg", "assets/env-summer.jpg", "assets/env-autumn.jpg", "assets/env-desert.jpg", "assets/env-cosmos.jpg", "assets/voice-bank.json", "assets/voice-license.txt"):
        expected = pathlib.Path("www", f).read_bytes()
        assert package.read("assets/public/" + f) == expected, f
suite = pathlib.Path("android/app/build/test-results/testDebugUnitTest/TEST-io.github.ellamachine.brickdrop.BrickRewardAttemptTest.xml")
tests = ET.parse(suite).getroot()
assert int(tests.get("tests", "0")) == 6, tests.attrib
assert all(int(tests.get(k, "0")) == 0 for k in ("failures", "errors", "skipped")), tests.attrib
audience_suite = pathlib.Path("android/app/build/test-results/testDebugUnitTest/TEST-io.github.ellamachine.brickdrop.BrickAudienceChoiceTest.xml")
audience_tests = ET.parse(audience_suite).getroot()
assert int(audience_tests.get("tests", "0")) == 3, audience_tests.attrib
assert all(int(audience_tests.get(k, "0")) == 0 for k in ("failures", "errors", "skipped")), audience_tests.attrib
bar_suite = pathlib.Path("android/app/build/test-results/testDebugUnitTest/TEST-io.github.ellamachine.brickdrop.SystemBarPolicyTest.xml")
bar_tests = ET.parse(bar_suite).getroot()
assert int(bar_tests.get("tests", "0")) == 4, bar_tests.attrib
assert all(int(bar_tests.get(k, "0")) == 0 for k in ("failures", "errors", "skipped")), bar_tests.attrib
providers = [p.get(android + "name") for p in application.findall("provider")]
(evidence / "package-check.txt").write_text(
    f"PASS: debug QA={qa}, package={root.get('package')}, six native lifecycle, three audience-choice and four system-bar policy tests, exact assets, permission and dependency gates.\n"
    f"Providers for manual startup/manifest review: {providers}\n"
    "No runtime AdMob or UMP requests were tested. This is not device acceptance.\n"
)
print((evidence / "package-check.txt").read_text())

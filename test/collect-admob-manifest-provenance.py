"""Capture exact Android merger decision blocks, without installing/running APK."""
import json
import pathlib
import shutil
import sys
import xml.etree.ElementTree as ET

qa = sys.argv[1] == "true"
assert sys.argv[1] in {"true", "false"}
out = pathlib.Path(sys.argv[2])
out.mkdir(exist_ok=False)
build = pathlib.Path("android/app/build")
report = build / "outputs/logs/manifest-merger-debug-report.txt"
assert report.is_file(), report
shutil.copyfile(report, out / "manifest-merger-debug-report.txt")
blames = sorted(build.glob("intermediates/**/manifest-merger-blame-debug-report.txt"))
assert blames, "Missing Android manifest blame evidence"
for i, item in enumerate(blames):
    shutil.copyfile(item, out / f"manifest-merger-blame-{i}.txt")
manifests = sorted(build.glob("intermediates/**/processDebugMainManifest/**/AndroidManifest.xml"))
assert len(manifests) == 1, manifests
manifest = manifests[0]
shutil.copyfile(manifest, out / "merged-manifest.xml")
root = ET.parse(manifest).getroot()
ns = "{http://schemas.android.com/apk/res/android}"
package = "io.github.ellamachine.brickdrop" + (".admobqavoice2" if qa else "")
assert root.get("package") == package, root.get("package")
permissions = {p.get(ns + "name") for p in root.findall("uses-permission")}
expected = {"android.permission.INTERNET", package + ".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"}
if qa:
    expected.update("android.permission." + s for s in (
        "ACCESS_NETWORK_STATE", "READ_BASIC_PHONE_STATE", "WAKE_LOCK", "FOREGROUND_SERVICE"))
assert permissions == expected, (permissions, expected)
app = root.find("application")
assert app is not None
initializers = {m.get(ns + "name") for p in app.findall("provider")
                if p.get(ns + "name") == "androidx.startup.InitializationProvider"
                for m in p.findall("meta-data")}
assert ("androidx.work.WorkManagerInitializer" in initializers) == qa
lines = report.read_text().splitlines()

def record(key):
    # Each decision tree node starts at column one; keep the original evidence
    # including ADDED/MERGED/REJECTED/INJECTED lines, not a guessed AAR origin.
    matches = [i for i, line in enumerate(lines) if line.strip() == key and not line[:1].isspace()]
    assert len(matches) == 1, (key, matches)
    start = matches[0]
    end = start + 1
    while end < len(lines) and (not lines[end] or lines[end][:1].isspace()
                                or lines[end].startswith(("ADDED", "MERGED", "REJECTED", "INJECTED", "REMOVED"))):
        end += 1
    return "\n".join(lines[start:end])

sections = {}
for permission in sorted(permissions):
    sections[permission] = record("uses-permission#" + permission)
if qa:
    sections["androidx.work.WorkManagerInitializer"] = record("meta-data#androidx.work.WorkManagerInitializer")
    # Capture removals where the decision tree contains the nodes.
    for permission in ("com.google.android.gms.permission.AD_ID", "android.permission.ACCESS_COARSE_LOCATION",
                       "android.permission.ACCESS_FINE_LOCATION"):
        key = "uses-permission#" + permission
        if key in lines:
            sections["excluded:" + permission] = record(key)
result = {"qa": qa, "package": package, "permissions": sorted(permissions),
          "startupInitializers": sorted(initializers), "decisionTreeSections": sections,
          "scope": "Static Android manifest merge only; no app installation, execution, or ad requests."}
(out / "permission-provenance.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps(result, indent=2))

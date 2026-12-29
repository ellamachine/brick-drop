# Brick Arrangement — isolated AdMob QA SDK source draft

**Status: source-only draft, NOT compiled, connected, monetized or released.**
This successor is based on the independently preserved disabled-bridge checkpoint
BRICK-ADMOB-DISABLED-BRIDGE-DRAFT-20261227-1855
(source SHA-256 7047dacc10f5d6ad525023e989f1b38d39d511467bc359c58e4b3f4c84104387).
Ultimate game baseline is clean main 99e0247b7b17543f14af070f7675350b9065023e, unchanged.

Albert stated the game's intended audience is teens and adults. That is not a
player-age declaration, consent, approval to target minors, or permission to use
personalized/live ads. For this QA draft only, all test-ad requests require a
local native declaration of age 18+, optional affirmative app-level permission,
and a fresh successful Google UMP eligibility check. Under 18, unknown, not
answered, refusal, expiry, consent update error or no eligibility keeps ads off.
The game itself remains playable without an age choice or ads. No exact date of
birth, name, device identifier or age value is sent to JavaScript or stored by
the game's age screen. The boolean adult declaration lives in the Activity
provider only; this is voluntary self-declaration for controlled adult QA, not
verified age assurance or a claim that the production family/teen policy is satisfied.

## Build isolation

- Normal debug and every release select SDK-free DisabledBrickRewardProvider
  through separate debug/release factory source sets. Native status is disabled;
  no sample ID manifest, SDK dependencies, UMP or ad view is selected by default.
- Only an explicit Gradle **project property** `-PbrickAdmobQa=true` selects the
  alternate debug factory and source folder, its manifest, and conditional
  debugImplementation dependencies. QA applicationId is additionally suffixed
  `.admobqavoice1`, version name marked, and launcher label uses VOICE TEST ADS. The
  provider independently verifies that package name before becoming available.
- Pinned candidate dependencies: Google GMA Next-Gen
  `com.google.android.libraries.ads.mobile.sdk:ads-mobile-sdk:1.7.0` and
  UMP `com.google.android.ump:user-messaging-platform:4.0.0`.
  Google's documented minimum API24 and compile API35 are met by current source
  minSdk26 and compileSdk37. Java21, Capacitor9.1.1, AGP9.4.1 and Gradle9.8.2
  are inherited. Actual dependency resolution and SDK/native compatibility
  have not been verified. The Mac has no Java runtime; no SDK/Gradle/JDK
  installation or build was attempted. Existing targetSdk variable37 is not
  explicitly used in app defaultConfig: inspect actual merged target SDK during
  separate build review; this unrelated field was not changed here.
- Sample public Google app ID
  `ca-app-pub-3940256099942544~3347511713` and sample rewarded unit
  `ca-app-pub-3940256099942544/5224354917` appear only in this test source,
  QA manifest and documentation. No live owner publisher/app/unit ID or
  test-device identifier. No mediation, app-open, banner, daily or Zen ads.
- QA manifest removes AD_ID and device location permissions using manifest
  merge rules and disables app backup for this variant. Inspect the **actual**
  merged manifest and runtime classpath before installation; source isolation
  is not proof of transitive AAR manifest or startup behavior. Do not launch
  any QA artifact if SDKs or permissions appear in the default/release variant,
  or if unexpected auto-initializing providers are found. The official SDK
  explicitly requires initialization, but actual AAR startup behavior has not
  been inspected here.

## Native age, privacy and reward lifecycle

The common plugin is registered before Capacitor BridgeActivity loads. Factory
selection defaults to the disabled provider. The QA provider constructor and
status checks do not initialize ad SDKs or request Google consent. Only the
native Settings > Test Ad Privacy dialog can prompt a neutral age range
(Under 13, 13–17, 18 or older, Prefer not to answer), and then ask for voluntary
test-ad opt-in; underage/unknown waits ad-free for this Activity. There is no
WebView method that writes age or consent values. The app's QA privacy entry
is hidden in web/default status, available in the explicit QA build, and
allows review of required UMP privacy options or turning test ads off.
The native app-level age declaration and opt-in are local and do not replace
UMP. UMP uses the official app ID and requestConsentInfoUpdate(), then
loadAndShowConsentFormIfRequired(); recheck canRequestAds(). No cached status
fallback after failure. A successful check is limited to this Activity and a
conservative 12-hour local age/consent session. The privacy control can
revalidate by explicit user action. Google UMP eligibility does not mean
personalization consent, and test app IDs may not have configured privacy
messages. Real UMP message verification needs an approved account and
published message. Do not fake age or consent to pass the integration.
No initialization prior to those runtime gates. Next-Gen init is performed
on a worker thread only after the consent gate, using an InitializationConfig
with RequestConfiguration.PublisherPrivacyPersonalizationState.DISABLED,
setCoarseLocationCollectionEnabled(false), and max ad content rating G.
The provider additionally requires first-party publisher ID disablement to
persist before becoming ad-ready. These are privacy limiting controls, not
a promise that the Google SDK will process no device/network information.
No user targeting fields, exact age, keywords, publisher ID or consent
assertion is supplied by JavaScript to the ad request. A runtime disablement
prevents future provider loads/shows; Google SDK initialization cannot be
undone once completed, so do not claim it unloads the library on opt-out.

Only user-initiated optional reward at Classic/Timed game over (not Daily/Zen)
can invoke the native provider. The free End Game/restart remains visible.
The native provider loads the documented sample rewarded unit on demand,
not preload. It rechecks consent and current resumed Activity before load
and show. Google onUserEarnedReward is the only earned-signal input; a
matching native attempt is completed once after normal eligible dismissal.
Errors, missing fill, timeout, cancel, wrong token, early dismissal and stale
Activity do not grant rewards; late callbacks are discarded. A cancelled
already-shown ad remains marked active until terminal dismissal/failure to
avoid overlap. JavaScript applies only a once-matching result for the same
game/mode/board/score/lives, not a timer. It sends only attempt token and
master mute preference (the SDK respects master mute). Native privacy/ad
pending pauses game audio and restores preferences afterward. No automatic
Zen sponsored break or daily unlock. Normal gameplay/offline restart remains.

## Validation performed

- Original 14 Node tests plus three focused QA tests pass (17/17):
  existing gameplay, score, settings/audio, offline worker, no fake reward,
  web/default/unknown gates, duplicate, stale/error/dismissed results,
  Zen uninterrupted, daily lock; QA native-only privacy call passes no
  JS age/consent/ID, stale status cannot re-enable controls, static source
  isolation/Sample-ID/consent checks.
- Six native JVM JUnit definitions cover earned then dismissed exactly once,
  pre-show earned not accepted, dismissal without earned, failure/revocation,
  cancel showing remains busy, cancel loading prevents show. They are **unrun**
  because this Mac has no Java runtime. Java/Gradle/SDK compilation, merged
  manifest and actual SDK callbacks still need verification.
- No SDK dependency downloaded, no SDK initialization, consent update,
  ad request, user data collection, account creation, GitHub/CI/write to
  production, publication or USB change. No test ad revenue claim.

## Next gate: only after separate owner approval, on a suitable isolated build machine

First verify JDK21, Node24, Android SDK platform37, exact package-lock, Gradle and
AGP and use a new isolated checkout. Sync exact web assets with npm ci and
npx cap sync android; compare generated assets back to www. Keep normal and
QA output directories distinct. Build the standard variant first without
the property; verify its debug/release runtime classpaths and merged manifests
contain no GMA/UMP/sample IDs and disabled factory; run ordinary tests.
For an approved QA-only branch/build explicitly add
`-PbrickAdmobQa=true` to the debug Gradle unit/build command (e.g.
`./gradlew :app:testDebugUnitTest :app:assembleDebug --no-daemon -PbrickAdmobQa=true`).
Do not do that against main, and do not publish. Inspect actual merged
debug manifest and APK package/label, app permissions, dependency graph,
SDK startup providers and release no-SDK proof even with property set.
If actual SDK APIs/dependencies or manifest do not match the source assumptions,
stop and repair in the isolated candidate, not main. Run the six JVM tests.

Only after build review, with an authorized adult test operator on a test
Android device/emulator, verify fresh launch has no actual ad/UMP request from
the provider before native adult declaration and opt-in. Unknown/under 18
must remain off, including after offline startup. Confirm UMP responses and
form handling; do not manufacture consent. Use Google demo ads with visible
TEST AD label only, not live ads. Check dismissal without reward, error/no
fill, interrupted/late callback, cancellation, exact one reward, restart,
mode change, process death, consent/privacy revocation, master mute, and
normal offline gameplay. Physical/audio QA not yet done. No live traffic
or real IDs. If a sample app does not provide configured privacy form, document
that limitation rather than assert UMP form acceptance.

Real production readiness is a later separate project gate: owner's approved
AdMob account, correct Play Console target-audience declarations (teens/adults
only as stated; if actual children/mixed policy applies review Families and
certified SDK versions before any ad), store listing/contains ads/content
rating/data safety/privacy policy, unique live app/ad unit IDs, approved
supported-store linkage/app readiness and owner publisher app-ads.txt on
linked developer **root** domain (a Github Pages /brick-drop/ subfolder alone
is insufficient). No live publisher ID or activation until separately approved.

## Official reference signatures verified 27 December 2026

- Next-Gen 1.7.0 setup/worker-thread explicit init and min sdk/compile sdk:
  https://developers.google.com/admob/android/next-gen/quick-start
- `MobileAds.initialize(Context, InitializationConfig)`, isInitialized(),
  putPublisherFirstPartyIdEnabled(boolean) result, setUserMutedApp(boolean):
  https://developers.google.com/admob/android/next-gen/reference/com/google/android/libraries/ads/mobile/sdk/MobileAds
- `InitializationConfig.Builder(String).setRequestConfiguration(RequestConfiguration).build()`:
  https://developers.google.com/admob/android/next-gen/reference/com/google/android/libraries/ads/mobile/sdk/initialization/InitializationConfig.Builder
- RequestConfiguration.Builder privacy disabled, max rating, coarse location:
  https://developers.google.com/admob/android/next-gen/targeting
  https://developers.google.com/admob/android/next-gen/reference/com/google/android/libraries/ads/mobile/sdk/common/RequestConfiguration.Builder
- RewardedAd.load, AdRequest.Builder(String), show(Activity, OnUserEarnedRewardListener),
  setAdEventCallback, destroy, onAdDismissedFullScreenContent and onAdFailedToShowFullScreenContent:
  https://developers.google.com/admob/android/next-gen/rewarded/single-load
  https://developers.google.com/admob/android/next-gen/reference/com/google/android/libraries/ads/mobile/sdk/rewarded/RewardedAd
  https://developers.google.com/admob/android/next-gen/reference/com/google/android/libraries/ads/mobile/sdk/rewarded/RewardedAdEventCallback
  https://developers.google.com/admob/android/next-gen/reference/com/google/android/libraries/ads/mobile/sdk/common/AdLoadCallback
  https://developers.google.com/admob/android/next-gen/reference/com/google/android/libraries/ads/mobile/sdk/common/AdRequest.Builder
- Official public sample test IDs, test-only:
  https://developers.google.com/admob/android/next-gen/test-ads
- UMP 4.0.0 setup, consent update/form/eligibility/privacy choices:
  https://developers.google.com/admob/android/next-gen/privacy
  https://developers.google.com/admob/android/next-gen/reference/privacy/com/google/android/ump/ConsentInformation
- Android source set, manifest merge, and conditional debug build concepts:
  https://developer.android.com/build/build-variants
  https://developer.android.com/build/manage-manifests
- Reward policy, root app-ads.txt, Play audience/Families:
  https://support.google.com/admob/answer/7313578
  https://support.google.com/admob/answer/9363762
  https://support.google.com/googleplay/android-developer/answer/9893335

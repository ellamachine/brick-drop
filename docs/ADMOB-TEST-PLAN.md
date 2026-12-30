# Brick Arrangement — isolated AdMob QA SDK source draft

**Status: isolated source candidate; no production release, no live ads.** Source parent: verified Badges and Share commit e625905f7b94afdfc4bd3a7904b654beaa604edf. Previous QA CI run 52636401852 passed both debug variants. This isolated revision corrects the real Android status/navigation bar contrast with a native opaque navy band and light system glyphs, keeps native controls visible, and applies system-bar/cutout insets only once. The actual game HTML and assets are unchanged. Physical three-button and gesture mode must still be verified. Separate Classic difficulty profiles, local unassisted records and clearer Daily local challenge are introduced; existing Standard scoring and legacy storage are retained. Albert reported the Home button blended into the dark header; this candidate makes both Home controls opaque bright icy blue with a navy house icon and larger label across all eight worlds. Navigation, voice and test-ad logic are unchanged. Albert confirmed the bundled voice speaks on his tablet. Main remains untouched. The revised test-only app uses the uniquely separate package .admobqavoice7 and a neutral age selection at first Tap to Play. There is no duplicate skip/advertising wording; all truthful age choices and Prefer not to say are equally presented. Only a coarse locally stored choice (adult, underage or unknown) is retained; no DOB, sign-in, Google/Apple identity or account data. An unknown or underage choice keeps ordinary gameplay ad-free and is remembered. Deliberate Settings correction invalidates old permission. An adult may turn off optional offers. No actual age verification claim. This is not evidence of production privacy or Families policy compliance.

## Build isolation

- Normal debug and every release select SDK-free DisabledBrickRewardProvider
  through separate debug/release factory source sets. Native status is disabled;
  no sample ID manifest, SDK dependencies, UMP or ad view is selected by default.
- Only an explicit Gradle **project property** `-PbrickAdmobQa=true` selects the
  alternate debug factory and source folder, its manifest, and conditional
  debugImplementation dependencies. QA applicationId is additionally suffixed
  `.admobqavoice7`, version name marked, and launcher label uses SYSTEM BARS TEST ADS. The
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

Common provider defaults SDK-free. The first trusted Tap to Play in the QA package invokes a neutral native chooser; under13, 13–17, 18 or older, prefer not to say; dismissing also records unknown. No network, account, SDK initialization or Google consent request occurs from the choice. A remembered coarse local value means no modal on cold restart. No age dialog at Game Over. The optional adult-only Game Over Watch CTA starts fresh UMP when needed and continues that same trusted tap directly into the sample ad only if the native status explicitly reports no newly required consent form, and the game, mode, score, lives, foreground and mute state remain current within 30 seconds. If a required/unknown Google form occurs, return to Game Over, then Watch is available by a new deliberate tap only if eligible. No unsolicited or stale playback, no duplicate proprietary consent toggle/dialog. UMP loads and shows required Google consent forms only if required. It must report canRequestAds() after fresh successful check; that is eligibility, not proof of personalized-ad consent. No stale result or guessed Google consent. An account-derived age is not used. Decline or skip the optional reward; free restart always. Unknown/underage and ads-off values prevent offers. Settings > Privacy offers deliberate age correction, turning optional offers off/on, and for adults an explicit Google choices update/review when required. Correction or privacy review invalidates old grants. Settings does not initialize or request ads. Only consent-approved adult-initiated sample reward can initialize GMA. User can always play offline.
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

## Validation scope

This successor runs the inherited game and voice regressions plus focused first-launch age-choice, optional Game Over CTA, unknown/minor/no-offer, explicit privacy correction, no stale/repeated UI checks, native audience choice JVM tests, and unchanged reward lifecycle. Current evidence is recorded in the dated source/CI recovery checkpoint; a passing debug APK is not device acceptance. Previous physical bundled voice has been confirmed; new consent and sample-ad runtime must be checked on an authorized adult's test device. No sample ad click-through, live advertising, production publication, account extraction or paid service included.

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

## Navigation and feedback acceptance

Use the visible HOME button in a running game or Game Over. Home shows current saved mode/score, Resume Game or Return to Results, independent mode choices, and Settings. Home does not replace the board; Timed countdown pauses and persists its remaining seconds. Android system Back closes child settings/levels/tutorial, then goes Home; a Back from Home backgrounds the app rather than resetting game data. Verify actual phone and tablet hit targets and cold resume. The settings main list keeps real Voice/Sound/Music/Scenery controls, Haptics only where support is available, neutral Privacy entry, and tutorial. No user-facing test voice or vibration controls. A physically confirmed old voice bank remains byte-exact. Level transition shows a single earned level celebration, short original deterministic sparkles, and static reduced-motion card; no gambling or extra gameplay reward. Verify actual Android rendering and animation.

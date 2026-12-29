package io.github.ellamachine.brickdrop;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import androidx.annotation.NonNull;

import com.getcapacitor.PluginCall;
import com.google.android.libraries.ads.mobile.sdk.MobileAds;
import com.google.android.libraries.ads.mobile.sdk.common.AdLoadCallback;
import com.google.android.libraries.ads.mobile.sdk.common.AdRequest;
import com.google.android.libraries.ads.mobile.sdk.common.FullScreenContentError;
import com.google.android.libraries.ads.mobile.sdk.common.LoadAdError;
import com.google.android.libraries.ads.mobile.sdk.common.RequestConfiguration;
import com.google.android.libraries.ads.mobile.sdk.initialization.InitializationConfig;
import com.google.android.libraries.ads.mobile.sdk.rewarded.RewardedAd;
import com.google.android.libraries.ads.mobile.sdk.rewarded.RewardedAdEventCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import java.util.ArrayList;
import java.util.List;

/**
 * Real Google SDK API source, linked solely by the explicit AdMob QA debug build.
 * Public Google sample IDs only. No SDK or UMP call on construction or status query.
 * Every state transition is serialized on Android's main thread except SDK init.
 */
final class GoogleTestRewardProvider implements BrickRewardProvider {
    private static final String TEST_APP_ID = "ca-app-pub-3940256099942544~3347511713";
    private static final String TEST_REWARDED_UNIT = "ca-app-pub-3940256099942544/5224354917";
    private static final String QA_PACKAGE = "io.github.ellamachine.brickdrop.admobqavoice2";
    private final Activity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final boolean qaPackage;

    // The audience of the app is not the age of the individual. No age is supplied by JS.
    // Only coarse local age choice is remembered; never a date of birth or account identity.
    // UMP and request permission are fresh, process-local, and fail closed.
    private final SharedPreferences preferences;
    private BrickAudienceChoice audience;
    private boolean adsDisabled;
    private boolean adultConfirmed;
    private boolean locallyOptedIn;
    private boolean consentFresh;
    private long consentFreshAt;
    private static final long CONSENT_SESSION_LIMIT_MS = 12L * 60L * 60L * 1000L;
    private ConsentInformation consentInformation;
    private boolean awaitingConsentUpdate;
    private boolean requiresUserWatchAgain = true;

    private boolean sdkReady;
    private boolean initializationRunning;
    private volatile boolean initializationPermitted;
    private boolean resumed;
    private boolean destroyed;

    private PluginCall settingsCall;
    private int settingsGeneration;
    private AlertDialog ownedDialog;
    private ActiveAttempt active;

    private static final class ActiveAttempt {
        final BrickRewardAttempt lifecycle;
        final PluginCall call;
        RewardedAd ad;
        ActiveAttempt(String id, PluginCall call) {
            this.lifecycle = new BrickRewardAttempt(id);
            this.call = call;
        }
    }

    GoogleTestRewardProvider(Activity activity) {
        this.activity = activity;
        this.qaPackage = QA_PACKAGE.equals(activity.getPackageName());
        preferences = activity.getSharedPreferences("brick-local-audience-v1", Context.MODE_PRIVATE);
        try {
            audience = BrickAudienceChoice.fromStored(preferences.getString("audience", null));
            adsDisabled = preferences.getBoolean("adsDisabled", false);
        } catch (RuntimeException failure) {
            audience = BrickAudienceChoice.UNKNOWN; adsDisabled = true;
        }
        adultConfirmed = audience.allowsAdultAds();
    }

    private void onMain(Runnable operation) {
        if (Looper.myLooper() == Looper.getMainLooper()) operation.run();
        else main.post(operation);
    }

    private boolean activityValid() {
        return qaPackage && !destroyed && !activity.isFinishing() && !activity.isDestroyed();
    }

    private boolean consentAllowsRequests() {
        // canRequestAds is not consulted until a fresh, successful UMP update/form.
        if (!activityValid() || !adultConfirmed || adsDisabled || !locallyOptedIn ||
                !consentFresh || consentInformation == null ||
                SystemClock.elapsedRealtime() - consentFreshAt >= CONSENT_SESSION_LIMIT_MS) return false;
        try { return consentInformation.canRequestAds(); }
        catch (RuntimeException | LinkageError failure) { return false; }
    }

    private boolean readyForReward() {
        return consentAllowsRequests() && sdkReady;
    }

    private boolean optionalRewardAvailable() {
        return activityValid() && adultConfirmed && !adsDisabled && settingsCall == null && active == null;
    }

    private com.getcapacitor.JSObject currentStatus() {
        com.getcapacitor.JSObject status = BrickRewardProvider.status(activityValid(), readyForReward(),
                adultConfirmed, consentAllowsRequests());
        status.put("needsAgeChoice", activityValid() && audience == BrickAudienceChoice.UNSET);
        status.put("optionalRewardAvailable", optionalRewardAvailable());
        status.put("adsDisabled", adsDisabled);
        status.put("requiresUserWatchAgain", requiresUserWatchAgain);
        return status;
    }

    // Only called from trusted Tap to Play; no network, SDK, or ad action.
    @Override public void chooseAudience(PluginCall call) {
        onMain(() -> {
            if (!activityValid() || !resumed || audience != BrickAudienceChoice.UNSET ||
                    settingsCall != null || active != null) {
                call.resolve(currentStatus()); return;
            }
            settingsCall = call;
            showAgeRange(++settingsGeneration);
        });
    }

    // The user's voluntary bonus CTA is the local opt-in to check current Google choices.
    // No duplicate proprietary consent prompt; an actual Google form is shown only if required.
    // This method does not load/show an ad; the trusted Watch intent may continue
    // only when the fresh check explicitly reports no new required consent form.
    @Override public void prepareOptionalReward(PluginCall call) {
        onMain(() -> {
            if (!optionalRewardAvailable() || !resumed || readyForReward()) {
                call.resolve(currentStatus()); return;
            }
            settingsCall = call;
            requiresUserWatchAgain = true;
            locallyOptedIn = true;
            refreshConsent(++settingsGeneration);
        });
    }

    @Override public void getStatus(PluginCall call) {
        onMain(() -> call.resolve(currentStatus()));
    }

    /**
     * Native, explicit privacy/age UI. The WebView cannot set an age or consent value.
     * A remembered response is never automatically prompted again; correction is deliberate.
     */
    @Override public void openPrivacySettings(PluginCall call) {
        onMain(() -> {
            if (!activityValid() || !resumed || active != null || settingsCall != null) {
                call.resolve(currentStatus());
                return;
            }
            settingsCall = call;
            final int generation = ++settingsGeneration;
            showOptions(generation);
        });
    }

    private boolean settingsCurrent(int generation) {
        return settingsCall != null && settingsGeneration == generation && activityValid();
    }

    private void finishSettings(int generation) {
        if (settingsCall == null || settingsGeneration != generation) return;
        final PluginCall call = settingsCall;
        settingsCall = null;
        ownedDialog = null;
        awaitingConsentUpdate = false;
        call.resolve(currentStatus());
    }

    private void invalidateConsent() {
        requiresUserWatchAgain = true;
        locallyOptedIn = false;
        consentFresh = false;
        initializationPermitted = false;
        awaitingConsentUpdate = false;
    }

    private void storeAudience(int generation, BrickAudienceChoice selected) {
        if (!settingsCurrent(generation)) return;
        // Corrections always invalidate any old authorization. Never persist a consent grant.
        invalidateConsent();
        try {
            boolean saved = preferences.edit().putString("audience", selected.name()).commit();
            audience = saved ? selected : BrickAudienceChoice.UNKNOWN;
        } catch (RuntimeException failure) { audience = BrickAudienceChoice.UNKNOWN; }
        adultConfirmed = audience.allowsAdultAds();
        finishSettings(generation);
    }

    private void storeAdsDisabled(boolean value) {
        invalidateConsent();
        try { adsDisabled = preferences.edit().putBoolean("adsDisabled", value).commit() ? value : true; }
        catch (RuntimeException failure) { adsDisabled = true; }
    }

    private void showAgeRange(int generation) {
        if (!settingsCurrent(generation)) return;
        try {
            ownedDialog = new AlertDialog.Builder(activity)
                    .setTitle("Choose your age group")
                    .setItems(new String[]{"Under 13", "13–17", "18 or older", "Prefer not to say"},
                            (dialog, which) -> storeAudience(generation, BrickAudienceChoice.fromSelection(which)))
                    .setNegativeButton("Skip — play without ads", (dialog, which) -> storeAudience(generation, BrickAudienceChoice.UNKNOWN))
                    .setOnCancelListener(dialog -> storeAudience(generation, BrickAudienceChoice.UNKNOWN))
                    .create();
            ownedDialog.show();
        } catch (RuntimeException failure) {
            storeAudience(generation, BrickAudienceChoice.UNKNOWN);
        }
    }

    private boolean privacyOptionsRequired() {
        if (consentInformation == null) return false;
        try {
            return consentInformation.getPrivacyOptionsRequirementStatus() ==
                    ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
        } catch (RuntimeException | LinkageError failure) { return false; }
    }

    private void showOptions(int generation) {
        if (!settingsCurrent(generation)) return;
        final List<String> labels = new ArrayList<>();
        final List<Runnable> actions = new ArrayList<>();
        labels.add("Change age group");
        actions.add(() -> {
            // Clear the old durable adult choice before showing a correction dialog.
            // If storage fails, don't pretend a new age choice was saved.
            invalidateConsent();
            adultConfirmed = false;
            audience = BrickAudienceChoice.UNKNOWN;
            try {
                if (!preferences.edit().putString("audience", audience.name()).commit()) {
                    finishSettings(generation); return;
                }
            } catch (RuntimeException failure) { finishSettings(generation); return; }
            showAgeRange(generation);
        });
        if (adultConfirmed) {
            labels.add("Review Google privacy choices");
            actions.add(() -> reviewPrivacy(generation));
        }
        if (adultConfirmed) {
            labels.add(adsDisabled ? "Allow optional ad offers" : "Turn off optional ad offers");
            actions.add(() -> { storeAdsDisabled(!adsDisabled); finishSettings(generation); });
        }
        labels.add("Close");
        actions.add(() -> finishSettings(generation));
        try {
            ownedDialog = new AlertDialog.Builder(activity)
                    .setTitle("Age & ad privacy")
                    .setItems(labels.toArray(new String[0]), (dialog, which) -> {
                        if (settingsCurrent(generation)) actions.get(which).run();
                    })
                    .setOnCancelListener(dialog -> finishSettings(generation))
                    .create();
            ownedDialog.show();
        } catch (RuntimeException failure) { failConsent(generation); }
    }

    private void failConsent(int generation) {
        if (!settingsCurrent(generation)) return;
        requiresUserWatchAgain = true;
        locallyOptedIn = false;
        consentFresh = false;
        initializationPermitted = false;
        awaitingConsentUpdate = false;
        finishSettings(generation);
    }

    private void refreshConsent(int generation) {
        if (!settingsCurrent(generation) || !adultConfirmed || adsDisabled || !locallyOptedIn) { finishSettings(generation); return; }
        consentFresh = false;
        awaitingConsentUpdate = true;
        // Only timeout the network update, not a privacy form the person is reading.
        main.postDelayed(() -> {
            if (settingsCurrent(generation) && awaitingConsentUpdate) failConsent(generation);
        }, 20000);
        try {
            consentInformation = UserMessagingPlatform.getConsentInformation(activity);
            ConsentRequestParameters params = new ConsentRequestParameters.Builder().build();
            consentInformation.requestConsentInfoUpdate(activity, params,
                    () -> onMain(() -> {
                        if (!settingsCurrent(generation) || !awaitingConsentUpdate) return;
                        awaitingConsentUpdate = false;
                        try {
                            // Only explicitly NOT_REQUIRED/OBTAINED before the form step may
                            // continue the original Watch intent. REQUIRED/UNKNOWN returns to the
                            // game after Google UI so the player can choose Watch again.
                            int beforeForm = consentInformation.getConsentStatus();
                            requiresUserWatchAgain = beforeForm != ConsentInformation.ConsentStatus.NOT_REQUIRED &&
                                    beforeForm != ConsentInformation.ConsentStatus.OBTAINED;
                            UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity,
                                    formError -> onMain(() -> {
                                        if (!settingsCurrent(generation)) return;
                                        if (formError != null || !canRequestAfterForm()) {
                                            failConsent(generation);
                                            return;
                                        }
                                        consentFresh = true;
                                        consentFreshAt = SystemClock.elapsedRealtime();
                                        initializeAfterConsent(generation);
                                    }));
                        } catch (RuntimeException | LinkageError failure) { failConsent(generation); }
                    }),
                    error -> onMain(() -> {
                        if (settingsCurrent(generation) && awaitingConsentUpdate) failConsent(generation);
                    }));
        } catch (RuntimeException | LinkageError failure) { failConsent(generation); }
    }

    private boolean canRequestAfterForm() {
        if (!adultConfirmed || adsDisabled || !locallyOptedIn || consentInformation == null) return false;
        try { return consentInformation.canRequestAds(); }
        catch (RuntimeException | LinkageError failure) { return false; }
    }

    private void reviewPrivacy(int generation) {
        if (!settingsCurrent(generation) || !adultConfirmed) {
            finishSettings(generation); return;
        }
        invalidateConsent();
        // Only the explicit Settings privacy action may refresh Google choices here.
        // Never initialize or request an ad as a result of privacy review.
        awaitingConsentUpdate = true;
        main.postDelayed(() -> {
            if (settingsCurrent(generation) && awaitingConsentUpdate) failConsent(generation);
        }, 20000);
        try {
            consentInformation = UserMessagingPlatform.getConsentInformation(activity);
            consentInformation.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(),
                () -> onMain(() -> {
                    if (!settingsCurrent(generation) || !awaitingConsentUpdate) return;
                    awaitingConsentUpdate = false;
                    if (!privacyOptionsRequired()) { finishSettings(generation); return; }
                    try {
                        UserMessagingPlatform.showPrivacyOptionsForm(activity, formError -> onMain(() -> {
                            if (settingsCurrent(generation)) finishSettings(generation);
                        }));
                    } catch (RuntimeException | LinkageError failure) { failConsent(generation); }
                }),
                error -> onMain(() -> {
                    if (settingsCurrent(generation) && awaitingConsentUpdate) failConsent(generation);
                }));
        } catch (RuntimeException | LinkageError failure) { failConsent(generation); }
    }

    private void initializeAfterConsent(int generation) {
        if (!settingsCurrent(generation) || !consentAllowsRequests()) {
            failConsent(generation);
            return;
        }
        if (sdkReady) { finishSettings(generation); return; }
        if (initializationRunning) { failConsent(generation); return; }
        initializationRunning = true;
        initializationPermitted = true;
        // If init never returns, fail closed and release the settings call. No automatic retry.
        main.postDelayed(() -> {
            if (settingsCurrent(generation) && initializationRunning) failConsent(generation);
        }, 45000);
        final Context appContext = activity.getApplicationContext();
        // Google documents synchronous initialization on a worker thread.
        new Thread(() -> {
            boolean success = false;
            try {
                if (initializationPermitted) {
                    final RequestConfiguration privacy = new RequestConfiguration.Builder()
                            .setPublisherPrivacyPersonalizationState(
                                    RequestConfiguration.PublisherPrivacyPersonalizationState.DISABLED)
                            .setCoarseLocationCollectionEnabled(false)
                            .setMaxAdContentRating(RequestConfiguration.MaxAdContentRating.MAX_AD_CONTENT_RATING_G)
                            .build();
                    final InitializationConfig configuration = new InitializationConfig.Builder(TEST_APP_ID)
                            .setRequestConfiguration(privacy)
                            .build();
                    // This call is unreachable while the build/age/opt-in/UMP gate is off.
                    if (initializationPermitted) {
                        MobileAds.initialize(appContext, configuration);
                        // Fail closed if the SDK cannot persist disabling its first-party ID.
                        success = MobileAds.isInitialized() && MobileAds.putPublisherFirstPartyIdEnabled(false);
                    }
                }
            } catch (RuntimeException | LinkageError failure) { success = false; }
            final boolean initialized = success;
            onMain(() -> {
                initializationRunning = false;
                initializationPermitted = false;
                if (!settingsCurrent(generation)) return;
                if (!initialized || !consentAllowsRequests()) {
                    failConsent(generation);
                    return;
                }
                sdkReady = true;
                finishSettings(generation);
            });
        }, "brick-admob-qa-init").start();
    }

    private static boolean validAttemptId(String id) {
        return id != null && id.matches("brick-[0-9]{1,16}-[0-9]{1,10}");
    }

    @Override public void requestLife(PluginCall call) {
        onMain(() -> {
            final String id = call.getString("attemptId", "");
            if (!validAttemptId(id) || !readyForReward() || !resumed ||
                    settingsCall != null || active != null) {
                BrickRewardProvider.resolveAttempt(call, id, "unavailable", false);
                return;
            }
            final ActiveAttempt attempt = new ActiveAttempt(id, call);
            active = attempt;
            // Deliberately no preload, retry, targeting fields or user-provided ad identifiers.
            main.postDelayed(() -> {
                if (active == attempt && attempt.lifecycle.phase() == BrickRewardAttempt.Phase.LOADING) {
                    settle(attempt, attempt.lifecycle.onFailure("load_timeout"));
                }
            }, 20000);
            try {
                MobileAds.setUserMutedApp(Boolean.TRUE.equals(call.getBoolean("muted", true)));
                RewardedAd.load(new AdRequest.Builder(TEST_REWARDED_UNIT).build(),
                        new AdLoadCallback<RewardedAd>() {
                            @Override public void onAdLoaded(@NonNull RewardedAd ad) {
                                onMain(() -> onLoaded(attempt, ad));
                            }
                            @Override public void onAdFailedToLoad(@NonNull LoadAdError error) {
                                onMain(() -> {
                                    if (active == attempt) settle(attempt, attempt.lifecycle.onFailure("load_failed"));
                                });
                            }
                        });
            } catch (RuntimeException | LinkageError failure) {
                settle(attempt, attempt.lifecycle.onFailure("load_failed"));
            }
        });
    }

    private void onLoaded(ActiveAttempt attempt, RewardedAd ad) {
        if (active != attempt) {
            discard(ad);
            return;
        }
        if (!readyForReward() || !resumed || !attempt.lifecycle.beginShowing()) {
            discard(ad);
            settle(attempt, attempt.lifecycle.onFailure("unavailable"));
            return;
        }
        attempt.ad = ad;
        try {
            ad.setAdEventCallback(new RewardedAdEventCallback() {
                @Override public void onAdDismissedFullScreenContent() {
                    onMain(() -> {
                        if (active == attempt) settle(attempt, attempt.lifecycle.onDismissed(readyForReward()));
                    });
                }
                @Override public void onAdFailedToShowFullScreenContent(@NonNull FullScreenContentError error) {
                    onMain(() -> {
                        if (active == attempt) settle(attempt, attempt.lifecycle.onFailure("show_failed"));
                    });
                }
            });
            // This is the only path that records an earned reward.
            ad.show(activity, item -> onMain(() -> {
                if (active == attempt) attempt.lifecycle.onEarned();
            }));
        } catch (RuntimeException | LinkageError failure) {
            settle(attempt, attempt.lifecycle.onFailure("show_failed"));
        }
    }

    private void settle(ActiveAttempt attempt, BrickRewardAttempt.Result result) {
        if (attempt.lifecycle.isTerminal()) {
            if (active == attempt) active = null;
            discard(attempt.ad);
            attempt.ad = null;
        }
        if (result != null) {
            BrickRewardProvider.resolveAttempt(attempt.call, attempt.lifecycle.id, result.status, result.earned);
        }
    }

    private static void discard(RewardedAd ad) {
        if (ad == null) return;
        try { ad.destroy(); } catch (RuntimeException | LinkageError failure) { /* no reward */ }
    }

    @Override public void cancelAttempt(PluginCall call) {
        onMain(() -> {
            final String id = call.getString("attemptId", "");
            if (active != null && active.lifecycle.id.equals(id)) {
                final ActiveAttempt attempt = active;
                settle(attempt, attempt.lifecycle.cancel());
                BrickRewardProvider.resolveAttempt(call, id, "cancelled", false);
            } else {
                BrickRewardProvider.resolveAttempt(call, id, "stale", false);
            }
        });
    }

    @Override public void onResume() { onMain(() -> resumed = activityValid()); }

    @Override public void onPause() {
        onMain(() -> {
            resumed = false;
            // A fullscreen ad pauses its host Activity. Keep its existing showing attempt.
            if (active != null && active.lifecycle.phase() == BrickRewardAttempt.Phase.LOADING) {
                final ActiveAttempt attempt = active;
                settle(attempt, attempt.lifecycle.cancel());
            }
        });
    }

    @Override public void onDestroy() {
        onMain(() -> {
            destroyed = true;
            resumed = false;
            initializationPermitted = false;
            locallyOptedIn = false;
            consentFresh = false;
            adultConfirmed = false;
            awaitingConsentUpdate = false;
            if (ownedDialog != null) {
                try { ownedDialog.dismiss(); } catch (RuntimeException failure) { /* ignored */ }
                ownedDialog = null;
            }
            if (settingsCall != null) finishSettings(settingsGeneration);
            if (active != null) {
                final ActiveAttempt attempt = active;
                settle(attempt, attempt.lifecycle.onFailure("activity_destroyed"));
            }
        });
    }
}

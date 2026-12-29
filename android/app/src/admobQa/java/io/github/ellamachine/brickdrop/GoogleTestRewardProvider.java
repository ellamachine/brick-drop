package io.github.ellamachine.brickdrop;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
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
    private static final String QA_PACKAGE = "io.github.ellamachine.brickdrop.admobqavoice1";
    private final Activity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final boolean qaPackage;

    // The audience of the app is not the age of the individual. No age is supplied by JS.
    // Native age declaration is only held for this Activity/process; unknown/under 18 is off.
    private boolean ageResolved;
    private boolean automaticPrivacyOffered;
    private boolean adultConfirmed;
    private boolean locallyOptedIn;
    private boolean consentFresh;
    private long consentFreshAt;
    private static final long CONSENT_SESSION_LIMIT_MS = 12L * 60L * 60L * 1000L;
    private ConsentInformation consentInformation;
    private boolean awaitingConsentUpdate;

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
        if (!activityValid() || !adultConfirmed || !locallyOptedIn ||
                !consentFresh || consentInformation == null ||
                SystemClock.elapsedRealtime() - consentFreshAt >= CONSENT_SESSION_LIMIT_MS) return false;
        try { return consentInformation.canRequestAds(); }
        catch (RuntimeException | LinkageError failure) { return false; }
    }

    private boolean readyForReward() {
        return consentAllowsRequests() && sdkReady;
    }

    private boolean automaticPrivacyAvailable() {
        return activityValid() && resumed && !ageResolved && !automaticPrivacyOffered &&
                settingsCall == null && active == null;
    }

    private com.getcapacitor.JSObject currentStatus() {
        com.getcapacitor.JSObject status = BrickRewardProvider.status(activityValid(), readyForReward(),
                adultConfirmed, consentAllowsRequests());
        status.put("automaticPrivacyAvailable", automaticPrivacyAvailable());
        return status;
    }

    // The first eligible game-over is a natural pause. Do not show it again in this Activity.
    // Native age, local opt-in and fresh UMP checks are still required, even on this path.
    @Override public void beginAutomaticPrivacy(PluginCall call) {
        onMain(() -> {
            if (!automaticPrivacyAvailable()) {
                call.resolve(currentStatus());
                return;
            }
            automaticPrivacyOffered = true;
            settingsCall = call;
            showAgeRange(++settingsGeneration);
        });
    }

    @Override public void getStatus(PluginCall call) {
        onMain(() -> call.resolve(currentStatus()));
    }

    /**
     * Native, explicit privacy/age UI. The WebView cannot set an age or consent value.
     * A not-adult/unknown response is not prompted again in this Activity.
     */
    @Override public void openPrivacySettings(PluginCall call) {
        onMain(() -> {
            if (!activityValid() || !resumed || active != null || settingsCall != null) {
                call.resolve(currentStatus());
                return;
            }
            settingsCall = call;
            final int generation = ++settingsGeneration;
            if (!ageResolved) showAgeRange(generation);
            else if (!adultConfirmed) finishSettings(generation);
            else showOptions(generation);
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

    private void declineAge(int generation) {
        if (!settingsCurrent(generation)) return;
        ageResolved = true;
        adultConfirmed = false;
        locallyOptedIn = false;
        consentFresh = false;
        initializationPermitted = false;
        finishSettings(generation);
    }

    private void showAgeRange(int generation) {
        try {
            ownedDialog = new AlertDialog.Builder(activity)
                    .setTitle("Age range")
                    .setItems(new String[]{"Under 13", "13–17", "18 or older", "Prefer not to answer"},
                            (dialog, which) -> {
                                if (!settingsCurrent(generation)) return;
                                if (which != 2) { declineAge(generation); return; }
                                ageResolved = true;
                                adultConfirmed = true;
                                showOptIn(generation);
                            })
                    .setNegativeButton("Not now", (dialog, which) -> declineAge(generation))
                    .setOnCancelListener(dialog -> declineAge(generation))
                    .create();
            ownedDialog.show();
        } catch (RuntimeException failure) {
            declineAge(generation);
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
        if (!settingsCurrent(generation) || !adultConfirmed) return;
        final List<String> labels = new ArrayList<>();
        final List<Runnable> actions = new ArrayList<>();
        if (!readyForReward()) {
            labels.add("Review test ad privacy choices");
            actions.add(() -> showOptIn(generation));
        }
        if (privacyOptionsRequired()) {
            labels.add("Review Google privacy choices");
            actions.add(() -> reviewPrivacy(generation));
        }
        if (locallyOptedIn) {
            labels.add("Turn off test ads");
            actions.add(() -> {
                locallyOptedIn = false;
                consentFresh = false;
                initializationPermitted = false;
                finishSettings(generation);
            });
        }
        labels.add("Close");
        actions.add(() -> finishSettings(generation));
        try {
            ownedDialog = new AlertDialog.Builder(activity)
                    .setTitle("Test ad privacy")
                    .setItems(labels.toArray(new String[0]), (dialog, which) -> {
                        if (settingsCurrent(generation)) actions.get(which).run();
                    })
                    .setOnCancelListener(dialog -> finishSettings(generation))
                    .create();
            ownedDialog.show();
        } catch (RuntimeException failure) {
            failConsent(generation);
        }
    }

    private void showOptIn(int generation) {
        if (!settingsCurrent(generation) || !adultConfirmed) return;
        try {
            ownedDialog = new AlertDialog.Builder(activity)
                    .setTitle("Test ad privacy")
                    .setMessage("Allow optional non-personalized sample ads for continuing a game? Device-location permission is not requested. " +
                            "You may always play free without watching an ad. Google privacy choices may follow.")
                    .setPositiveButton("Allow test ads", (dialog, which) -> {
                        if (!settingsCurrent(generation)) return;
                        locallyOptedIn = true;
                        refreshConsent(generation);
                    })
                    .setNegativeButton("Not now", (dialog, which) -> failConsent(generation))
                    .setOnCancelListener(dialog -> failConsent(generation))
                    .create();
            ownedDialog.show();
        } catch (RuntimeException failure) { failConsent(generation); }
    }

    private void failConsent(int generation) {
        if (!settingsCurrent(generation)) return;
        locallyOptedIn = false;
        consentFresh = false;
        initializationPermitted = false;
        awaitingConsentUpdate = false;
        finishSettings(generation);
    }

    private void refreshConsent(int generation) {
        if (!settingsCurrent(generation) || !adultConfirmed || !locallyOptedIn) return;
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
        if (!adultConfirmed || !locallyOptedIn || consentInformation == null) return false;
        try { return consentInformation.canRequestAds(); }
        catch (RuntimeException | LinkageError failure) { return false; }
    }

    private void reviewPrivacy(int generation) {
        if (!settingsCurrent(generation) || !adultConfirmed || !privacyOptionsRequired()) {
            finishSettings(generation);
            return;
        }
        consentFresh = false;
        initializationPermitted = false;
        try {
            UserMessagingPlatform.showPrivacyOptionsForm(activity, formError -> onMain(() -> {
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

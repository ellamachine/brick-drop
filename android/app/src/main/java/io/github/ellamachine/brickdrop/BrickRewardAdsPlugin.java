package io.github.ellamachine.brickdrop;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Native-only bridge; the build-selected factory defaults to the no-SDK provider. */
@CapacitorPlugin(name = "BrickRewardAds")
public final class BrickRewardAdsPlugin extends Plugin {
    private BrickRewardProvider provider = new DisabledBrickRewardProvider();

    @Override public void load() {
        provider = BrickRewardProviderFactory.create(getActivity());
        if (getActivity() != null && getActivity().getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) provider.onResume();
    }

    @PluginMethod public void getStatus(PluginCall call) { provider.getStatus(call); }
    @PluginMethod public void openPrivacySettings(PluginCall call) { provider.openPrivacySettings(call); }
    @PluginMethod public void chooseAudience(PluginCall call) { provider.chooseAudience(call); }
    @PluginMethod public void prepareOptionalReward(PluginCall call) { provider.prepareOptionalReward(call); }
    @PluginMethod public void requestLife(PluginCall call) { provider.requestLife(call); }
    @PluginMethod public void cancelAttempt(PluginCall call) { provider.cancelAttempt(call); }

    @Override protected void handleOnResume() { provider.onResume(); }
    @Override protected void handleOnPause() { provider.onPause(); }
    @Override protected void handleOnDestroy() { provider.onDestroy(); }
}

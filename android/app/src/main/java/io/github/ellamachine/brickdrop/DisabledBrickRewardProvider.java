package io.github.ellamachine.brickdrop;

import com.getcapacitor.PluginCall;

/** Normal debug and every release: no SDK, no consent network call, no possible reward. */
final class DisabledBrickRewardProvider implements BrickRewardProvider {
    @Override public void getStatus(PluginCall call) {
        call.resolve(BrickRewardProvider.status(false, false, false, false));
    }
    @Override public void openPrivacySettings(PluginCall call) { getStatus(call); }
    @Override public void requestLife(PluginCall call) { disabled(call); }
    @Override public void cancelAttempt(PluginCall call) { disabled(call); }

    private void disabled(PluginCall call) {
        BrickRewardProvider.resolveAttempt(call, call.getString("attemptId", ""), "disabled", false);
    }
}

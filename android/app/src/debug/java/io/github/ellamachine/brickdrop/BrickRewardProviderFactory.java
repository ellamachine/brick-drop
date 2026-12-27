package io.github.ellamachine.brickdrop;

import android.app.Activity;

/** This factory is selected in standard debug and release builds. */
final class BrickRewardProviderFactory {
    private BrickRewardProviderFactory() {}
    static BrickRewardProvider create(Activity activity) {
        return new DisabledBrickRewardProvider();
    }
}

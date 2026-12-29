package io.github.ellamachine.brickdrop;

import android.app.Activity;

/** Compiled only in the explicitly selected, separately installed AdMob QA debug build. */
final class BrickRewardProviderFactory {
    private BrickRewardProviderFactory() {}
    static BrickRewardProvider create(Activity activity) {
        if (activity == null || !"io.github.ellamachine.brickdrop.admobqavoice5".equals(activity.getPackageName())) {
            return new DisabledBrickRewardProvider();
        }
        return new GoogleTestRewardProvider(activity);
    }
}

package io.github.ellamachine.brickdrop;

import org.junit.Test;
import static org.junit.Assert.*;

/** Pure Java native lifecycle tests; require the actual future Gradle/JDK test lane. */
public class BrickRewardAttemptTest {
    @Test public void onlyEarnedThenDismissedRewardsOnce() {
        BrickRewardAttempt a = new BrickRewardAttempt("one");
        a.onEarned(); // before show, ignored
        assertTrue(a.beginShowing());
        a.onEarned(); a.onEarned();
        BrickRewardAttempt.Result r = a.onDismissed(true);
        assertTrue(r.earned); assertEquals("earned", r.status);
        assertNull(a.onDismissed(true));
        assertNull(a.onFailure("show_failed"));
        assertTrue(a.isTerminal());
    }
    @Test public void earlyEarnedSignalCannotRewardLaterDismissal() {
        BrickRewardAttempt a = new BrickRewardAttempt("early");
        a.onEarned();
        assertTrue(a.beginShowing());
        assertFalse(a.onDismissed(true).earned);
    }
    @Test public void dismissWithoutEarnedDoesNotReward() {
        BrickRewardAttempt a = new BrickRewardAttempt("two");
        assertTrue(a.beginShowing());
        assertFalse(a.onDismissed(true).earned);
    }
    @Test public void failureAndRevocationNeverReward() {
        BrickRewardAttempt a = new BrickRewardAttempt("three");
        assertTrue(a.beginShowing()); a.onEarned();
        assertFalse(a.onFailure("show_failed").earned);
        assertNull(a.onDismissed(true));
        BrickRewardAttempt b = new BrickRewardAttempt("four");
        assertTrue(b.beginShowing()); b.onEarned();
        assertFalse(b.onDismissed(false).earned);
    }
    @Test public void cancelShowingDeliversFalseAndWaitsForTerminalDismissal() {
        BrickRewardAttempt a = new BrickRewardAttempt("five");
        assertTrue(a.beginShowing());
        assertFalse(a.cancel().earned);
        assertFalse(a.isTerminal()); a.onEarned();
        assertNull(a.onDismissed(true)); assertTrue(a.isTerminal());
    }
    @Test public void cancelLoadingPreventsShowAndDuplicateResult() {
        BrickRewardAttempt a = new BrickRewardAttempt("six");
        assertFalse(a.cancel().earned); assertTrue(a.isTerminal());
        assertFalse(a.beginShowing()); assertNull(a.onFailure("load_failed"));
    }
}

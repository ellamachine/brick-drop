package io.github.ellamachine.brickdrop;

/**
 * Main-thread-only lifecycle. A Google earned callback is necessary, but a reward is
 * settled only on normal dismissal. Every attempt has at most one client result.
 */
final class BrickRewardAttempt {
    enum Phase { LOADING, SHOWING, TERMINAL }

    static final class Result {
        final String status;
        final boolean earned;
        Result(String status, boolean earned) {
            this.status = status;
            this.earned = earned;
        }
    }

    final String id;
    private Phase phase = Phase.LOADING;
    private boolean sawEarnedCallback;
    private boolean cancelled;
    private boolean delivered;

    BrickRewardAttempt(String id) { this.id = id; }
    Phase phase() { return phase; }
    boolean isTerminal() { return phase == Phase.TERMINAL; }

    boolean beginShowing() {
        if (phase != Phase.LOADING || cancelled || delivered) return false;
        phase = Phase.SHOWING;
        return true;
    }

    void onEarned() {
        if (phase == Phase.SHOWING && !cancelled && !delivered) sawEarnedCallback = true;
    }

    Result onDismissed(boolean stillEligible) {
        if (phase != Phase.SHOWING) return null;
        phase = Phase.TERMINAL;
        boolean earned = stillEligible && !cancelled && sawEarnedCallback;
        return deliver(earned ? "earned" : "dismissed", earned);
    }

    Result onFailure(String status) {
        if (phase == Phase.TERMINAL) return null;
        phase = Phase.TERMINAL;
        return deliver(status, false);
    }

    Result cancel() {
        if (phase == Phase.TERMINAL) return null;
        cancelled = true;
        // A shown ad remains active until its own dismissal callback, preventing overlap.
        if (phase == Phase.LOADING) phase = Phase.TERMINAL;
        return deliver("cancelled", false);
    }

    private Result deliver(String status, boolean earned) {
        if (delivered) return null;
        delivered = true;
        return new Result(status, earned);
    }
}

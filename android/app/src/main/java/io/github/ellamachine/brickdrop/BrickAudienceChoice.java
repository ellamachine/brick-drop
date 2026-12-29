package io.github.ellamachine.brickdrop;

/** Pure local audience decision: no DOB, account ID, or persisted Google consent. */
enum BrickAudienceChoice {
    UNSET, UNDERAGE, ADULT, UNKNOWN;
    static BrickAudienceChoice fromStored(String value) {
        if (value == null) return UNSET;
        try { return valueOf(value); } catch (IllegalArgumentException invalid) { return UNKNOWN; }
    }
    static BrickAudienceChoice fromSelection(int index) {
        if (index == 0 || index == 1) return UNDERAGE;
        if (index == 2) return ADULT;
        return UNKNOWN;
    }
    boolean allowsAdultAds() { return this == ADULT; }
}

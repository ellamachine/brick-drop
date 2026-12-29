package io.github.ellamachine.brickdrop;
import org.junit.Test;
import static org.junit.Assert.*;
public class BrickAudienceChoiceTest {
    @Test public void onlyAdultSelectionAllowsAds() {
        assertFalse(BrickAudienceChoice.fromSelection(0).allowsAdultAds());
        assertFalse(BrickAudienceChoice.fromSelection(1).allowsAdultAds());
        assertTrue(BrickAudienceChoice.fromSelection(2).allowsAdultAds());
        assertFalse(BrickAudienceChoice.fromSelection(3).allowsAdultAds());
        assertFalse(BrickAudienceChoice.fromSelection(-1).allowsAdultAds());
    }
    @Test public void persistedCoarseChoicesRoundTrip() {
        assertEquals(BrickAudienceChoice.UNSET, BrickAudienceChoice.fromStored(null));
        for (BrickAudienceChoice value : BrickAudienceChoice.values())
            assertEquals(value, BrickAudienceChoice.fromStored(value.name()));
    }
    @Test public void invalidPreferenceFailsClosed() {
        assertFalse(BrickAudienceChoice.fromStored("TRUE").allowsAdultAds());
        assertFalse(BrickAudienceChoice.fromStored("").allowsAdultAds());
        assertFalse(BrickAudienceChoice.fromStored("18").allowsAdultAds());
    }
}

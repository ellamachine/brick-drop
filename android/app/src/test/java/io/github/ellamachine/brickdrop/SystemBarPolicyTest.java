package io.github.ellamachine.brickdrop;

import org.junit.Test;
import static org.junit.Assert.*;

public class SystemBarPolicyTest {
    @Test public void navyOpaqueBackgroundWithLightGlyphsExceedsContrastTarget() {
        assertEquals(0xFF, (SystemBarPolicy.BACKGROUND_ARGB >>> 24));
        assertFalse(SystemBarPolicy.USE_DARK_GLYPHS);
        double red = linear((SystemBarPolicy.BACKGROUND_ARGB >>> 16) & 255);
        double green = linear((SystemBarPolicy.BACKGROUND_ARGB >>> 8) & 255);
        double blue = linear(SystemBarPolicy.BACKGROUND_ARGB & 255);
        assertTrue((1.05 / (0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05)) >= 4.5);
    }
    @Test public void threeButtonAndGestureNavigationKeepExactInsets() {
        assertArrayEquals(new int[] {0, 30, 0, 48}, SystemBarPolicy.safePadding(0,30,0,48,0,false));
        assertArrayEquals(new int[] {0, 24, 0, 20}, SystemBarPolicy.safePadding(0,24,0,20,0,false));
    }
    @Test public void landscapeCutoutAndCaptionOrSideNavigationRemainSafe() {
        assertArrayEquals(new int[] {42, 32, 56, 0}, SystemBarPolicy.safePadding(42,32,56,0,0,false));
        assertArrayEquals(new int[] {0, 0, 0, 0}, SystemBarPolicy.safePadding(0,0,0,0,0,false));
    }
    @Test public void keyboardUsesUnionWithoutAddingOrRetainingOldPadding() {
        assertArrayEquals(new int[] {0, 24, 0, 260}, SystemBarPolicy.safePadding(0,24,0,48,260,true));
        assertArrayEquals(new int[] {0, 24, 0, 48}, SystemBarPolicy.safePadding(0,24,0,48,20,true));
        assertArrayEquals(new int[] {0, 24, 0, 48}, SystemBarPolicy.safePadding(0,24,0,48,260,false));
    }
    private double linear(int channel) {
        double c = channel / 255.0;
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
}

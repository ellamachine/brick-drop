package io.github.ellamachine.brickdrop;

/** Pure policy shared by both Android build variants, testable without device APIs. */
final class SystemBarPolicy {
    static final int BACKGROUND_ARGB = 0xFF0A0E1E;
    // Android names light appearance for a light background with dark glyphs.
    // False means light glyphs, appropriate for our fixed dark background.
    static final boolean USE_DARK_GLYPHS = false;

    private SystemBarPolicy() {}

    static int[] safePadding(int left, int top, int right, int bottom, int imeBottom, boolean keyboardResizes) {
        // Bars and cutout were merged by WindowInsetsCompat. Use a union rather
        // than adding navigation and keyboard heights or accumulating old padding.
        return new int[] {left, top, right, keyboardResizes ? Math.max(bottom, imeBottom) : bottom};
    }
}

// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import android.graphics.Bitmap;
import android.graphics.Color;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;

import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The desktop pairing sheet's QR link, https://blanc.day/pair#CODE. The code rides in the fragment,
 * which no server sees; Blanc reads it here and never loads the link. Only this exact shape counts,
 * so a near miss is never mistaken for a code.
 */
@NullMarked
public final class PairLink {
    private static final Pattern LINK =
            Pattern.compile("^(?i:https)://(?i:blanc\\.day)/pair#(.+)$", Pattern.DOTALL);

    private PairLink() {}

    /** Encode only a short code, with the standard white quiet zone in both themes. */
    static @Nullable Bitmap qr(String input) {
        String code = SyncCode.normalize(input);
        if (code == null) return null;
        try {
            BitMatrix cells = new QRCodeWriter().encode(
                    "https://blanc.day/pair#" + code, BarcodeFormat.QR_CODE, 0, 0);
            int side = cells.getWidth();
            int[] pixels = new int[side * side];
            for (int y = 0; y < side; y++) {
                for (int x = 0; x < side; x++) {
                    pixels[y * side + x] = cells.get(x, y) ? Color.BLACK : Color.WHITE;
                }
            }
            Bitmap modules = Bitmap.createBitmap(pixels, side, side, Bitmap.Config.ARGB_8888);
            return Bitmap.createScaledBitmap(modules, side * 8, side * 8, false);
        } catch (WriterException ignored) {
            return null;
        }
    }

    public static @Nullable String code(String link) {
        for (int i = 0; i < link.length(); i++) {
            char c = link.charAt(i);
            if (c <= 0x20 || c == 0x7f || Character.isWhitespace(c)) return null;
        }
        Matcher match = LINK.matcher(link);
        return match.matches() ? SyncCode.normalize(match.group(1)) : null;
    }
}

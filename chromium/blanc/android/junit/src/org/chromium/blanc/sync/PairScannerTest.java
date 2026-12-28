// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.graphics.Bitmap;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.annotation.Config;

import org.chromium.base.test.BaseRobolectricTestRunner;

import java.util.Arrays;
import java.util.concurrent.atomic.AtomicInteger;

@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class PairScannerTest {
    private static final int SIZE = 400;

    @Test
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    public void displayedQrRoundTripsThroughTheCameraDecoder() {
        assertNull(PairLink.qr("blanc-sync:1:never-encode-this"));
        Bitmap bitmap = PairLink.qr("K7MR-4PX2");
        int size = bitmap.getWidth();
        byte[] luma = new byte[size * size];
        for (int y = 0; y < size; y++) {
            for (int x = 0; x < size; x++) luma[y * size + x] = (byte) bitmap.getPixel(x, y);
        }
        assertEquals("K7MR4PX2", PairScanner.match(QrDecoder.decode(luma, size, size, size)));
    }

    // A camera's brightness plane, padded past the width as cameras do.
    private static byte[] frame(String text, int stride) throws WriterException {
        BitMatrix code = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, SIZE, SIZE);
        byte[] luma = new byte[stride * SIZE];
        Arrays.fill(luma, (byte) 0xff);
        for (int y = 0; y < SIZE; y++) {
            for (int x = 0; x < SIZE; x++) luma[y * stride + x] = (byte) (code.get(x, y) ? 0 : 0xff);
        }
        return luma;
    }

    @Test
    public void aFrameWithAPairLinkGivesItsCode() throws WriterException {
        String text = QrDecoder.decode(frame("https://blanc.day/pair#K7MR4PX2", 448), 448, SIZE, SIZE);
        assertEquals("K7MR4PX2", PairScanner.match(text));
    }

    @Test
    public void anotherCodeIsIgnored() throws WriterException {
        String text = QrDecoder.decode(frame("https://example.org/", SIZE), SIZE, SIZE, SIZE);
        assertEquals("https://example.org/", text);
        assertNull(PairScanner.match(text));
    }

    @Test
    public void aBlankFrameHasNoCode() {
        byte[] blank = new byte[SIZE * SIZE];
        assertNull(QrDecoder.decode(blank, SIZE, SIZE, SIZE));
    }

    @Test
    public void noCameraOrARefusalLeadsToTheCodeField() {
        assertEquals(PairScanner.Route.SCANNER, PairScanner.route(true, true));
        assertEquals(PairScanner.Route.CODE_FIELD, PairScanner.route(false, true));
        assertEquals(PairScanner.Route.CODE_FIELD, PairScanner.route(true, false));
    }

    private final AtomicInteger mQuits = new AtomicInteger();
    private final AtomicInteger mCameraCloses = new AtomicInteger();
    private final AtomicInteger mReaderCloses = new AtomicInteger();

    private PairScanner.Held held() {
        return new PairScanner.Held(mQuits::incrementAndGet);
    }

    // Enter code, pressed while the camera was still opening, used to stop the reader's thread at
    // once: the camera's arrival was never heard, and it stayed open behind the sheet.
    @Test
    public void aScanEndedWhileTheCameraOpensClosesItWhenItArrives() {
        PairScanner.Held held = held();
        assertTrue(held.awaitCamera());
        held.end();
        assertEquals("the thread waits for the camera", 0, mQuits.get());
        assertFalse(held.cameraOpened(mCameraCloses::incrementAndGet));
        assertEquals(1, mCameraCloses.get());
        assertEquals(1, mQuits.get());
    }

    @Test
    public void aScanEndedAfterTheCameraOpenedClosesWhatItHoldsOnce() {
        PairScanner.Held held = held();
        assertTrue(held.awaitCamera());
        assertTrue(held.cameraOpened(mCameraCloses::incrementAndGet));
        assertTrue(held.hold(mReaderCloses::incrementAndGet));
        assertEquals(0, mCameraCloses.get());
        held.end();
        held.end();
        assertEquals(1, mCameraCloses.get());
        assertEquals(1, mReaderCloses.get());
        assertEquals(1, mQuits.get());
    }

    @Test
    public void aCameraThatFailsToOpenLetsTheThreadStop() {
        PairScanner.Held held = held();
        assertTrue(held.awaitCamera());
        held.end();
        assertEquals(0, mQuits.get());
        held.cameraFailed();
        assertEquals(1, mQuits.get());
        // And one that fails while the scan runs leaves the thread to the scan's end.
        PairScanner.Held running = held();
        assertTrue(running.awaitCamera());
        running.cameraFailed();
        assertEquals(1, mQuits.get());
        running.end();
        assertEquals(2, mQuits.get());
    }

    @Test
    public void nothingIsOpenedOrKeptOnceTheScanHasEnded() {
        PairScanner.Held held = held();
        held.end();
        assertEquals(1, mQuits.get());
        assertFalse(held.awaitCamera());
        assertFalse(held.hold(mReaderCloses::incrementAndGet));
        assertEquals(1, mReaderCloses.get());
        assertEquals(1, mQuits.get());
    }

    // The camera arrives on the reader's thread while the scan ends on the UI thread: whichever
    // is second closes it, exactly once, and the thread stops exactly once.
    @Test
    public void theCameraIsClosedOnceHoweverTheTwoThreadsMeet() throws InterruptedException {
        for (int i = 0; i < 2000; i++) {
            mQuits.set(0);
            mCameraCloses.set(0);
            PairScanner.Held held = held();
            assertTrue(held.awaitCamera());
            Thread reader = new Thread(() -> held.cameraOpened(mCameraCloses::incrementAndGet));
            Thread ui = new Thread(held::end);
            if (i % 2 == 0) {
                reader.start();
                ui.start();
            } else {
                ui.start();
                reader.start();
            }
            reader.join();
            ui.join();
            assertEquals("closed, round " + i, 1, mCameraCloses.get());
            assertEquals("stopped, round " + i, 1, mQuits.get());
        }
    }
}

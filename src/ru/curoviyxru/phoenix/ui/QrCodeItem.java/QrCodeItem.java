package ru.curoviyxru.phoenix.ui;

import javax.microedition.lcdui.Graphics;
import org.burnerwallet.transport.QrCode;
import org.burnerwallet.transport.QrSegment;

/**
 * Locally rendered QR image. Encoded contents are never sent to a QR service.
 */
public final class QrCodeItem extends PaneItem {
    private QrCode code;
    private int scale;
    private int side;
    private String error;

    public QrCodeItem(String value) {
        setFocusable(false);
        try {
            code = QrCode.encodeSegments(
                QrSegment.makeSegments(value),
                QrCode.ECC_LOW, 1, 13, -1, true
            );
        } catch (Exception e) {
            error = "QR-код слишком длинный";
        }
    }

    public void updateHeight() {
        if (code == null) {
            height = AppCanvas.instance.normalFont.getHeight() * 2 + 12;
            return;
        }
        int total = code.size + 8;
        scale = width / total;
        if (scale > 6) scale = 6;
        if (scale < 1) scale = 1;
        side = total * scale;
        height = side + AppCanvas.instance.perLineSpace * 2;
    }

    public void paint(Graphics g, int paintY, int paintX) {
        updateHeight();
        if (code == null) {
            g.setColor(0x000000);
            g.setFont(AppCanvas.instance.normalFont);
            g.drawString(error == null ? "QR недоступен" : error,
                x + paintX + width / 2, y + paintY + 4,
                Graphics.TOP | Graphics.HCENTER);
            return;
        }
        int left = (width - side) / 2;
        int top = AppCanvas.instance.perLineSpace;
        int originX = x + paintX + left;
        int originY = y + paintY + top;
        g.setColor(0xFFFFFF);
        g.fillRect(originX, originY, side, side);
        g.setColor(0x000000);
        for (int yy = 0; yy < code.size; yy++) {
            for (int xx = 0; xx < code.size; xx++) {
                if (code.getModule(xx, yy)) {
                    g.fillRect(originX + (xx + 4) * scale,
                        originY + (yy + 4) * scale, scale, scale);
                }
            }
        }
    }
}

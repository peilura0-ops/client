package ru.curoviyxru.phoenix.ui;

import javax.microedition.lcdui.Graphics;
import org.burnerwallet.transport.QrCode;

public class QrCodeItem extends PaneItem {

    private QrCode qr;

    public QrCodeItem(String value) {
        qr = QrCode.encodeText(value, QrCode.ECC_LOW);
        height = 220;
    }

    public void updateHeight() {
        height = 220;
    }

    public void paint(Graphics g, int paintY, int paintX) {
        if (qr == null) {
            return;
        }

        int modules = qr.size + 8;
        int availableWidth = width - 16;
        int availableHeight = height - 16;

        int scale = availableWidth / modules;
        int verticalScale = availableHeight / modules;

        if (verticalScale < scale) {
            scale = verticalScale;
        }

        if (scale > 5) {
            scale = 5;
        }

        if (scale < 1) {
            scale = 1;
        }

        int side = modules * scale;
        int left = x + paintX + (width - side) / 2;
        int top = y + paintY + (height - side) / 2;

        g.setColor(0xFFFFFF);
        g.fillRect(left, top, side, side);

        g.setColor(0x000000);

        for (int row = 0; row < qr.size; row++) {
            for (int col = 0; col < qr.size; col++) {
                if (qr.getModule(col, row)) {
                    g.fillRect(
                        left + (col + 4) * scale,
                        top + (row + 4) * scale,
                        scale,
                        scale
                    );
                }
            }
        }
    }
}

/* QR Code generator library — Java 1.4 port for CLDC 1.1.
 * Original by Project Nayuki (MIT License).
 * https://www.nayuki.io/page/qr-code-generator-library
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies.
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 */
package org.burnerwallet.transport;

final class BitBuffer {
    private int[] data;
    private int bitLength;
    BitBuffer() { data = new int[64]; bitLength = 0; }
    int bitLength() { return bitLength; }
    int getBit(int index) {
        if (index < 0 || index >= bitLength) throw new IndexOutOfBoundsException();
        return (data[index >>> 5] >>> (31 - (index & 31))) & 1;
    }
    void appendBits(int val, int len) {
        if (len < 0 || len > 31 || (val >>> len) != 0)
            throw new IllegalArgumentException("Value out of range");
        ensureCapacity(bitLength + len);
        for (int i = len - 1; i >= 0; i--) {
            if (((val >>> i) & 1) != 0)
                data[bitLength >>> 5] |= (1 << (31 - (bitLength & 31)));
            bitLength++;
        }
    }
    void appendData(BitBuffer bb) {
        if (bb == null) throw new NullPointerException();
        ensureCapacity(bitLength + bb.bitLength);
        for (int i = 0; i < bb.bitLength; i++) {
            if (bb.getBit(i) != 0)
                data[bitLength >>> 5] |= (1 << (31 - (bitLength & 31)));
            bitLength++;
        }
    }
    BitBuffer copy() {
        BitBuffer result = new BitBuffer();
        result.data = new int[data.length];
        System.arraycopy(data, 0, result.data, 0, data.length);
        result.bitLength = bitLength;
        return result;
    }
    private void ensureCapacity(int minBits) {
        int minInts = (minBits + 31) >>> 5;
        if (minInts > data.length) {
            int newLen = data.length;
            while (newLen < minInts) newLen *= 2;
            int[] newData = new int[newLen];
            System.arraycopy(data, 0, newData, 0, data.length);
            data = newData;
        }
    }
}

/*
 * QR Code generator library — Java 1.4 port for CLDC 1.1.
 * Original source: GuilhermeVozniak/burner-wallet, MIT License.
 */
package org.burnerwallet.transport;

/** A segment of character/binary data in a QR Code. */
public final class QrSegment {
    public static final int MODE_NUMERIC = 0x1;
    public static final int MODE_ALPHANUMERIC = 0x2;
    public static final int MODE_BYTE = 0x4;
    public static final int MODE_KANJI = 0x8;
    public static final int MODE_ECI = 0x7;
    private static final int[][] MODE_CC_BITS = {{10,12,14},{9,11,13},{8,16,16},{8,10,12},{0,0,0}};
    static int modeIndex(int mode) {
        switch (mode) {
            case MODE_NUMERIC: return 0;
            case MODE_ALPHANUMERIC: return 1;
            case MODE_BYTE: return 2;
            case MODE_KANJI: return 3;
            case MODE_ECI: return 4;
            default: throw new IllegalArgumentException("Invalid mode");
        }
    }
    static int numCharCountBits(int mode, int ver) { return MODE_CC_BITS[modeIndex(mode)][(ver + 7) / 17]; }
    static final String ALPHANUMERIC_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
    public static QrSegment makeBytes(byte[] data) {
        if (data == null) throw new NullPointerException();
        BitBuffer bb = new BitBuffer();
        for (int i=0;i<data.length;i++) bb.appendBits(data[i] & 255, 8);
        return new QrSegment(MODE_BYTE, data.length, bb);
    }
    public static QrSegment makeNumeric(String digits) {
        if (digits == null) throw new NullPointerException();
        if (!isNumeric(digits)) throw new IllegalArgumentException("String contains non-numeric characters");
        BitBuffer bb = new BitBuffer(); int i=0;
        while (i<digits.length()) { int n=digits.length()-i; if(n>3)n=3; int val=Integer.parseInt(digits.substring(i,i+n)); bb.appendBits(val,n*3+1); i+=n; }
        return new QrSegment(MODE_NUMERIC,digits.length(),bb);
    }
    public static QrSegment makeAlphanumeric(String text) {
        if(text==null)throw new NullPointerException();
        if(!isAlphanumeric(text))throw new IllegalArgumentException("String contains unencodable characters in alphanumeric mode");
        BitBuffer bb=new BitBuffer(); int i;
        for(i=0;i<=text.length()-2;i+=2){int t=ALPHANUMERIC_CHARSET.indexOf(text.charAt(i))*45; t+=ALPHANUMERIC_CHARSET.indexOf(text.charAt(i+1)); bb.appendBits(t,11);}
        if(i<text.length())bb.appendBits(ALPHANUMERIC_CHARSET.indexOf(text.charAt(i)),6);
        return new QrSegment(MODE_ALPHANUMERIC,text.length(),bb);
    }
    public static QrSegment[] makeSegments(String text) {
        if(text==null)throw new NullPointerException();
        if(text.length()==0)return new QrSegment[0];
        if(isNumeric(text))return new QrSegment[]{makeNumeric(text)};
        if(isAlphanumeric(text))return new QrSegment[]{makeAlphanumeric(text)};
        byte[] bytes;
        try { bytes=text.getBytes("UTF-8"); } catch(java.io.UnsupportedEncodingException e) { bytes=text.getBytes(); }
        return new QrSegment[]{makeBytes(bytes)};
    }
    public static boolean isNumeric(String text) { for(int i=0;i<text.length();i++){char c=text.charAt(i);if(c<'0'||c>'9')return false;}return true; }
    public static boolean isAlphanumeric(String text) { for(int i=0;i<text.length();i++)if(ALPHANUMERIC_CHARSET.indexOf(text.charAt(i))<0)return false;return true; }
    public final int mode;
    public final int numChars;
    final BitBuffer data;
    public QrSegment(int md,int numCh,BitBuffer dat) {
        if(dat==null)throw new NullPointerException(); modeIndex(md);
        if(numCh<0)throw new IllegalArgumentException("Invalid value");
        mode=md; numChars=numCh; data=dat.copy();
    }
    static int getTotalBits(QrSegment[] segs,int version) {
        if(segs==null)throw new NullPointerException(); long result=0;
        for(int i=0;i<segs.length;i++){QrSegment s=segs[i];if(s==null)throw new NullPointerException();int bits=numCharCountBits(s.mode,version);if(s.numChars >= (1<<bits))return -1;result+=4L+bits+s.data.bitLength();if(result>Integer.MAX_VALUE)return -1;}
        return (int)result;
    }
}

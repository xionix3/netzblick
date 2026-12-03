package at.xionix.netzblick;

/** Brücke zu libnetzblick_ki.so (native/ki). Nur arm64-v8a und x86_64. */
final class KiNative {

    interface Sink {
        void piece(byte[] utf8);
    }

    static final boolean AVAILABLE;
    static final String LOAD_ERROR;

    static {
        boolean ok = false;
        String err = null;
        try {
            System.loadLibrary("netzblick_ki");
            ok = true;
        } catch (Throwable t) {
            err = t.getMessage();
        }
        AVAILABLE = ok;
        LOAD_ERROR = err;
    }

    private KiNative() {}

    static native void init(String backendDir);
    static native String load(String path, int ctx, int threads);
    static native boolean loaded();
    static native void unload();
    static native void stop();
    static native String generate(String[] roles, String[] contents, int maxTokens, float temperature, Sink sink);
}

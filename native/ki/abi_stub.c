/* 32-Bit-Android (armeabi-v7a, x86): keine KI. Diese kleine Bibliothek sorgt nur dafür, dass Google Play
   die App weiter für diese Geräte anbietet (ein App-Bundle mit nativen Bibliotheken gilt sonst nur für deren ABIs).
   libnetzblick_ki.so fehlt hier, KiNative.AVAILABLE ist false, es antwortet der Daten-Chat. */
int netzblick_abi_stub(void) { return 0; }

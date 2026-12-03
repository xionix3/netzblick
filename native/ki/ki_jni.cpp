// JNI-Brücke für Android: at.xionix.netzblick.KiNative
#include "ki_core.h"

#include <jni.h>

#include <atomic>
#include <mutex>
#include <string>
#include <vector>

namespace {
KiEngine engine;
std::mutex engine_mtx;
std::atomic<bool> stop_flag{false};

std::string to_string(JNIEnv * env, jstring s) {
    if (!s) return {};
    const char * c = env->GetStringUTFChars(s, nullptr);
    std::string out = c ? c : "";
    if (c) env->ReleaseStringUTFChars(s, c);
    return out;
}

// Java-Strings mit Umlauten/Emoji sicher als UTF-8 holen (GetStringUTFChars liefert modifiziertes UTF-8)
std::string to_utf8(JNIEnv * env, jstring s) {
    if (!s) return {};
    jclass cls = env->GetObjectClass(s);
    jmethodID getBytes = env->GetMethodID(cls, "getBytes", "(Ljava/lang/String;)[B");
    jstring enc = env->NewStringUTF("UTF-8");
    auto arr = (jbyteArray) env->CallObjectMethod(s, getBytes, enc);
    env->DeleteLocalRef(enc);
    env->DeleteLocalRef(cls);
    if (!arr) return {};
    const jsize n = env->GetArrayLength(arr);
    std::string out(n, '\0');
    env->GetByteArrayRegion(arr, 0, n, reinterpret_cast<jbyte *>(&out[0]));
    env->DeleteLocalRef(arr);
    return out;
}
}  // namespace

extern "C" {

JNIEXPORT void JNICALL Java_at_xionix_netzblick_KiNative_init(JNIEnv * env, jclass, jstring backend_dir) {
    const std::string dir = to_string(env, backend_dir);
    ki_backend_init(dir.c_str());
}

JNIEXPORT jstring JNICALL Java_at_xionix_netzblick_KiNative_load(JNIEnv * env, jclass, jstring path, jint ctx, jint threads) {
    std::lock_guard<std::mutex> lock(engine_mtx);
    std::string err;
    if (engine.load(to_string(env, path), ctx, threads, 0, err)) return nullptr;
    return env->NewStringUTF(err.c_str());
}

JNIEXPORT jboolean JNICALL Java_at_xionix_netzblick_KiNative_loaded(JNIEnv *, jclass) {
    std::lock_guard<std::mutex> lock(engine_mtx);
    return engine.loaded() ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL Java_at_xionix_netzblick_KiNative_unload(JNIEnv *, jclass) {
    stop_flag = true;
    std::lock_guard<std::mutex> lock(engine_mtx);
    engine.unload();
}

JNIEXPORT void JNICALL Java_at_xionix_netzblick_KiNative_stop(JNIEnv *, jclass) {
    stop_flag = true;
}

JNIEXPORT jstring JNICALL Java_at_xionix_netzblick_KiNative_generate(JNIEnv * env, jclass, jobjectArray roles,
        jobjectArray contents, jint max_tokens, jfloat temp, jobject sink) {
    std::lock_guard<std::mutex> lock(engine_mtx);
    std::vector<KiMessage> msgs;
    const jsize n = env->GetArrayLength(roles);
    for (jsize i = 0; i < n; ++i) {
        auto r = (jstring) env->GetObjectArrayElement(roles, i);
        auto c = (jstring) env->GetObjectArrayElement(contents, i);
        msgs.push_back({to_string(env, r), to_utf8(env, c)});
        env->DeleteLocalRef(r);
        env->DeleteLocalRef(c);
    }
    jclass sink_cls = env->GetObjectClass(sink);
    jmethodID piece_m = env->GetMethodID(sink_cls, "piece", "([B)V");
    stop_flag = false;
    std::string err;
    const bool ok = engine.generate(msgs, max_tokens, temp, stop_flag, [&](const std::string & piece) {
        jbyteArray arr = env->NewByteArray((jsize) piece.size());
        env->SetByteArrayRegion(arr, 0, (jsize) piece.size(), reinterpret_cast<const jbyte *>(piece.data()));
        env->CallVoidMethod(sink, piece_m, arr);
        env->DeleteLocalRef(arr);
        if (env->ExceptionCheck()) { env->ExceptionClear(); stop_flag = true; }
    }, err);
    env->DeleteLocalRef(sink_cls);
    if (ok) return nullptr;
    return env->NewStringUTF(err.c_str());
}

}  // extern "C"

#include <jni.h>
#include <android/log.h>
#include <string>
#include <vector>
#include "tinyasr.h"

#define LOG_TAG "SeedTinyASR"
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)

extern "C" JNIEXPORT jint JNICALL
Java_ir_seed_assistant_asr_TinyAsrEngine_nativeVersion(
    JNIEnv* /*env*/,
    jobject /*thiz*/
) {
    return static_cast<jint>(tinyasr_version());
}

extern "C" JNIEXPORT jlong JNICALL
Java_ir_seed_assistant_asr_TinyAsrEngine_nativeLoadModel(
    JNIEnv* env,
    jobject /*thiz*/,
    jstring modelPath,
    jstring vadPath
) {
    const char* asrC = env->GetStringUTFChars(modelPath, nullptr);
    const char* vadC = vadPath ? env->GetStringUTFChars(vadPath, nullptr) : nullptr;
    if (!asrC) {
        if (vadC) env->ReleaseStringUTFChars(vadPath, vadC);
        return 0L;
    }

    char err[512] = {0};
    tinyasr_models* models = tinyasr_load_file(asrC, vadC, err, sizeof(err));
    if (!models) {
        LOGE("tinyasr_load_file failed: %s", err);
    } else {
        LOGI("Loaded TinyASR offline model (version=%u)", tinyasr_version());
    }

    env->ReleaseStringUTFChars(modelPath, asrC);
    if (vadC) env->ReleaseStringUTFChars(vadPath, vadC);
    return reinterpret_cast<jlong>(models);
}

extern "C" JNIEXPORT jstring JNICALL
Java_ir_seed_assistant_asr_TinyAsrEngine_nativeTranscribePcm(
    JNIEnv* env,
    jobject /*thiz*/,
    jlong handle,
    jfloatArray pcmArray,
    jstring langStr
) {
    if (handle == 0L || pcmArray == nullptr) {
        return env->NewStringUTF("[]");
    }

    const char* langC = langStr ? env->GetStringUTFChars(langStr, nullptr) : "fa";
    auto* models = reinterpret_cast<const tinyasr_models*>(handle);

    char err[512] = {0};
    tinyasr_file* file = tinyasr_file_new(models, langC, 0, err, sizeof(err));
    if (!file) {
        // تلاش مجدد با زبان پیش‌فرض در پک‌های دوزبانه
        file = tinyasr_file_new(models, nullptr, 0, err, sizeof(err));
    }
    if (langStr && langC) env->ReleaseStringUTFChars(langStr, langC);

    if (!file) {
        LOGE("tinyasr_file_new failed: %s", err);
        return env->NewStringUTF("[]");
    }

    jsize len = env->GetArrayLength(pcmArray);
    std::vector<float> samples(len);
    env->GetFloatArrayRegion(pcmArray, 0, len, samples.data());

    tinyasr_file_push(file, samples.data(), static_cast<size_t>(samples.size()));

    std::string combined = "[";
    bool first = true;
    const char* chunk = nullptr;
    while ((chunk = tinyasr_file_next(file)) != nullptr) {
        if (!first) combined += ",";
        combined += chunk;
        first = false;
    }

    tinyasr_file_finish(file);
    while ((chunk = tinyasr_file_next(file)) != nullptr) {
        if (!first) combined += ",";
        combined += chunk;
        first = false;
    }
    combined += "]";

    tinyasr_file_free(file);
    return env->NewStringUTF(combined.c_str());
}

extern "C" JNIEXPORT void JNICALL
Java_ir_seed_assistant_asr_TinyAsrEngine_nativeRelease(
    JNIEnv* /*env*/,
    jobject /*thiz*/,
    jlong handle
) {
    if (handle != 0L) {
        tinyasr_free(reinterpret_cast<tinyasr_models*>(handle));
    }
}

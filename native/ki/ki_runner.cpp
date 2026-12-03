// netzblick-ki: lokale KI als eigenes Programm für die Desktop-Version.
// Start: netzblick-ki --model <datei.gguf> [--ctx 4096] [--threads 4] [--ngl 0]
// Eingabe (stdin), je Zeile JSON:  {"messages":[{"role":"system","content":"…"},…],"max_tokens":400,"temperature":0.4}
//                                   {"stop":true}   bricht die laufende Antwort ab
// Ausgabe (stdout), je Zeile JSON: {"ready":true} | {"t":"Textstück"} | {"done":true,"prompt":n,"out":m} | {"error":"…"}
#include "ki_core.h"

#include <nlohmann/json.hpp>

#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <cstring>
#include <deque>
#include <iostream>
#include <mutex>
#include <string>
#include <thread>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

using json = nlohmann::json;

namespace {

std::mutex out_mtx;

void emit(const json & j) {
    const std::string line = j.dump(-1, ' ', false, json::error_handler_t::replace);
    std::lock_guard<std::mutex> lock(out_mtx);
    fwrite(line.data(), 1, line.size(), stdout);
    fputc('\n', stdout);
    fflush(stdout);
}

struct Queue {
    std::mutex m;
    std::condition_variable cv;
    std::deque<json> items;
    bool closed = false;
};

}  // namespace

int main(int argc, char ** argv) {
#ifdef _WIN32
    _setmode(_fileno(stdout), _O_BINARY);
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    std::string model;
    int n_ctx = 4096, threads = 4, ngl = 0;
    for (int i = 1; i + 1 < argc; i += 2) {
        if (!strcmp(argv[i], "--model")) model = argv[i + 1];
        else if (!strcmp(argv[i], "--ctx")) n_ctx = atoi(argv[i + 1]);
        else if (!strcmp(argv[i], "--threads")) threads = atoi(argv[i + 1]);
        else if (!strcmp(argv[i], "--ngl")) ngl = atoi(argv[i + 1]);
    }
    if (model.empty()) {
        emit({{"error", "Kein Modell angegeben"}});
        return 2;
    }

    ki_backend_init(nullptr);
    KiEngine engine;
    std::string err;
    if (!engine.load(model, n_ctx, threads, ngl, err)) {
        emit({{"error", err}});
        return 1;
    }
    emit({{"ready", true}});

    Queue q;
    std::atomic<bool> stop{false};
    std::thread reader([&] {
        std::string line;
        while (std::getline(std::cin, line)) {
            if (line.empty() || line == "\r") continue;
            json j = json::parse(line, nullptr, false);
            if (j.is_discarded() || !j.is_object()) continue;
            if (j.value("stop", false)) { stop = true; continue; }
            if (j.value("quit", false)) break;
            std::lock_guard<std::mutex> lock(q.m);
            q.items.push_back(std::move(j));
            q.cv.notify_one();
        }
        // Eingabe zu: offene Anfragen noch beantworten, dann beenden
        std::lock_guard<std::mutex> lock(q.m);
        q.closed = true;
        q.cv.notify_one();
    });

    for (;;) {
        json req;
        {
            std::unique_lock<std::mutex> lock(q.m);
            q.cv.wait(lock, [&] { return q.closed || !q.items.empty(); });
            if (q.items.empty()) break;
            req = std::move(q.items.front());
            q.items.pop_front();
        }
        stop = false;
        std::vector<KiMessage> msgs;
        if (req.contains("messages") && req["messages"].is_array()) {
            for (const auto & m : req["messages"]) {
                if (!m.is_object()) continue;
                msgs.push_back({m.value("role", std::string("user")), m.value("content", std::string())});
            }
        }
        if (msgs.empty()) { emit({{"error", "Keine Nachricht"}}); continue; }
        const int max_tokens = req.value("max_tokens", 400);
        const float temp = req.value("temperature", 0.4f);
        int n_prompt = 0, n_out = 0;
        err.clear();
        const auto t0 = std::chrono::steady_clock::now();
        const bool ok = engine.generate(msgs, max_tokens, temp, stop,
            [](const std::string & piece) { emit({{"t", piece}}); }, err, &n_prompt, &n_out);
        const long long ms = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - t0).count();
        if (ok) emit({{"done", true}, {"prompt", n_prompt}, {"out", n_out}, {"ms", ms}, {"stopped", stop.load()}});
        else emit({{"error", err}});
    }
    reader.detach();
    engine.unload();
    return 0;
}

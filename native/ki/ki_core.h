// Kern der lokalen KI: Modell laden, Chat-Vorlage anwenden, Antwort Stück für Stück erzeugen.
#pragma once

#include <atomic>
#include <functional>
#include <string>
#include <vector>

struct llama_model;
struct llama_context;
struct llama_batch_ext;

struct KiMessage {
    std::string role;     // system | user | assistant
    std::string content;
};

/// Einmal pro Prozess; backend_dir: Ordner mit den CPU-Varianten (Android), sonst nullptr
void ki_backend_init(const char * backend_dir);

class KiEngine {
public:
    ~KiEngine();
    bool load(const std::string & path, int n_ctx, int n_threads, int n_gpu_layers, std::string & err);
    void unload();
    bool loaded() const { return model_ != nullptr; }

    /// Erzeugt eine Antwort. on_piece bekommt nur vollständige UTF-8-Zeichen.
    /// Gibt false bei Fehlern zurück (err gefüllt); Abbruch über stop gilt nicht als Fehler.
    bool generate(const std::vector<KiMessage> & msgs, int max_tokens, float temp,
                  const std::atomic<bool> & stop,
                  const std::function<void(const std::string &)> & on_piece,
                  std::string & err, int * n_prompt = nullptr, int * n_out = nullptr);

private:
    llama_model * model_ = nullptr;
    llama_context * ctx_ = nullptr;
    llama_batch_ext * batch_ = nullptr;
};

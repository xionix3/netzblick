#include "ki_core.h"

#include "ggml-backend.h"
#include "llama.h"

#include <algorithm>
#include <clocale>
#include <cstdio>

namespace {

// Länge des Anfangs von s, der nur aus vollständigen UTF-8-Zeichen besteht
size_t utf8_complete_prefix(const std::string & s) {
    size_t i = s.size();
    // höchstens 3 Bytes zurück bis zum Anfang des letzten Zeichens
    size_t back = 0;
    while (i > 0 && back < 4) {
        unsigned char c = (unsigned char) s[i - 1];
        if ((c & 0xC0) != 0x80) {
            size_t need = c < 0x80 ? 1 : (c >> 5) == 0x6 ? 2 : (c >> 4) == 0xE ? 3 : (c >> 3) == 0x1E ? 4 : 1;
            return (back + 1 >= need) ? s.size() : i - 1;
        }
        --i;
        ++back;
    }
    return s.size();
}

void set_tokens(llama_batch_ext * batch, const llama_token * tokens, int32_t n, llama_pos pos0) {
    llama_batch_ext_clear(batch);
    for (int32_t i = 0; i < n; ++i) {
        const int32_t idx = llama_batch_ext_add_token(batch, 0, tokens[i]);
        const llama_pos pos = pos0 + i;
        llama_batch_ext_set_pos(batch, idx, &pos);
    }
    llama_batch_ext_set_output_logits(batch, n - 1, true);
}

}  // namespace

void ki_backend_init(const char * backend_dir) {
    static bool done = false;
    if (done) return;
    done = true;
    std::setlocale(LC_NUMERIC, "C");
    llama_log_set([](enum ggml_log_level level, const char * text, void *) {
        if (level >= GGML_LOG_LEVEL_ERROR) fprintf(stderr, "%s", text);
    }, nullptr);
    if (backend_dir && *backend_dir) ggml_backend_load_all_from_path(backend_dir);
    llama_backend_init();
}

KiEngine::~KiEngine() { unload(); }

void KiEngine::unload() {
    if (batch_) { llama_batch_ext_free(batch_); batch_ = nullptr; }
    if (ctx_) { llama_free(ctx_); ctx_ = nullptr; }
    if (model_) { llama_model_free(model_); model_ = nullptr; }
}

bool KiEngine::load(const std::string & path, int n_ctx, int n_threads, int n_gpu_layers, std::string & err) {
    unload();
    llama_model_params mp = llama_model_default_params();
    mp.n_gpu_layers = n_gpu_layers;
    model_ = llama_model_load_from_file(path.c_str(), mp);
    if (!model_) { err = "Modell lässt sich nicht laden"; return false; }

    llama_context_params cp = llama_context_default_params();
    cp.n_ctx = n_ctx;
    cp.n_batch = n_ctx;
    if (n_threads > 0) { cp.n_threads = n_threads; cp.n_threads_batch = n_threads; }
    ctx_ = llama_init_from_model(model_, cp);
    if (!ctx_) { err = "Zu wenig Arbeitsspeicher für die KI"; unload(); return false; }
    batch_ = llama_batch_ext_init(ctx_);
    if (!batch_) { err = "Speicher für die Anfrage fehlt"; unload(); return false; }
    return true;
}

bool KiEngine::generate(const std::vector<KiMessage> & msgs, int max_tokens, float temp,
                        const std::atomic<bool> & stop,
                        const std::function<void(const std::string &)> & on_piece,
                        std::string & err, int * n_prompt_out, int * n_out) {
    if (!model_ || !ctx_) { err = "KI ist nicht geladen"; return false; }
    const llama_vocab * vocab = llama_model_get_vocab(model_);

    // Chat-Vorlage aus dem Modell (Qwen: ChatML)
    const char * tmpl = llama_model_chat_template(model_, nullptr);
    std::vector<llama_chat_message> chat;
    chat.reserve(msgs.size());
    for (const auto & m : msgs) chat.push_back({m.role.c_str(), m.content.c_str()});
    std::vector<char> buf(16384);
    int len = llama_chat_apply_template(tmpl, chat.data(), chat.size(), true, buf.data(), (int32_t) buf.size());
    if (len > (int) buf.size()) {
        buf.resize(len);
        len = llama_chat_apply_template(tmpl, chat.data(), chat.size(), true, buf.data(), (int32_t) buf.size());
    }
    if (len < 0) { err = "Chat-Vorlage fehlt im Modell"; return false; }
    const std::string prompt(buf.data(), len);

    // jede Anfrage beginnt frisch; der Verlauf steckt in msgs
    llama_memory_clear(llama_get_memory(ctx_), true);

    const int n_prompt = -llama_tokenize(vocab, prompt.c_str(), (int32_t) prompt.size(), nullptr, 0, true, true);
    if (n_prompt <= 0) { err = "Frage lässt sich nicht lesen"; return false; }
    std::vector<llama_token> tokens(n_prompt);
    if (llama_tokenize(vocab, prompt.c_str(), (int32_t) prompt.size(), tokens.data(), n_prompt, true, true) < 0) {
        err = "Frage lässt sich nicht lesen";
        return false;
    }
    if (n_prompt_out) *n_prompt_out = n_prompt;

    const int n_ctx = (int) llama_n_ctx(ctx_);
    const int n_batch = std::max(1, (int) llama_n_batch(ctx_));
    if (n_prompt + 16 >= n_ctx) { err = "Frage samt Daten ist zu lang"; return false; }
    max_tokens = std::min(max_tokens, n_ctx - n_prompt - 1);

    llama_pos pos = 0;
    for (int i = 0; i < n_prompt; i += n_batch) {
        const int n = std::min(n_batch, n_prompt - i);
        set_tokens(batch_, tokens.data() + i, n, pos);
        if (llama_process(ctx_, LLAMA_PROCESS_TYPE_DECODE, batch_) != 0) { err = "Rechnen fehlgeschlagen"; return false; }
        pos += n;
        if (stop.load()) return true;
    }

    llama_sampler * smpl = llama_sampler_chain_init(llama_sampler_chain_default_params());
    llama_sampler_chain_add(smpl, llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), 64, 1.1f, 0.0f, 0.0f));
    llama_sampler_chain_add(smpl, llama_sampler_init_top_k(40));
    llama_sampler_chain_add(smpl, llama_sampler_init_top_p(0.9f, 1));
    llama_sampler_chain_add(smpl, llama_sampler_init_temp(temp));
    llama_sampler_chain_add(smpl, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));

    std::string pending;
    int produced = 0;
    bool ok = true;
    for (; produced < max_tokens && !stop.load(); ++produced) {
        llama_token tok = llama_sampler_sample(smpl, ctx_, -1);
        if (llama_vocab_is_eog(vocab, tok)) break;
        char piece[256];
        const int n = llama_token_to_piece(vocab, tok, piece, sizeof(piece), 0, false);
        if (n > 0) {
            pending.append(piece, n);
            const size_t done = utf8_complete_prefix(pending);
            if (done > 0) {
                on_piece(pending.substr(0, done));
                pending.erase(0, done);
            }
        }
        set_tokens(batch_, &tok, 1, pos++);
        if (llama_process(ctx_, LLAMA_PROCESS_TYPE_DECODE, batch_) != 0) { err = "Rechnen fehlgeschlagen"; ok = false; break; }
    }
    llama_sampler_free(smpl);
    if (n_out) *n_out = produced;
    return ok;
}

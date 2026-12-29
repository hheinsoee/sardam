// Speech to text with a Conformer model that has a CTC output, such as freococo/myanmar_asr.
// scripts/conformer.py makes the .gguf file.
//
//   conformer-cli -m model.gguf
//
// It reads from standard input: the number of samples (32 bits, little endian), then that many
// samples (16 bits, 16 kHz, mono). It answers on standard output with the text in UTF-8 and a zero.
// Nothing is written to disk and no port is opened.
#include "ggml-alloc.h"
#include "ggml-backend.h"
#include "ggml-cpu.h"
#include "ggml.h"
#include "gguf.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <map>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

namespace {

constexpr int RATE = 16000;
constexpr int WINDOW = 400;
constexpr int HOP = 160;
constexpr int BINS = WINDOW / 2 + 1;
constexpr uint32_t LONGEST = 60 * RATE;
// One output is 40 ms. A gap this long between two syllables is a pause, which Burmese writes as a space.
constexpr int PAUSE = 12;

struct Model {
    ggml_context * weights = nullptr;
    std::map<std::string, ggml_tensor *> tensors;
    std::vector<std::string> tokens;
    std::vector<float> dft_cos, dft_sin; // BINS rows of WINDOW values, with the window included
    int layers = 0, heads = 0, width = 0, mels = 0, kernel = 0;

    ggml_tensor * operator[](const std::string & name) const {
        const auto found = tensors.find(name);
        if (found == tensors.end()) throw std::runtime_error("the model has no " + name);
        return found->second;
    }
};

int number(const gguf_context * file, const char * key) {
    const int64_t id = gguf_find_key(file, key);
    if (id < 0 || gguf_get_kv_type(file, id) != GGUF_TYPE_UINT32) {
        throw std::runtime_error(std::string("the model has no ") + key);
    }
    return (int) gguf_get_val_u32(file, id);
}

Model load(const char * path) {
    Model model;
    gguf_context * file = gguf_init_from_file(path, { /*no_alloc*/ false, &model.weights });
    if (!file) throw std::runtime_error("the model cannot be read");
    model.layers = number(file, "conformer-ctc.block_count");
    model.heads = number(file, "conformer-ctc.attention.head_count");
    model.width = number(file, "conformer-ctc.embedding_length");
    model.mels = number(file, "conformer-ctc.mel_count");
    model.kernel = number(file, "conformer-ctc.conv_kernel");
    const int64_t list = gguf_find_key(file, "tokenizer.ggml.tokens");
    if (list < 0 || gguf_get_kv_type(file, list) != GGUF_TYPE_ARRAY ||
        gguf_get_arr_type(file, list) != GGUF_TYPE_STRING) {
        throw std::runtime_error("the model has no tokens");
    }
    for (size_t i = 0; i < gguf_get_arr_n(file, list); i++) {
        model.tokens.emplace_back(gguf_get_arr_str(file, list, i));
    }
    for (ggml_tensor * t = ggml_get_first_tensor(model.weights); t; t = ggml_get_next_tensor(model.weights, t)) {
        model.tensors[ggml_get_name(t)] = t;
    }
    gguf_free(file);
    if (model.width <= 0 || model.heads <= 0 || model.width % model.heads || model.mels <= 0 || model.layers <= 0) {
        throw std::runtime_error("the sizes in the model make no sense");
    }
    if (model["ctc.bias"]->ne[0] != (int64_t) model.tokens.size()) throw std::runtime_error("the tokens do not fit");

    const double pi = std::acos(-1.0);
    model.dft_cos.resize(BINS * WINDOW);
    model.dft_sin.resize(BINS * WINDOW);
    for (int k = 0; k < BINS; k++) {
        for (int n = 0; n < WINDOW; n++) {
            const double hann = 0.5 - 0.5 * std::cos(2 * pi * n / WINDOW);
            const double angle = 2 * pi * ((int64_t) k * n % WINDOW) / WINDOW;
            model.dft_cos[k * WINDOW + n] = (float) (hann * std::cos(angle));
            model.dft_sin[k * WINDOW + n] = (float) (hann * std::sin(angle));
        }
    }
    return model;
}

/** Builds the calculation for one piece of sound. */
struct Builder {
    ggml_context * ctx;
    const Model & model;

    ggml_tensor * linear(const std::string & name, ggml_tensor * x) const {
        return ggml_add(ctx, ggml_mul_mat(ctx, model[name + ".weight"], x), model[name + ".bias"]);
    }
    ggml_tensor * norm(const std::string & name, ggml_tensor * x) const {
        return ggml_add(ctx, ggml_mul(ctx, ggml_norm(ctx, x, 1e-5f), model[name + ".weight"]), model[name + ".bias"]);
    }
    ggml_tensor * feed_forward(const std::string & name, ggml_tensor * x) const {
        return linear(name + ".fc2", ggml_silu(ctx, linear(name + ".fc1", x)));
    }

    ggml_tensor * attention(const std::string & name, ggml_tensor * x, ggml_tensor * positions) const {
        const int64_t time = x->ne[1], size = model.width / model.heads;
        ggml_tensor * qkv = ggml_reshape_4d(ctx, linear(name + ".qkv", x), size, model.heads, 3, time);
        ggml_tensor * part[3];
        for (int i = 0; i < 3; i++) {
            part[i] = ggml_cont(ctx, ggml_view_3d(ctx, qkv, size, model.heads, time, qkv->nb[1], qkv->nb[3], i * qkv->nb[2]));
            if (i < 2) {
                part[i] = ggml_rope_ext(ctx, part[i], positions, nullptr, (int) size, GGML_ROPE_TYPE_NEOX, 0, 10000.0f, 1.0f, 0.0f, 1.0f, 0.0f, 0.0f);
            }
        }
        ggml_tensor * q = ggml_permute(ctx, part[0], 0, 2, 1, 3);
        ggml_tensor * k = ggml_permute(ctx, part[1], 0, 2, 1, 3);
        ggml_tensor * v = ggml_cont(ctx, ggml_permute(ctx, part[2], 1, 2, 0, 3));
        ggml_tensor * scores = ggml_soft_max_ext(ctx, ggml_mul_mat(ctx, k, q), nullptr, 1.0f / std::sqrt((float) size), 0.0f);
        ggml_tensor * out = ggml_permute(ctx, ggml_mul_mat(ctx, v, scores), 0, 2, 1, 3);
        return linear(name + ".out", ggml_cont_2d(ctx, out, model.width, time));
    }

    ggml_tensor * convolution(const std::string & name, ggml_tensor * x) const {
        const int64_t time = x->ne[1];
        x = linear(name + ".pw1", x);
        ggml_tensor * value = ggml_view_2d(ctx, x, model.width, time, x->nb[1], 0);
        ggml_tensor * gate = ggml_view_2d(ctx, x, model.width, time, x->nb[1], model.width * x->nb[0]);
        x = ggml_mul(ctx, value, ggml_sigmoid(ctx, ggml_cont(ctx, gate)));
        // One filter for each channel, along the time.
        x = ggml_cont(ctx, ggml_transpose(ctx, x));
        x = ggml_reshape_4d(ctx, x, time, 1, model.width, 1);
        x = ggml_conv_2d_dw_direct(ctx, model[name + ".dw.weight"], x, 1, 1, model.kernel / 2, 0, 1, 1);
        x = ggml_cont(ctx, ggml_transpose(ctx, ggml_reshape_2d(ctx, x, time, model.width)));
        x = ggml_add(ctx, x, model[name + ".dw.bias"]);
        return linear(name + ".pw2", ggml_silu(ctx, norm(name + ".norm", x)));
    }

    ggml_tensor * block(const std::string & name, ggml_tensor * x, ggml_tensor * positions) const {
        x = ggml_add(ctx, x, ggml_scale(ctx, feed_forward(name + ".ff1", norm(name + ".norm_ff1", x)), 0.5f));
        x = ggml_add(ctx, x, attention(name + ".attn", norm(name + ".norm_attn", x), positions));
        x = ggml_add(ctx, x, convolution(name + ".conv", norm(name + ".norm_conv", x)));
        x = ggml_add(ctx, x, ggml_scale(ctx, feed_forward(name + ".ff2", norm(name + ".norm_ff2", x)), 0.5f));
        return norm(name + ".norm_out", x);
    }

    /** frames: WINDOW samples for each moment. Answers with the best token for each output. */
    ggml_tensor * tokens(ggml_tensor * frames, ggml_tensor * dft_cos, ggml_tensor * dft_sin, ggml_tensor * positions) const {
        ggml_tensor * x = ggml_add(ctx, ggml_sqr(ctx, ggml_mul_mat(ctx, dft_cos, frames)), ggml_sqr(ctx, ggml_mul_mat(ctx, dft_sin, frames)));
        x = ggml_log(ctx, ggml_clamp(ctx, ggml_mul_mat(ctx, model["mel.filters"], x), 1e-5f, INFINITY));
        x = ggml_div(ctx, ggml_sub(ctx, x, model["mel.mean"]), model["mel.std"]);

        for (const std::string name : { "frontend.conv1", "frontend.conv2" }) {
            x = ggml_conv_2d(ctx, model[name + ".weight"], x, 2, 2, 1, 1, 1, 1);
            x = ggml_relu(ctx, ggml_add(ctx, x, model[name + ".bias"]));
        }
        x = ggml_cont(ctx, ggml_permute(ctx, x, 0, 2, 1, 3)); // frequencies, channels, time
        x = linear("frontend.proj", ggml_reshape_2d(ctx, x, x->ne[0] * x->ne[1], x->ne[2]));
        for (int i = 0; i < model.layers; i++) x = block("blocks." + std::to_string(i), x, positions);
        return ggml_argmax(ctx, linear("ctc", norm("enc_norm", x)));
    }
};

class Recogniser {
  public:
    explicit Recogniser(const char * path) : model(load(path)), backend(ggml_backend_cpu_init()) {
        if (!backend) throw std::runtime_error("the processor cannot be used");
        const int cores = (int) std::thread::hardware_concurrency();
        ggml_backend_cpu_set_n_threads(backend, std::clamp(cores / 2, 1, 4));
        buffers = ggml_gallocr_new(ggml_backend_get_default_buffer_type(backend));
    }

    std::string text(const std::vector<int16_t> & sound) {
        const int samples = (int) sound.size();
        if (samples < RATE / 10) return "";
        const int moments = 1 + samples / HOP;
        const int outputs = ((moments + 1) / 2 + 1) / 2;

        ggml_context * ctx = ggml_init({ ggml_tensor_overhead() * 8192 + ggml_graph_overhead_custom(8192, false), nullptr, true });
        ggml_tensor * frames = input(ggml_new_tensor_2d(ctx, GGML_TYPE_F32, WINDOW, moments));
        ggml_tensor * dft_cos = input(ggml_new_tensor_2d(ctx, GGML_TYPE_F32, WINDOW, BINS));
        ggml_tensor * dft_sin = input(ggml_new_tensor_2d(ctx, GGML_TYPE_F32, WINDOW, BINS));
        ggml_tensor * positions = input(ggml_new_tensor_1d(ctx, GGML_TYPE_I32, outputs));
        ggml_tensor * best = Builder{ ctx, model }.tokens(frames, dft_cos, dft_sin, positions);
        ggml_set_output(best);
        ggml_cgraph * graph = ggml_new_graph_custom(ctx, 8192, false);
        ggml_build_forward_expand(graph, best);
        if (!ggml_gallocr_alloc_graph(buffers, graph)) throw std::runtime_error("not enough memory");

        // Every moment is in the middle of its window. Before the start and after the end the sound is mirrored.
        float * to = (float *) frames->data;
        for (int m = 0; m < moments; m++) {
            for (int n = 0; n < WINDOW; n++) {
                int at = m * HOP + n - WINDOW / 2;
                if (at < 0) at = -at;
                if (at >= samples) at = 2 * (samples - 1) - at;
                *to++ = (float) sound[at] / 32768.0f;
            }
        }
        std::memcpy(dft_cos->data, model.dft_cos.data(), ggml_nbytes(dft_cos));
        std::memcpy(dft_sin->data, model.dft_sin.data(), ggml_nbytes(dft_sin));
        for (int i = 0; i < outputs; i++) ((int32_t *) positions->data)[i] = i;
        if (ggml_backend_graph_compute(backend, graph) != GGML_STATUS_SUCCESS) throw std::runtime_error("the calculation failed");

        std::string text;
        int before = 0, spoken = -1;
        for (int i = 0; i < outputs; i++) {
            const int token = ((const int32_t *) best->data)[i];
            if (token != 0 && token != before) { // 0 means that no new syllable was heard
                if (spoken >= 0 && i - spoken >= PAUSE) text += ' ';
                if (token != 1) text += model.tokens[token]; // 1 is a syllable the model does not know
            }
            if (token != 0) spoken = i;
            before = token;
        }
        ggml_free(ctx);
        return text;
    }

  private:
    static ggml_tensor * input(ggml_tensor * t) {
        ggml_set_input(t);
        return t;
    }
    Model model;
    ggml_backend_t backend;
    ggml_gallocr_t buffers;
};

} // namespace

int main(int argc, char ** argv) {
    if (argc != 3 || std::strcmp(argv[1], "-m") != 0) {
        std::fprintf(stderr, "usage: conformer-cli -m model.gguf\n");
        return 2;
    }
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    try {
        Recogniser recogniser(argv[2]);
        uint8_t head[4];
        while (std::fread(head, 1, 4, stdin) == 4) {
            const uint32_t count = head[0] | head[1] << 8 | head[2] << 16 | (uint32_t) head[3] << 24;
            if (count > LONGEST) throw std::runtime_error("the sound is too long");
            std::vector<int16_t> sound(count);
            if (std::fread(sound.data(), 2, count, stdin) != count) break;
            const std::string text = recogniser.text(sound);
            std::fwrite(text.c_str(), 1, text.size() + 1, stdout);
            std::fflush(stdout);
        }
    } catch (const std::exception & error) {
        std::fprintf(stderr, "conformer-cli: %s\n", error.what());
        return 1;
    }
    return 0;
}

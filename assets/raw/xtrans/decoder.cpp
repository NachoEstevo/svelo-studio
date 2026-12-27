// Luma X-Trans worker interface to LibRaw 0.22.2, LGPL 2.1.
#include "libraw/libraw.h"
#include <emscripten.h>
#include <cstdlib>
#include <cstring>

int luma_top, luma_left;
char *luma_scratch;

struct Parameters {
    char pattern[6][6];
    float rgb[3][4];
};
static Parameters config;

class Decoder : public LibRaw {
public:
    void edges() { border_interpolate(8); }

    bool validPattern() const {
        for (auto &row : imgdata.idata.xtrans)
            for (unsigned char c : row) if (c > 2) return false;
        return true;
    }

    void initPattern() {
        auto &d = imgdata;
        d.idata.colors = 3;
        d.idata.filters = LIBRAW_XTRANS;
        memcpy(d.idata.xtrans, config.pattern, sizeof config.pattern);
        memcpy(d.color.rgb_cam, config.rgb, sizeof config.rgb);
    }

    void *resume(int w, int h, const ushort *samples) {
        initPattern();
        auto &d = imgdata;
        d.sizes.width = w;
        d.sizes.height = h;
        d.image = (ushort(*)[4])calloc(w * h, sizeof(*d.image));
        if (!d.image) return nullptr;
        for (int y = 0; y < h; ++y)
            for (int x = 0; x < w; ++x) {
                unsigned c = config.pattern[y % 6][x % 6];
                if (c > 2) return nullptr;
                d.image[y*w+x][c] = samples[y*w+x];
            }
        xtrans_interpolate(3);
        return d.image;
    }

    void *initTile() {
        initPattern();
        auto &d = imgdata;
        d.image = (ushort(*)[4])calloc(528 * 528, sizeof(*d.image));
        // Eight directions, 11 bytes per direction plus six Lab bytes per pixel.
        luma_scratch = (char*)calloc(512 * 512, 8 * 11 + 6);
        cielab(nullptr, nullptr);
        return luma_scratch ? d.image : nullptr;
    }

    void processTile(int w, int h, int y, int x) {
        imgdata.sizes.width = w;
        imgdata.sizes.height = h;
        luma_top = y;
        luma_left = x;
        xtrans_interpolate(-3);
    }
};
static Decoder *raw;

extern "C" {
EMSCRIPTEN_KEEPALIVE Parameters *config_ptr() { return &config; }
EMSCRIPTEN_KEEPALIVE int config_size() { return sizeof(config); }

EMSCRIPTEN_KEEPALIVE void *prepare(void *data, int len, int w, int h, int flip, int preview, float r, float g, float b) {
    raw = new Decoder();
    auto &d = raw->imgdata;
    if (raw->open_buffer(data, len) || d.idata.filters != LIBRAW_XTRANS ||
        d.idata.colors != 3 || d.sizes.width != w || d.sizes.height != h ||
        d.sizes.flip != flip || d.sizes.pixel_aspect != 1) return nullptr;
    if (!raw->validPattern()) return nullptr;

    // Match sceneParams and the stock decoder's linear, unrotated camera buffer.
    auto &p = d.params;
    p.user_mul[0] = r;
    p.user_mul[1] = p.user_mul[3] = g;
    p.user_mul[2] = b;
    p.output_bps = 16;
    p.output_color = 0;
    p.user_qual = preview ? 0 : 3;
    p.gamm[0] = p.gamm[1] = 1.;
    p.no_auto_bright = 1;
    p.highlight = 1;
    if (raw->unpack() || raw->dcraw_process() || !d.image || d.sizes.width != w ||
        d.sizes.height != h || d.idata.filters != LIBRAW_XTRANS) return nullptr;
    if (!raw->validPattern()) return nullptr;
    memcpy(config.pattern, d.idata.xtrans, sizeof config.pattern);
    memcpy(config.rgb, d.color.rgb_cam, sizeof config.rgb);
    return d.image;
}

// Bilinear interpolation fills missing channels only. Pack just the measured
// site of each pixel, in sensor order, after JS copies the interactive frame.
// The compacted plane fits in the front of the same allocation.
EMSCRIPTEN_KEEPALIVE void pack_sites() {
    auto &d = raw->imgdata;
    ushort *out = (ushort*)d.image;
    int width = d.sizes.width;
    for (int y = 0; y < d.sizes.height; ++y)
        for (int x = 0; x < width; ++x)
            out[y*width+x] = d.image[y*width+x][(unsigned)config.pattern[y % 6][x % 6]];
}

EMSCRIPTEN_KEEPALIVE void *resume(int w, int h, const ushort *samples) {
    if (!samples || w < 512 || h < 512 || w > 16383 || h > 16383 || w*h > 120000000)
        return nullptr;
    raw = new Decoder();
    return raw->resume(w, h, samples);
}

EMSCRIPTEN_KEEPALIVE void *start_tile() {
    raw = new Decoder();
    return raw->initTile();
}

EMSCRIPTEN_KEEPALIVE int process_tile(int w, int h, int y, int x) {
    if (!raw || !luma_scratch || x < 3 || x > 13 || y < 3 || y > 13 ||
        w - x < 20 || w - x > 515 || h - y < 20 || h - y > 515) return 0;
    raw->processTile(w, h, y, x);
    return 1;
}

EMSCRIPTEN_KEEPALIVE void finish(int preview) {
    if (!preview) raw->edges();
    auto &d = raw->imgdata;
    const unsigned count = unsigned(d.sizes.width) * d.sizes.height;
    for (unsigned i = 0; i < count; ++i) d.image[i][3] = 65535;
}

EMSCRIPTEN_KEEPALIVE void close_raw() {
    delete raw;
    raw = nullptr;
    free(luma_scratch);
    luma_scratch = nullptr;
}
}
